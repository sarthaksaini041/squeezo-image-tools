import { MAX_DIMENSION, MAX_PIXELS } from '../image-engine/magic-bytes';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const validDepth: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16],
};
const LIMIT_MESSAGE = 'This image is too large to edit. Resize it to 50 megapixels or less, with no side longer than 16,384 pixels.';

export function checkCutoutDimensions(width: number, height: number) {
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new Error(LIMIT_MESSAGE);
  }
}

export function pngHeaderDimensions(bytes: Uint8Array) {
  if (bytes.length !== 33 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return null;
  if (!validDepth[bytes[25]]?.includes(bytes[24]) || bytes[26] || bytes[27] || bytes[28] > 1) return null;
  let crc = 0xffffffff;
  for (let i = 12; i < 29; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  if (((crc ^ 0xffffffff) >>> 0) !== view.getUint32(29)) return null;
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width > 0x7fffffff || height > 0x7fffffff) return null;
  return { width, height };
}

export async function decodeCutoutImage<T>(file: Blob, decode: (file: Blob) => Promise<T>): Promise<T> {
  let dimensions: ReturnType<typeof pngHeaderDimensions> = null;
  try {
    dimensions = pngHeaderDimensions(new Uint8Array(await file.slice(0, 33).arrayBuffer()));
  } catch { /* Let the browser decoder handle unreadable headers. */ }
  if (dimensions) checkCutoutDimensions(dimensions.width, dimensions.height);
  return decode(file);
}
