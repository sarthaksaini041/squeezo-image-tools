import { detectFormatFromBytes, sanitizeSvgText } from './image-engine/magic-bytes';

export const MAX_BASE64_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_CHARS = 4 * Math.ceil(MAX_BASE64_IMAGE_BYTES / 3);
const MAX_BASE64_INPUT_CHARS = MAX_BASE64_CHARS + 256 * 1024; // URI label and line wrapping
const MAX_SVG_PREVIEW_BYTES = 512 * 1024;
const SVG_NS = 'http://www.w3.org/2000/svg';

const FORMATS = {
  jpeg: ['image/jpeg', 'jpg'], png: ['image/png', 'png'], webp: ['image/webp', 'webp'],
  gif: ['image/gif', 'gif'], bmp: ['image/bmp', 'bmp'], avif: ['image/avif', 'avif'],
  svg: ['image/svg+xml', 'svg'], ico: ['image/x-icon', 'ico'],
} as const;
const MIME_ALIAS: ReadonlyMap<string, string> = new Map([
  ['image/jpg', 'image/jpeg'], ['image/pjpeg', 'image/jpeg'],
  ['image/vnd.microsoft.icon', 'image/x-icon'], ['image/x-ms-bmp', 'image/bmp'],
]);

/** Verify ftyp bounds and brand positions. HEIF/MP4 extension claims never imply AVIF. */
function isAvif(bytes: Uint8Array<ArrayBuffer>): boolean {
  if (bytes.length < 16 || bytes[4] !== 102 || bytes[5] !== 116 || bytes[6] !== 121 || bytes[7] !== 112) return false;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxSize = data.getUint32(0);
  const brandOffset = boxSize === 1 ? 16 : 8;
  if (boxSize === 1 && (bytes.length < 24 || data.getUint32(8) !== 0)) return false;
  const end = boxSize === 1 ? data.getUint32(12) : boxSize;
  if (end < brandOffset + 8 || end > bytes.length || (end - brandOffset) % 4 !== 0) return false;
  // The major brand is followed by a minor version, not another brand.
  const matches = (i: number) => {
    const brand = data.getUint32(i);
    return brand === 0x61766966 || brand === 0x61766973; // avif or avis
  };
  if (matches(brandOffset)) return true;
  for (let i = brandOffset + 8; i < end; i += 4) if (matches(i)) return true;
  return false;
}

function isIco(bytes: Uint8Array<ArrayBuffer>): boolean {
  if (bytes.length < 22 || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0) return false;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = data.getUint16(4, true);
  return count > 0 && 6 + count * 16 < bytes.length;
}

function svgText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Detect a UTF-8 XML preamble with ordinary leading comments; the browser validates the XML root. */
function hasSvgPreamble(bytes: Uint8Array): boolean {
  if (bytes.length > MAX_SVG_PREVIEW_BYTES || bytes.length < 4) return false;
  const first = bytes[0];
  if (first !== 0x3c && first !== 0xef && first !== 9 && first !== 10 && first !== 13 && first !== 32) return false;
  const text = svgText(bytes);
  if (text === null) return false;
  let i = 0;
  const skipSpace = () => {
    while (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r') i++;
  };
  skipSpace();
  if (text.startsWith('<?xml', i) && /[ \t\r\n]/.test(text[i + 5] ?? '')) {
    const end = text.indexOf('?>', i + 5);
    if (end === -1) return false;
    i = end + 2;
    skipSpace();
  }
  while (text.startsWith('<!--', i)) {
    const end = text.indexOf('-->', i + 4);
    if (end === -1) return false;
    i = end + 3;
    skipSpace();
  }
  return text.startsWith('<svg', i) && /[ \t\r\n/>]/.test(text[i + 4] ?? '');
}

export function parseBase64Image(input: string) {
  if (input.length > MAX_BASE64_INPUT_CHARS) {
    return { error: 'The input is too long. Choose an image up to 10 MiB and remove extra whitespace.' } as const;
  }
  const text = input.trim().replace(/^["']|["']$/g, '');
  if (!text) return null;
  const match = /^data:([\w/+.-]*)(?:;[\w-]+=[^,;\s]+)*;base64,(.*)$/is.exec(text);
  if (!match && /^data:/i.test(text)) return { error: 'Use a Base64 data URI or paste only the Base64 characters.' } as const;
  const payload = (match ? match[2] : text).replace(/\s+/g, '');
  if (payload.length > MAX_BASE64_CHARS) {
    return { error: 'The decoded image must be at most 10 MiB.' } as const;
  }
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  if (Math.floor((payload.length - padding) * 3 / 4) > MAX_BASE64_IMAGE_BYTES) {
    return { error: 'The decoded image must be at most 10 MiB.' } as const;
  }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(payload)) return { error: 'This is not valid Base64 text.' } as const;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const bin = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return { error: 'This Base64 text could not be decoded.' } as const;
  }

  const header = detectFormatFromBytes(bytes.subarray(0, 512));
  const avif = isAvif(bytes);
  const format = avif ? 'avif' : isIco(bytes) ? 'ico' : header === 'unknown' && hasSvgPreamble(bytes) ? 'svg' : header;
  if (format === 'unknown' || format === 'heic' || format === 'heif' || (format === 'avif' && !avif)) {
    return { error: 'The Base64 decoded, but its bytes do not match a supported image type.' } as const;
  }
  const declared = match?.[1].toLowerCase();
  const [mime, ext] = FORMATS[format];
  const mismatch = Boolean(declared && declared !== 'application/octet-stream' && (MIME_ALIAS.get(declared) ?? declared) !== mime);
  return { bytes, mime, ext, mismatch } as const;
}

/** A preview filter, not SVG sanitization. Never embed parsed XML or offer these bytes as an SVG download. */
export function svgPreviewProblem(bytes: Uint8Array): string | null {
  if (bytes.length > MAX_SVG_PREVIEW_BYTES) return 'SVG preview supports files up to 512 KiB.';
  const text = svgText(bytes);
  if (text === null) return 'SVG preview supports UTF-8 files only.';
  if (/<!DOCTYPE\b/i.test(text)) return 'SVG with a document type is not supported.';
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NS || doc.getElementsByTagName('parsererror').length) {
    return 'This SVG is not a valid SVG image.';
  }
  if (!sanitizeSvgText(text).safe || /<\?xml-stylesheet\b/i.test(text)) {
    return 'SVG with scripts, event handlers or embedded content is not supported.';
  }
  for (const el of Array.from(doc.getElementsByTagName('*'))) {
    if (['script', 'foreignobject'].includes(el.localName.toLowerCase())
      || Array.from(el.attributes).some((a) => /^on/i.test(a.localName)
        || (/^href$/i.test(a.localName) && /^javascript:/i.test(a.value.replace(/[\s\u0000-\u001f]+/g, ''))))) {
      return 'SVG with scripts, event handlers or embedded content is not supported.';
    }
  }
  return null;
}
