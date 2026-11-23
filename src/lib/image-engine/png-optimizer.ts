import { bitmapToImageData } from './decode';

export interface PngOptimizeOptions {
  mode: 'lossless' | 'lossy';
  /** Number of palette colors for lossy quantization (16..256). Ignored in lossless mode. */
  colors?: number;
  /** Skip checking lossless when binary searching palette counts in compress-to-kb */
  skipLosslessComparison?: boolean;
}

export interface PngOptimizeResult {
  blob: Blob;
  modeUsed: 'lossless' | 'lossy';
  usedOriginalFallback: boolean;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/**
 * Strips non-pixel ancillary metadata chunks (`eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME`) from PNG
 * bytes while keeping critical image and color chunks untouched.
 */
export function stripAncillaryPngChunks(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    const copy = new Uint8Array(new ArrayBuffer(bytes.length));
    copy.set(bytes);
    return copy;
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const len =
      ((bytes[pos] << 24) |
        (bytes[pos + 1] << 16) |
        (bytes[pos + 2] << 8) |
        bytes[pos + 3]) >>>
      0;
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const totalLen = 12 + len;
    if (pos + totalLen > bytes.length) {
      kept.push(bytes.subarray(pos));
      break;
    }
    if (
      type !== 'eXIf' &&
      type !== 'tEXt' &&
      type !== 'zTXt' &&
      type !== 'iTXt' &&
      type !== 'tIME'
    ) {
      kept.push(bytes.subarray(pos, pos + totalLen));
    }
    pos += totalLen;
    if (type === 'IEND') break;
  }
  return concatChunks(kept);
}

function toArrayBuffer(rgba: Uint8ClampedArray): ArrayBuffer {
  const buf = new ArrayBuffer(rgba.byteLength);
  new Uint8Array(buf).set(rgba);
  return buf;
}

/**
 * Optimizes straight RGBA pixel data into a PNG Blob using UPNG.
 * Avoids redundant canvas re-renders during binary search when pixel buffer is already extracted.
 */
export async function optimizePngRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: PngOptimizeOptions,
  originalSizeBytes?: number,
  originalBlob?: Blob
): Promise<PngOptimizeResult> {
  const UPNG = (await import('upng-js')).default;
  const rgbaBuffer = toArrayBuffer(rgba);

  if (options.mode === 'lossless') {
    const upngBuf = UPNG.encode([rgbaBuffer], width, height, 0);
    let bestBlob = new Blob([upngBuf], { type: 'image/png' });
    let usedOriginal = false;

    if (originalBlob) {
      const strippedOriginal = stripAncillaryPngChunks(new Uint8Array(await originalBlob.arrayBuffer()));
      if (strippedOriginal.byteLength < bestBlob.size) {
        bestBlob = new Blob([strippedOriginal], { type: 'image/png' });
        usedOriginal = true;
      }
    } else if (originalSizeBytes && originalSizeBytes < bestBlob.size) {
      usedOriginal = true;
    }

    return {
      blob: bestBlob,
      modeUsed: 'lossless',
      usedOriginalFallback: usedOriginal,
    };
  }

  const cnum = Math.max(16, Math.min(256, Math.round(options.colors ?? 128)));
  const quantizedBuf = UPNG.encode([rgbaBuffer], width, height, cnum);
  const quantizedBlob = new Blob([quantizedBuf], { type: 'image/png' });

  // Guard: simple flat PNGs (e.g., 2-color diagrams) can compress even smaller losslessly than forced cnum palette
  if (!options.skipLosslessComparison) {
    const losslessBuf = UPNG.encode([rgbaBuffer], width, height, 0);
    if (losslessBuf.byteLength <= quantizedBlob.size) {
      return {
        blob: new Blob([losslessBuf], { type: 'image/png' }),
        modeUsed: 'lossless',
        usedOriginalFallback: false,
      };
    }
  }

  return {
    blob: quantizedBlob,
    modeUsed: 'lossy',
    usedOriginalFallback: false,
  };
}

export async function optimizePngBitmap(
  bitmap: ImageBitmap,
  options: PngOptimizeOptions,
  originalSizeBytes?: number,
  originalBlob?: Blob
): Promise<PngOptimizeResult> {
  const imgData = bitmapToImageData(bitmap);
  return optimizePngRgba(
    imgData.data,
    bitmap.width,
    bitmap.height,
    options,
    originalSizeBytes,
    originalBlob
  );
}
