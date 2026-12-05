/**
 * Read and write the physical resolution (DPI) stored in JPEG and PNG files
 * without re-encoding pixels.
 *
 * JPEG: JFIF APP0 density plus, when present, EXIF IFD0 XResolution/YResolution
 * (Windows and many form validators read the EXIF value first).
 * PNG: the pHYs chunk (pixels per metre).
 */

const INCH_PER_METRE = 39.3700787;

function u16(b: Uint8Array, o: number, le: boolean) {
  return le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
}
function u32(b: Uint8Array, o: number, le: boolean) {
  return le
    ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
    : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}
function w16(b: Uint8Array, o: number, v: number, le: boolean) {
  if (le) { b[o] = v & 0xff; b[o + 1] = (v >> 8) & 0xff; } else { b[o] = (v >> 8) & 0xff; b[o + 1] = v & 0xff; }
}
function w32(b: Uint8Array, o: number, v: number, le: boolean) {
  if (le) { b[o] = v & 0xff; b[o + 1] = (v >> 8) & 0xff; b[o + 2] = (v >> 16) & 0xff; b[o + 3] = (v >>> 24) & 0xff; }
  else { b[o] = (v >>> 24) & 0xff; b[o + 1] = (v >> 16) & 0xff; b[o + 2] = (v >> 8) & 0xff; b[o + 3] = v & 0xff; }
}

interface JpegSegment { marker: number; start: number; dataStart: number; end: number }

/** Lists header segments up to the start of scan. */
function jpegSegments(b: Uint8Array): JpegSegment[] {
  const out: JpegSegment[] = [];
  let o = 2;
  while (o + 4 <= b.length && b[o] === 0xff) {
    const marker = b[o + 1];
    if (marker === 0xff) { o += 1; continue; }
    if (marker === 0xda || marker === 0xd9) break;
    const len = (b[o + 2] << 8) | b[o + 3];
    if (len < 2 || o + 2 + len > b.length) break;
    out.push({ marker, start: o, dataStart: o + 4, end: o + 2 + len });
    o += 2 + len;
  }
  return out;
}

function isJfif(b: Uint8Array, s: JpegSegment) {
  return s.marker === 0xe0 && b[s.dataStart] === 0x4a && b[s.dataStart + 1] === 0x46 && b[s.dataStart + 2] === 0x49 && b[s.dataStart + 3] === 0x46 && b[s.dataStart + 4] === 0;
}
function isExif(b: Uint8Array, s: JpegSegment) {
  return s.marker === 0xe1 && b[s.dataStart] === 0x45 && b[s.dataStart + 1] === 0x78 && b[s.dataStart + 2] === 0x69 && b[s.dataStart + 3] === 0x66;
}

/** Visits IFD0 resolution entries. Returns the TIFF base offset and endianness. */
function exifResolutionEntries(b: Uint8Array, seg: JpegSegment) {
  const tiff = seg.dataStart + 6;
  if (tiff + 8 > seg.end) return null;
  const le = b[tiff] === 0x49;
  if (!le && b[tiff] !== 0x4d) return null;
  const ifd0 = tiff + u32(b, tiff + 4, le);
  if (ifd0 + 2 > seg.end) return null;
  const count = u16(b, ifd0, le);
  const entries: { tag: number; type: number; entry: number }[] = [];
  for (let i = 0; i < count; i++) {
    const e = ifd0 + 2 + i * 12;
    if (e + 12 > seg.end) break;
    const tag = u16(b, e, le);
    if (tag === 0x011a || tag === 0x011b || tag === 0x0128) entries.push({ tag, type: u16(b, e + 2, le), entry: e });
  }
  return { tiff, le, entries };
}

export interface DpiInfo { x: number; y: number; source: 'jfif' | 'exif' | 'png' | 'none' }

export function readJpegDpi(b: Uint8Array, requireBothAxes = false): DpiInfo {
  const segs = jpegSegments(b);
  const exif = segs.find((s) => isExif(b, s));
  if (exif) {
    const res = exifResolutionEntries(b, exif);
    if (res) {
      const unit = res.entries.find((e) => e.tag === 0x0128);
      const unitValue = unit ? u16(b, unit.entry + 8, res.le) : 2;
      const read = (tag: number) => {
        const e = res.entries.find((x) => x.tag === tag && x.type === 5);
        if (!e) return 0;
        const off = res.tiff + u32(b, e.entry + 8, res.le);
        if (off + 8 > exif.end) return 0;
        const den = u32(b, off + 4, res.le);
        return den ? u32(b, off, res.le) / den : 0;
      };
      const x = read(0x011a);
      const vertical = read(0x011b);
      const y = requireBothAxes ? vertical : vertical || x;
      if (x > 0 && y > 0 && (requireBothAxes ? unitValue === 2 || unitValue === 3 : unitValue !== 1)) {
        const k = unitValue === 3 ? 2.54 : 1;
        return { x: Math.round(x * k), y: Math.round(y * k), source: 'exif' };
      }
    }
  }
  const jfif = segs.find((s) => isJfif(b, s));
  if (jfif && (!requireBothAxes || jfif.dataStart + 12 <= jfif.end)) {
    const units = b[jfif.dataStart + 7];
    const x = (b[jfif.dataStart + 8] << 8) | b[jfif.dataStart + 9];
    const y = (b[jfif.dataStart + 10] << 8) | b[jfif.dataStart + 11];
    if (units === 1 && x && (!requireBothAxes || y)) return { x, y: y || x, source: 'jfif' };
    if (units === 2 && x && (!requireBothAxes || y)) return { x: Math.round(x * 2.54), y: Math.round((y || x) * 2.54), source: 'jfif' };
  }
  return { x: 0, y: 0, source: 'none' };
}

/** Returns a copy of the JPEG with JFIF and EXIF resolution set to `dpi`. Scan data is untouched. */
export function writeJpegDpi(input: Uint8Array, dpi: number, verticalDpi = dpi): Uint8Array<ArrayBuffer> {
  const value = Math.max(1, Math.min(65535, Math.round(dpi)));
  const vertical = Math.max(1, Math.min(65535, Math.round(verticalDpi)));
  let b: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(input.length));
  b.set(input);
  let segs = jpegSegments(b);
  const jfif = segs.find((s) => isJfif(b, s));

  if (jfif) {
    const d = jfif.dataStart;
    b[d + 7] = 1;
    b[d + 8] = value >> 8; b[d + 9] = value & 0xff;
    b[d + 10] = vertical >> 8; b[d + 11] = vertical & 0xff;
  } else {
    // Insert a JFIF header right after SOI (the usual position, ahead of any EXIF block).
    const header = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
      value >> 8, value & 0xff, vertical >> 8, vertical & 0xff, 0x00, 0x00]);
    const next = new Uint8Array(new ArrayBuffer(b.length + header.length));
    next.set(b.subarray(0, 2), 0);
    next.set(header, 2);
    next.set(b.subarray(2), 2 + header.length);
    b = next;
    segs = jpegSegments(b);
  }

  const exif = segs.find((s) => isExif(b, s));
  if (exif) {
    const res = exifResolutionEntries(b, exif);
    if (res) {
      for (const e of res.entries) {
        if (e.tag === 0x0128 && e.type === 3) w16(b, e.entry + 8, 2, res.le);
        if ((e.tag === 0x011a || e.tag === 0x011b) && e.type === 5) {
          const off = res.tiff + u32(b, e.entry + 8, res.le);
          if (off + 8 <= exif.end) { w32(b, off, e.tag === 0x011b ? vertical : value, res.le); w32(b, off + 4, 1, res.le); }
        }
      }
    }
  }
  return b;
}

/** An explicitly disagreeing JFIF tag must not override or masquerade as unambiguous EXIF. */
export function readJpegDpiForCopy(input: Uint8Array): DpiInfo {
  const density = readJpegDpi(input, true);
  for (const segment of jpegSegments(input)) {
    const start = segment.dataStart;
    if (!isJfif(input, segment) || start + 12 > segment.end) continue;
    const units = input[start + 7];
    const x = u16(input, start + 8, false), y = u16(input, start + 10, false);
    if ((units !== 1 && units !== 2) || !x || !y) continue;
    const rate = units === 2 ? 2.54 : 1;
    if (Math.round(x * rate) !== density.x || Math.round(y * rate) !== density.y) {
      return { x: 0, y: 0, source: 'none' };
    }
  }
  return density;
}

/** Remove absolute JFIF density without touching the encoded image. Call only after stripping EXIF. */
export function clearJfifDensity(input: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(input);
  for (const segment of jpegSegments(copy)) {
    if (isJfif(copy, segment) && segment.dataStart + 12 <= segment.end) {
      const start = segment.dataStart + 7;
      copy.set([0, 0, 1, 0, 1], start);
    }
  }
  return copy;
}

// ─────────────────────────────────────────── PNG

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array, start: number, end: number) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunks(b: Uint8Array) {
  const out: { type: string; start: number; dataStart: number; length: number; end: number }[] = [];
  let o = 8;
  while (o + 12 <= b.length) {
    const length = u32(b, o, false);
    const type = String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]);
    out.push({ type, start: o, dataStart: o + 8, length, end: o + 12 + length });
    o += 12 + length;
    if (type === 'IEND') break;
  }
  return out;
}

export function readPngDpi(b: Uint8Array, requireBothAxes = false): DpiInfo {
  const chunks = pngChunks(b);
  const phys = chunks.find((c) => c.type === 'pHYs');
  const firstPixels = chunks.find((c) => c.type === 'IDAT');
  if (!phys || b[phys.dataStart + 8] !== 1 || (requireBothAxes && (
    phys.length !== 9 || phys.end > b.length || (firstPixels && phys.start > firstPixels.start)
    || crc32(b, phys.start + 4, phys.end - 4) !== u32(b, phys.end - 4, false)
  ))) return { x: 0, y: 0, source: 'none' };
  return {
    x: Math.round(u32(b, phys.dataStart, false) / INCH_PER_METRE),
    y: Math.round(u32(b, phys.dataStart + 4, false) / INCH_PER_METRE),
    source: 'png',
  };
}

export function writePngDpi(input: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const ppm = Math.round(dpi * INCH_PER_METRE);
  const chunk = new Uint8Array(21);
  w32(chunk, 0, 9, false);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  w32(chunk, 8, ppm, false);
  w32(chunk, 12, ppm, false);
  chunk[16] = 1;
  w32(chunk, 17, crc32(chunk, 4, 17), false);

  const chunks = pngChunks(input);
  const existing = chunks.find((c) => c.type === 'pHYs');
  const insertAt = existing ? existing.start : (chunks.find((c) => c.type === 'IDAT')?.start ?? 33);
  const removeEnd = existing ? existing.end : insertAt;
  const out = new Uint8Array(new ArrayBuffer(input.length - (removeEnd - insertAt) + chunk.length));
  out.set(input.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(input.subarray(removeEnd), insertAt + chunk.length);
  return out;
}

export function isJpegBytes(b: Uint8Array) { return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff; }
export function isPngBytes(b: Uint8Array) { return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47; }

export function readDpi(b: Uint8Array, { requireBothAxes = false } = {}): DpiInfo {
  if (isJpegBytes(b)) return readJpegDpi(b, requireBothAxes);
  if (isPngBytes(b)) return readPngDpi(b, requireBothAxes);
  return { x: 0, y: 0, source: 'none' };
}
