import type { DetectedFormat, OutputFormat } from './types';

// JPEG segments may contain thumbnails or metadata before the frame header.
const JPEG_HEADER_LIMIT = 32 * 1024;

function jpegFrame(header: DataView) {
  let width = 0;
  let height = 0;
  for (let offset = 2; offset + 4 <= header.byteLength;) {
    if (header.getUint8(offset++) !== 0xff) break;
    while (offset < header.byteLength && header.getUint8(offset) === 0xff) offset++;
    if (offset + 3 > header.byteLength) break;
    const marker = header.getUint8(offset++);
    if (marker === 0xd9 || marker === 0) break;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = header.getUint16(offset);
    if (length < 2 || offset + length > header.byteLength) break;
    if (marker === 0xda) return { width, height, pixels: width * height, dataOffset: offset + length };
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
      height = header.getUint16(offset + 3);
      width = header.getUint16(offset + 5);
    }
    offset += length;
  }
  return { width, height, pixels: width * height, dataOffset: 0 };
}

/** Read JPEG's stored frame axes before any EXIF display rotation. */
export function readJpegStoredDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const { width, height } = jpegFrame(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  return width && height ? { width, height } : null;
}

export async function likelyNeedsAggressiveCompression(
  file: Blob,
  format: DetectedFormat,
  output: 'auto' | OutputFormat,
  targetBytes: number,
  allowResize: boolean,
): Promise<boolean> {
  if (file.size <= targetBytes) return false;

  // Use conservative thresholds to avoid interrupting everyday conversions.
  // A source byte count is a weak signal by itself, especially for raw BMPs.
  const hasUsefulSourceSize = format !== 'bmp' && format !== 'gif';
  const resizeFactor = allowResize ? 0.78 ** 2 : 1;
  if (format !== 'jpeg') {
    const tightRatio = output === 'png' ? 0.06 : 0.025;
    return hasUsefulSourceSize && targetBytes < file.size * tightRatio * resizeFactor;
  }

  try {
    const header = new DataView(await file.slice(0, JPEG_HEADER_LIMIT).arrayBuffer());
    const { pixels, dataOffset } = jpegFrame(header);
    // If metadata takes up the entire bounded read, the source size is too
    // uncertain to use. Let the normal compressor handle it.
    if (!pixels || !dataOffset) return false;
    const imageBytes = file.size - dataOffset;
    const estimatedFloor = Math.min(imageBytes * 0.23, pixels * 0.08);
    return targetBytes < estimatedFloor * resizeFactor;
  } catch {
    return false;
  }
}
