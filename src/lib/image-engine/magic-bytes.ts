import type { DetectedFormat, ValidationResult } from './types';

export const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per file guard
export const MAX_PIXELS = 50_000_000; // 50 MP decompression bomb guard
export const MAX_DIMENSION = 16384;

const FORMAT_META: Record<Exclude<DetectedFormat, 'unknown'>, { mime: string; ext: string }> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
  heic: { mime: 'image/heic', ext: 'heic' },
  avif: { mime: 'image/avif', ext: 'avif' },
  heif: { mime: 'image/heif', ext: 'heif' },
  gif: { mime: 'image/gif', ext: 'gif' },
  bmp: { mime: 'image/bmp', ext: 'bmp' },
  svg: { mime: 'image/svg+xml', ext: 'svg' },
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx']);
const HEIF_BRANDS = new Set(['mif1', 'msf1', 'heif', 'heim', 'heis', 'hevm', 'hevs']);

function ascii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function detectFormatFromBytes(bytes: Uint8Array): DetectedFormat {
  if (bytes.length < 4) return 'unknown';

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return 'webp';
  }

  // GIF: GIF87a / GIF89a
  if (bytes.length >= 6 && (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a')) {
    return 'gif';
  }

  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'bmp';
  }

  // AVIF and HEIC share the same ISO container and can also advertise generic HEIF brands.
  if (bytes.length >= 16 && ascii(bytes, 4, 4) === 'ftyp') {
    const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    const brands = [ascii(bytes, 8, 4)];
    for (let i = 16; i + 4 <= Math.min(bytes.length, boxSize); i += 4) {
      brands.push(ascii(bytes, i, 4));
    }
    if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif';
    if (brands.some((brand) => HEIC_BRANDS.has(brand))) return 'heic';
    if (brands.some((brand) => HEIF_BRANDS.has(brand))) return 'heif';
  }

  // SVG: text starting with optional BOM/whitespace then <svg or <?xml ... <svg
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).trimStart();
  const lower = headText.toLowerCase();
  if (lower.startsWith('<svg') || (lower.startsWith('<?xml') && lower.includes('<svg'))) {
    return 'svg';
  }

  return 'unknown';
}

export function sanitizeSvgText(svgText: string): { safe: boolean; cleaned: string; reason?: string } {
  const lower = svgText.toLowerCase();
  if (lower.includes('<script') || lower.includes('javascript:')) {
    return { safe: false, cleaned: '', reason: 'SVG contains executable script tags or javascript URIs.' };
  }
  if (/\son[a-z]+\s*=/i.test(svgText)) {
    return { safe: false, cleaned: '', reason: 'SVG contains inline event handler attributes.' };
  }
  if (/<foreignobject\b/i.test(svgText)) {
    return { safe: false, cleaned: '', reason: 'SVG contains foreignObject elements which are blocked for safety.' };
  }
  return { safe: true, cleaned: svgText };
}

export async function validateImageFile(
  file: Blob,
  allowedFormats?: DetectedFormat[],
  maxBytes: number = MAX_FILE_BYTES
): Promise<ValidationResult> {
  if (!file || file.size === 0) {
    return {
      valid: false,
      format: 'unknown',
      mimeType: '',
      extension: '',
      error: 'The selected file is empty (0 bytes).',
    };
  }

  if (file.size > maxBytes) {
    return {
      valid: false,
      format: 'unknown',
      mimeType: '',
      extension: '',
      error: `File exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB safety limit.`,
    };
  }

  const headSlice = await file.slice(0, 512).arrayBuffer();
  const bytes = new Uint8Array(headSlice);
  const detected = detectFormatFromBytes(bytes);

  if (detected === 'unknown') {
    return {
      valid: false,
      format: 'unknown',
      mimeType: '',
      extension: '',
      error: 'Unrecognized or corrupted image header. File signature does not match a supported image format.',
    };
  }

  if (detected === 'svg') {
    const fullText = await file.text();
    const check = sanitizeSvgText(fullText);
    if (!check.safe) {
      return {
        valid: false,
        format: 'svg',
        mimeType: 'image/svg+xml',
        extension: 'svg',
        error: check.reason || 'Unsafe SVG content rejected.',
      };
    }
  }

  if (allowedFormats && allowedFormats.length > 0 && !allowedFormats.includes(detected)) {
    return {
      valid: false,
      format: detected,
      mimeType: FORMAT_META[detected].mime,
      extension: FORMAT_META[detected].ext,
      error: `Detected ${detected.toUpperCase()} file, but this tool accepts ${allowedFormats.map((f) => f.toUpperCase()).join(', ')}.`,
    };
  }

  return {
    valid: true,
    format: detected,
    mimeType: FORMAT_META[detected].mime,
    extension: FORMAT_META[detected].ext,
  };
}
