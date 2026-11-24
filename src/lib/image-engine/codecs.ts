import type mozjpegEncFactory from '@jsquash/jpeg/codec/enc/mozjpeg_enc.js';
import type webpEncFactory from '@jsquash/webp/codec/enc/webp_enc.js';

export type JpegEncoderKind = 'mozjpeg-wasm' | 'canvas-jpeg';
export type WebpEncoderKind = 'libwebp-wasm' | 'canvas-webp';
export type HeicDecoderKind = 'native-browser' | 'heic-to-wasm';

type MozJpegModule = Awaited<ReturnType<typeof mozjpegEncFactory>>;
type WebpModule = Awaited<ReturnType<typeof webpEncFactory>>;

let simdSupportedPromise: Promise<boolean> | null = null;
let mozJpegPromise: Promise<MozJpegModule> | null = null;
let webpPromise: Promise<WebpModule> | null = null;

function resolveWasmUrl(filename: string): string {
  if (typeof self !== 'undefined' && self.location?.origin && self.location.origin !== 'null') {
    return `${self.location.origin}/wasm/${filename}`;
  }
  return `/wasm/${filename}`;
}

export async function supportsWasmSimd(): Promise<boolean> {
  if (!simdSupportedPromise) {
    simdSupportedPromise = Promise.resolve().then(() => {
      try {
        if (typeof WebAssembly === 'undefined' || typeof WebAssembly.validate !== 'function') {
          return false;
        }
        // Standard minimal WebAssembly v128 SIMD validation probe (wasm-feature-detect)
        return WebAssembly.validate(
          new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])
        );
      } catch {
        return false;
      }
    });
  }
  return simdSupportedPromise;
}

async function compileWasmFromPublic(filename: string): Promise<WebAssembly.Module> {
  const url = resolveWasmUrl(filename);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch WASM codec (${response.status}): ${url}`);
  }
  const contentType = response.headers.get('content-type') || '';
  if (typeof WebAssembly.compileStreaming === 'function' && contentType.includes('application/wasm')) {
    try {
      return await WebAssembly.compileStreaming(response);
    } catch {
      const retry = await fetch(url);
      return WebAssembly.compile(await retry.arrayBuffer());
    }
  }
  return WebAssembly.compile(await response.arrayBuffer());
}

async function getMozJpegEncoder(): Promise<MozJpegModule> {
  if (!mozJpegPromise) {
    mozJpegPromise = (async () => {
      const [{ default: createMozJpeg }, compiledModule] = await Promise.all([
        import('@jsquash/jpeg/codec/enc/mozjpeg_enc.js'),
        compileWasmFromPublic('mozjpeg_enc.wasm'),
      ]);
      return createMozJpeg({
        locateFile: (path: string) => (path.endsWith('.wasm') ? resolveWasmUrl('mozjpeg_enc.wasm') : path),
        instantiateWasm(imports: WebAssembly.Imports, receiveInstance: (inst: WebAssembly.Instance, mod?: WebAssembly.Module) => void) {
          WebAssembly.instantiate(compiledModule, imports)
            .then((instance) => receiveInstance(instance, compiledModule))
            .catch((err) => {
              mozJpegPromise = null;
              throw err;
            });
          return {};
        },
      });
    })().catch((err) => {
      mozJpegPromise = null;
      throw err;
    });
  }
  return mozJpegPromise;
}

async function getWebpEncoder(): Promise<WebpModule> {
  if (!webpPromise) {
    webpPromise = (async () => {
      const hasSimd = await supportsWasmSimd();
      const wasmFile = hasSimd ? 'webp_enc_simd.wasm' : 'webp_enc.wasm';
      const [{ default: createWebp }, compiledModule] = await Promise.all([
        hasSimd
          ? import('@jsquash/webp/codec/enc/webp_enc_simd.js')
          : import('@jsquash/webp/codec/enc/webp_enc.js'),
        compileWasmFromPublic(wasmFile),
      ]);
      return createWebp({
        locateFile: (path: string) => (path.endsWith('.wasm') ? resolveWasmUrl(wasmFile) : path),
        instantiateWasm(imports: WebAssembly.Imports, receiveInstance: (inst: WebAssembly.Instance, mod?: WebAssembly.Module) => void) {
          WebAssembly.instantiate(compiledModule, imports)
            .then((instance) => receiveInstance(instance, compiledModule))
            .catch((err) => {
              webpPromise = null;
              throw err;
            });
          return {};
        },
      });
    })().catch((err) => {
      webpPromise = null;
      throw err;
    });
  }
  return webpPromise;
}

function copyWasmBytes(view: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(view.byteLength));
  copy.set(view);
  return copy;
}

async function encodeRgbaViaCanvas(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png',
  quality01: number
): Promise<Blob> {
  const safeRgba = new Uint8ClampedArray(rgba);
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('OffscreenCanvas 2D context unavailable.');
    ctx.putImageData(new ImageData(safeRgba, width, height), 0, 0);
    return canvas.convertToBlob({ type: mimeType, quality: quality01 });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.putImageData(new ImageData(safeRgba, width, height), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error(`Canvas failed to encode ${mimeType}`));
        else resolve(blob);
      },
      mimeType,
      quality01
    );
  });
}

export interface EncodeJpegOptions {
  /** JPEG quality percentage from 1 to 100 (values in (0, 1] are scaled to 1..100). */
  quality?: number;
  progressive?: boolean;
  trellisMultipass?: boolean;
  chromaSubsample?: 2 | 1;
  preferWasm?: boolean;
  /** Optional physical resolution in DPI written to JFIF APP0. */
  dpi?: number;
}

function normalizeQualityPercent(quality: number | undefined, fallback = 85): number {
  if (quality === undefined || Number.isNaN(quality)) return fallback;
  const scaled = quality > 0 && quality <= 1 ? quality * 100 : quality;
  return Math.max(1, Math.min(100, Math.round(scaled)));
}

/**
 * Encodes straight RGBA pixels to JPEG using MozJPEG WASM (progressive Huffman +
 * trellis quantization + Robidoux table), falling back cleanly to browser Canvas JPEG.
 */
export async function encodeJpegRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: EncodeJpegOptions = {}
): Promise<{ blob: Blob; encoder: JpegEncoderKind }> {
  const q = normalizeQualityPercent(options.quality, 85);
  const useWasm = options.preferWasm !== false && typeof WebAssembly !== 'undefined' && typeof fetch !== 'undefined';

  if (useWasm) {
    try {
      const mod = await getMozJpegEncoder();
      const raw = mod.encode(rgba, width, height, {
        quality: q,
        baseline: false,
        arithmetic: false,
        progressive: options.progressive !== false,
        optimize_coding: true,
        smoothing: 0,
        color_space: 3, // YCbCr
        quant_table: 3, // ImageMagick / MozJPEG default (Robidoux)
        trellis_multipass: options.trellisMultipass !== false,
        trellis_opt_zero: true,
        trellis_opt_table: false,
        trellis_loops: 1,
        auto_subsample: false,
        chroma_subsample: options.chromaSubsample ?? (q >= 92 ? 1 : 2),
        separate_chroma_quality: false,
        chroma_quality: q,
      });
      const copied = copyWasmBytes(raw);
      const finalBytes = options.dpi ? injectJpegDpi(copied, options.dpi) : copied;
      return {
        blob: new Blob([finalBytes], { type: 'image/jpeg' }),
        encoder: 'mozjpeg-wasm',
      };
    } catch {
      // Fall back to native Canvas JPEG when WASM fetch/init is unavailable
    }
  }

  const canvasBlob = await encodeRgbaViaCanvas(rgba, width, height, 'image/jpeg', q / 100);
  if (options.dpi) {
    const buf = new Uint8Array(await canvasBlob.arrayBuffer());
    const withDpi = injectJpegDpi(buf, options.dpi);
    return {
      blob: new Blob([withDpi], { type: 'image/jpeg' }),
      encoder: 'canvas-jpeg',
    };
  }
  return { blob: canvasBlob, encoder: 'canvas-jpeg' };
}

export interface EncodeWebpOptions {
  /** WebP quality percentage from 1 to 100 (values in (0, 1] are scaled to 1..100). */
  quality?: number;
  sharpYuv?: boolean;
  lossless?: boolean;
  preferWasm?: boolean;
}

/**
 * Encodes straight RGBA pixels to WebP using libwebp WASM (with SIMD when supported),
 * preserving alpha channels and avoiding Safari Canvas WebP-to-PNG silent fallback bugs.
 */
export async function encodeWebpRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: EncodeWebpOptions = {}
): Promise<{ blob: Blob; encoder: WebpEncoderKind }> {
  const q = normalizeQualityPercent(options.quality, 82);
  const useWasm = options.preferWasm !== false && typeof WebAssembly !== 'undefined' && typeof fetch !== 'undefined';

  if (useWasm) {
    try {
      const mod = await getWebpEncoder();
      const raw = mod.encode(rgba, width, height, {
        quality: options.lossless ? 100 : q,
        target_size: 0,
        target_PSNR: 0,
        method: 4,
        sns_strength: 50,
        filter_strength: 60,
        filter_sharpness: 0,
        filter_type: 1,
        partitions: 0,
        segments: 4,
        pass: 1,
        show_compressed: 0,
        preprocessing: 0,
        autofilter: 0,
        partition_limit: 0,
        alpha_compression: 1,
        alpha_filtering: 1,
        alpha_quality: 100,
        lossless: options.lossless ? 1 : 0,
        exact: 0,
        image_hint: 0,
        emulate_jpeg_size: 0,
        thread_level: 0,
        low_memory: 0,
        near_lossless: 100,
        use_delta_palette: 0,
        use_sharp_yuv: options.sharpYuv ? 1 : 0,
      });
      if (raw && raw.byteLength > 0) {
        return {
          blob: new Blob([copyWasmBytes(raw)], { type: 'image/webp' }),
          encoder: 'libwebp-wasm',
        };
      }
    } catch {
      // Fall through to native Canvas WebP
    }
  }

  const canvasBlob = await encodeRgbaViaCanvas(rgba, width, height, 'image/webp', q / 100);
  if (canvasBlob.type !== 'image/webp') {
    throw new Error('This browser cannot encode WebP natively and WebP WASM codec failed to load.');
  }
  return { blob: canvasBlob, encoder: 'canvas-webp' };
}

/** Meets document minimum byte limits without modifying the encoded pixels or DPI. */
export async function padJpegToMinimum(blob: Blob, minimumBytes: number): Promise<Blob> {
  let deficit = minimumBytes - blob.size;
  if (deficit <= 0) return blob;

  const head = new Uint8Array(await blob.slice(0, 6).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return blob;
  // Keep the JFIF APP0 immediately after SOI when present.
  const offset = head[3] === 0xe0 ? 4 + ((head[4] << 8) | head[5]) : 2;
  const parts: BlobPart[] = [blob.slice(0, offset)];
  while (deficit >= 4) {
    const length = Math.min(deficit, 65537);
    const comment = new Uint8Array(length);
    comment.set([0xff, 0xfe, (length - 2) >> 8, (length - 2) & 0xff]);
    comment.fill(0x20, 4);
    parts.push(comment);
    deficit -= length;
  }
  // JPEG permits extra 0xff fill bytes immediately before a marker.
  if (deficit) parts.push(new Uint8Array(deficit).fill(0xff));
  parts.push(blob.slice(offset));
  return new Blob(parts, { type: 'image/jpeg' });
}

/**
 * Writes physical DPI into the JPEG JFIF APP0 header (or inserts one immediately
 * after SOI 0xFFD8 if absent) without re-encoding image scan data.
 */
export function injectJpegDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const clampedDpi = Math.max(72, Math.min(2400, Math.round(dpi)));
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    const copy = new Uint8Array(new ArrayBuffer(jpegBytes.length));
    copy.set(jpegBytes);
    return copy;
  }

  const hi = (clampedDpi >> 8) & 0xff;
  const lo = clampedDpi & 0xff;

  // Existing JFIF APP0 right after SOI
  if (
    jpegBytes.length >= 18 &&
    jpegBytes[2] === 0xff &&
    jpegBytes[3] === 0xe0 &&
    jpegBytes[6] === 0x4a && // 'J'
    jpegBytes[7] === 0x46 && // 'F'
    jpegBytes[8] === 0x49 && // 'I'
    jpegBytes[9] === 0x46 && // 'F'
    jpegBytes[10] === 0x00
  ) {
    const out = new Uint8Array(new ArrayBuffer(jpegBytes.length));
    out.set(jpegBytes);
    out[13] = 0x01; // units = pixels per inch
    out[14] = hi;
    out[15] = lo;
    out[16] = hi;
    out[17] = lo;
    return out;
  }

  // Insert 18-byte JFIF APP0 segment right after SOI
  const jfifHeader = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01, // units = DPI
    hi, lo,
    hi, lo,
    0x00, 0x00,
  ]);

  const out = new Uint8Array(new ArrayBuffer(jpegBytes.length + jfifHeader.length));
  out[0] = 0xff;
  out[1] = 0xd8;
  out.set(jfifHeader, 2);
  out.set(jpegBytes.subarray(2), 2 + jfifHeader.length);
  return out;
}

/**
 * Inspects PNG header IHDR/tRNS chunks to determine quickly whether transparency is possible.
 * Returns `false` when guaranteed opaque (color type 0 or 2 with no tRNS chunk before IDAT),
 * `true` when alpha channel or tRNS exists, or `null` if unknown.
 */
export function detectPngMayHaveAlphaFromHeader(bytes: Uint8Array): boolean | null {
  if (
    bytes.length < 29 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }
  const ihdrType =
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
  if (!ihdrType) return null;

  const colorType = bytes[25];
  if (colorType === 4 || colorType === 6) return true;
  if (colorType !== 0 && colorType !== 2 && colorType !== 3) return null;

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len =
      ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
      0;
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    if (type === 'tRNS') return true;
    if (type === 'IDAT') return colorType === 3 ? null : false;
    offset += 12 + len;
  }
  return null;
}

/**
 * Inspects WebP RIFF container header to detect alpha channel support without full decode.
 */
export function detectWebpMayHaveAlphaFromHeader(bytes: Uint8Array): boolean | null {
  if (
    bytes.length < 21 ||
    bytes[0] !== 0x52 || // 'R'
    bytes[1] !== 0x49 || // 'I'
    bytes[2] !== 0x46 || // 'F'
    bytes[3] !== 0x46 || // 'F'
    bytes[8] !== 0x57 || // 'W'
    bytes[9] !== 0x45 || // 'E'
    bytes[10] !== 0x42 || // 'B'
    bytes[11] !== 0x50 // 'P'
  ) {
    return null;
  }
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === 'VP8X') {
    return (bytes[20] & 0x10) !== 0;
  }
  if (chunk === 'VP8 ') {
    return false;
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    return (bytes[24] & 0x10) !== 0;
  }
  return null;
}

/**
 * Fast header-only scan for JPEG EXIF Orientation tag (0x0112), supporting both
 * big-endian (MM) and little-endian (II) TIFF headers. Returns 1 when absent.
 */
export async function detectExifOrientationFromBlob(blob: Blob): Promise<number> {
  try {
    const slice = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
    if (slice.length < 16 || slice[0] !== 0xff || slice[1] !== 0xd8) {
      return 1;
    }

    let offset = 2;
    while (offset + 4 <= slice.length) {
      if (slice[offset] !== 0xff) break;
      const marker = slice[offset + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (slice[offset + 2] << 8) | slice[offset + 3];
      if (segLen < 2 || offset + 2 + segLen > slice.length) break;

      if (
        marker === 0xe1 &&
        segLen >= 16 &&
        slice[offset + 4] === 0x45 && // 'E'
        slice[offset + 5] === 0x78 && // 'x'
        slice[offset + 6] === 0x69 && // 'i'
        slice[offset + 7] === 0x66 && // 'f'
        slice[offset + 8] === 0x00 &&
        slice[offset + 9] === 0x00
      ) {
        const tiffStart = offset + 10;
        const littleEndian = slice[tiffStart] === 0x49 && slice[tiffStart + 1] === 0x49;
        const bigEndian = slice[tiffStart] === 0x4d && slice[tiffStart + 1] === 0x4d;
        if (!littleEndian && !bigEndian) return 1;

        const readU16 = (pos: number): number =>
          littleEndian
            ? slice[pos] | (slice[pos + 1] << 8)
            : (slice[pos] << 8) | slice[pos + 1];
        const readU32 = (pos: number): number =>
          littleEndian
            ? (slice[pos] | (slice[pos + 1] << 8) | (slice[pos + 2] << 16) | (slice[pos + 3] << 24)) >>> 0
            : ((slice[pos] << 24) | (slice[pos + 1] << 16) | (slice[pos + 2] << 8) | slice[pos + 3]) >>> 0;

        if (readU16(tiffStart + 2) !== 42) return 1;
        const ifdOffset = readU32(tiffStart + 4);
        const ifdStart = tiffStart + ifdOffset;
        if (ifdStart + 2 > offset + 2 + segLen) return 1;

        const entries = readU16(ifdStart);
        for (let i = 0; i < entries; i++) {
          const entryPos = ifdStart + 2 + i * 12;
          if (entryPos + 12 > offset + 2 + segLen) break;
          if (readU16(entryPos) === 0x0112) {
            const val = readU16(entryPos + 8);
            return val >= 1 && val <= 8 ? val : 1;
          }
        }
        return 1;
      }
      offset += 2 + segLen;
    }
  } catch {
    return 1;
  }
  return 1;
}

function classifyProfileBytes(slice: Uint8Array): string {
  // Handle both ASCII and UTF-16BE (mluc) ICC description tags by dropping null bytes
  let compact = '';
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    if (b === 0) continue;
    compact += b >= 32 && b < 127 ? String.fromCharCode(b) : ' ';
  }
  const lower = compact.toLowerCase();
  if (
    lower.includes('display p3') ||
    lower.includes('p3 d65') ||
    lower.includes('sp3') ||
    /\bp3\b/.test(lower)
  ) {
    return 'Display P3';
  }
  if (lower.includes('adobe rgb') || lower.includes('adobergb')) return 'Adobe RGB';
  if (lower.includes('prophoto') || lower.includes('romm')) return 'ProPhoto RGB';
  if (lower.includes('srgb')) return 'sRGB';
  return 'ICC Profile';
}

/**
 * Inspects JPEG APP2 ICC_PROFILE, PNG iCCP/sRGB, or WebP ICCP header bytes to
 * identify embedded color profile metadata.
 */
export function detectColorProfileName(bytes: Uint8Array): string | null {
  if (bytes.length < 16) return null;

  // JPEG APP2 ICC_PROFILE
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    const limit = Math.min(bytes.length, 262144);
    while (offset + 4 <= limit) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (segLen < 2 || offset + 2 + segLen > bytes.length) break;

      if (marker === 0xe2 && segLen > 16) {
        const sig = String.fromCharCode(...bytes.slice(offset + 4, offset + 15));
        if (sig === 'ICC_PROFILE') {
          const textSlice = bytes.slice(offset + 18, Math.min(offset + 2 + segLen, offset + 2048));
          return classifyProfileBytes(textSlice);
        }
      }
      offset += 2 + segLen;
    }
    return null;
  }

  // PNG iCCP / sRGB
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    let offset = 8;
    const limit = Math.min(bytes.length, 262144);
    while (offset + 12 <= limit) {
      const len =
        ((bytes[offset] << 24) |
          (bytes[offset + 1] << 16) |
          (bytes[offset + 2] << 8) |
          bytes[offset + 3]) >>>
        0;
      const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
      if (type === 'iCCP') {
        const end = Math.min(bytes.length, offset + 8 + Math.min(len, 128));
        return classifyProfileBytes(bytes.slice(offset + 8, end));
      }
      if (type === 'sRGB') return 'sRGB';
      if (type === 'IDAT') break;
      offset += 12 + len;
    }
    return null;
  }

  // WebP ICCP
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) {
    let offset = 12;
    const limit = Math.min(bytes.length, 262144);
    while (offset + 8 <= limit) {
      const type = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const size =
        (bytes[offset + 4] |
          (bytes[offset + 5] << 8) |
          (bytes[offset + 6] << 16) |
          (bytes[offset + 7] << 24)) >>>
        0;
      if (type === 'ICCP') {
        const textSlice = bytes.slice(offset + 8, Math.min(offset + 8 + size, offset + 2048));
        return classifyProfileBytes(textSlice);
      }
      offset += 8 + size + (size & 1);
    }
  }

  return null;
}

/**
 * Decodes HEIC/HEIF blobs to a raw RGBA ImageBitmap without intermediate JPEG encoding.
 * Uses native browser `createImageBitmap` fast-path on Safari/WebKit first, falling
 * back lazily to `heic-to` WASM on Chromium/Firefox.
 */
export async function decodeHeicSmart(
  blob: Blob
): Promise<{ bitmap: ImageBitmap; decoder: HeicDecoderKind }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const nativeBitmap = await createImageBitmap(blob);
      if (nativeBitmap.width > 0 && nativeBitmap.height > 0) {
        return { bitmap: nativeBitmap, decoder: 'native-browser' };
      }
      nativeBitmap.close();
    } catch {
      // Chromium/Firefox do not natively decode HEIC/HEIF yet; use heic-to WASM
    }
  }

  const { heicTo } = await import('heic-to/csp');
  const bitmap = await heicTo({ blob, type: 'bitmap' });
  return { bitmap, decoder: 'heic-to-wasm' };
}
