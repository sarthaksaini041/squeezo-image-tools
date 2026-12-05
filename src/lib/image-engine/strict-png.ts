// Repack the original zlib stream without going through a canvas. This keeps the
// source's filtered samples, alpha, bit depth, palette, profile and metadata intact.
const INPUT_LIMIT = 16 * 1024 * 1024;
const SCANLINE_LIMIT = 32 * 1024 * 1024;
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CRC = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
// A changed IDAT counts as editing a critical chunk under PNG's editor rules.
const KNOWN_REWRITE_CHUNKS = new Set([
  'IHDR', 'PLTE', 'IDAT', 'IEND',
  'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI',
  'bKGD', 'hIST', 'tRNS', 'sPLT',
].map((kind) => Array.from(kind).reduce((tag, char) => (tag << 8) | char.charCodeAt(0), 0) >>> 0));
const invalid = () => new Error('This PNG could not be verified. Try a complete, readable PNG file.');

function crc32(data: Uint8Array) {
  let state = 0xffffffff;
  for (const octet of data) state = CRC[(state ^ octet) & 255] ^ (state >>> 8);
  return (state ^ 0xffffffff) >>> 0;
}

async function collect(stream: ReadableStream<Uint8Array>, capacity: number, exact = false) {
  const reader = stream.getReader();
  const bytes = new Uint8Array(capacity);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return !exact || offset === capacity ? bytes.subarray(0, offset) : null;
      if (offset + value.byteLength > capacity) {
        // Stop immediately on an oversized inflate or a deflate result that will not fit.
        await reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function optimizeStrictPng(input: Blob) {
  const head = new Uint8Array(await input.slice(0, 33).arrayBuffer());
  const view = new DataView(head.buffer);
  if (head.length !== 33 || SIGNATURE.some((byte, index) => head[index] !== byte)
    || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452
    || crc32(head.subarray(12, 29)) !== view.getUint32(29)) throw invalid();
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const depth = head[24];
  const type = head[25];
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  const depths = ({ 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] } as Record<number, number[]>)[type];
  if (!width || !height || width > 16_384 || height > 16_384 || width * height > 50_000_000
    || !channels || !depths.includes(depth) || head[26] !== 0 || head[27] !== 0 || head[28] > 1) throw invalid();
  let hasAlpha = type === 4 || type === 6;
  const original = () => ({
    blob: input.type === 'image/png' ? input : input.slice(0, input.size, 'image/png'),
    width, height, hasAlpha, modeUsed: 'lossless' as const, usedOriginalFallback: true,
  });
  const rowBytes = Math.ceil(width * channels * depth / 8) + 1;
  const expected = rowBytes * height;
  if (input.size > INPUT_LIMIT || expected > SCANLINE_LIMIT || typeof CompressionStream !== 'function'
    || typeof DecompressionStream !== 'function') return original();

  const bytes = new Uint8Array(await input.arrayBuffer());
  const chunks = new DataView(bytes.buffer);
  let firstIdat = 0, lastIdat = 0, totalIdat = 0;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let ended = false, animated = false, unsafeToRewrite = false;
  for (let offset = 33, seen = 0; offset + 12 <= bytes.length;) {
    if (++seen > 4096) return original();
    const length = chunks.getUint32(offset);
    const tag = chunks.getUint32(offset + 4);
    const end = offset + length + 12;
    if (end > bytes.length || crc32(bytes.subarray(offset + 4, end - 4)) !== chunks.getUint32(end - 4)) throw invalid();
    if (!KNOWN_REWRITE_CHUNKS.has(tag) && ((tag & 0x20000000) === 0 || (tag & 0x20) === 0)) {
      // Unknown critical chunks and unknown unsafe ancillary chunks (including dSIG)
      // cannot be retained through a critical edit. Strict mode never drops them.
      unsafeToRewrite = true;
    }
    if (tag === 0x49444154) {
      if (lastIdat && offset !== lastIdat) return original(); // Err on preservation rather than rewriting an unusual file.
      firstIdat ||= offset;
      lastIdat = end;
      totalIdat += length;
      if (length) parts.push(bytes.subarray(offset + 8, end - 4));
    }
    if (tag === 0x74524e53) hasAlpha = true; // tRNS
    if (tag === 0x6163544c || tag === 0x6663544c || tag === 0x66644154) animated = true; // APNG
    if (tag === 0x49454e44) { ended = length === 0 && end === bytes.length; break; }
    offset = end;
  }
  if (!ended || !totalIdat) throw invalid();
  if (head[28] !== 0 || animated || unsafeToRewrite) return original();

  let scanlines: Uint8Array<ArrayBuffer> | null;
  try {
    scanlines = await collect(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')), expected, true);
  } catch { throw invalid(); }
  if (!scanlines) throw invalid();
  for (let offset = 0; offset < scanlines.length; offset += rowBytes) {
    if (scanlines[offset] > 4) throw invalid();
  }

  const maxCompressed = lastIdat - firstIdat - 13; // Must beat the entire original IDAT run.
  if (maxCompressed < 1) return original();
  let compressed: Uint8Array<ArrayBuffer> | null;
  try {
    compressed = await collect(new Blob([scanlines]).stream().pipeThrough(new CompressionStream('deflate')), maxCompressed);
  } catch { return original(); }
  if (!compressed?.length) return original();

  const idat = new Uint8Array(compressed.length + 12);
  const newChunk = new DataView(idat.buffer);
  newChunk.setUint32(0, compressed.length);
  newChunk.setUint32(4, 0x49444154);
  idat.set(compressed, 8);
  newChunk.setUint32(idat.length - 4, crc32(idat.subarray(4, idat.length - 4)));
  return {
    ...original(),
    blob: new Blob([bytes.subarray(0, firstIdat), idat, bytes.subarray(lastIdat)], { type: 'image/png' }),
    usedOriginalFallback: false,
  };
}
