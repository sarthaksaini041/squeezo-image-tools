import {
  decodeHeicSmart,
  detectColorProfileName,
  encodeJpegRgba,
  encodeWebpRgba,
} from './codecs';
import { bitmapToImageData, decodeImageBlob } from './decode';
import { detectFormatFromBytes } from './magic-bytes';
import type { DetectedFormat, MetadataStripOptions, MetadataSummary } from './types';

function formatTagValue(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.slice(0, 6).map(String).join(', ');
  if (val instanceof Uint8Array) return `[Binary ${val.length} bytes]`;
  if (typeof val === 'object' && val !== null) return JSON.stringify(val).slice(0, 80);
  return String(val);
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function startsWithAscii(bytes: Uint8Array, offset: number, prefix: string): boolean {
  if (offset + prefix.length > bytes.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

interface BinaryMetadataScan {
  hasExifSegment: boolean;
  hasXmpSegment: boolean;
  hasIptcSegment: boolean;
  hasComments: boolean;
  hasIcc: boolean;
  hasTrailingData: boolean;
  iccProfileName?: string;
  extraTags: Array<{ key: string; value: string }>;
}

function scanBinaryMetadataChunks(bytes: Uint8Array, format: DetectedFormat): BinaryMetadataScan {
  const result: BinaryMetadataScan = {
    hasExifSegment: false,
    hasXmpSegment: false,
    hasIptcSegment: false,
    hasComments: false,
    hasIcc: false,
    hasTrailingData: false,
    iccProfileName: detectColorProfileName(bytes) || undefined,
    extraTags: [],
  };

  if (format === 'jpeg' && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    while (pos + 2 <= bytes.length) {
      if (bytes[pos] !== 0xff) break;
      while (pos < bytes.length - 1 && bytes[pos + 1] === 0xff) pos++;
      if (pos + 1 >= bytes.length) break;
      const marker = bytes[pos + 1];

      if (marker === 0xd9) {
        if (pos + 2 < bytes.length) {
          result.hasTrailingData = true;
          result.extraTags.push({
            key: 'TrailingData',
            value: `${bytes.length - (pos + 2)} bytes after EOI`,
          });
        }
        break;
      }
      if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        pos += 2;
        continue;
      }
      if (marker === 0xda) {
        // Scan entropy stream carefully to inspect post-SOS markers/trailing bytes too
        if (pos + 3 >= bytes.length) break;
        const sosLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
        let p = pos + 2 + sosLen;
        while (p < bytes.length - 1) {
          if (bytes[p] === 0xff) {
            const next = bytes[p + 1];
            if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
              p += 2;
              continue;
            }
            if (next === 0xff) {
              p++;
              continue;
            }
            break;
          }
          p++;
        }
        pos = p;
        continue;
      }

      if (pos + 3 >= bytes.length) break;
      const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      const segEnd = pos + 2 + segLen;
      if (segLen < 2 || segEnd > bytes.length) break;
      const payloadStart = pos + 4;

      if (marker === 0xe1) {
        if (startsWithAscii(bytes, payloadStart, 'Exif')) {
          result.hasExifSegment = true;
        } else if (
          startsWithAscii(bytes, payloadStart, 'http://ns.adobe.com/xap/') ||
          startsWithAscii(bytes, payloadStart, 'http://ns.adobe.com/xmp/extension/')
        ) {
          result.hasXmpSegment = true;
        }
      } else if (marker === 0xed) {
        result.hasIptcSegment = true;
        result.extraTags.push({ key: 'IPTC/PhotoshopIRB', value: `${segLen - 2} bytes` });
      } else if (marker === 0xe2) {
        if (startsWithAscii(bytes, payloadStart, 'ICC_PROFILE')) {
          result.hasIcc = true;
          result.extraTags.push({
            key: 'ColorProfile',
            value: result.iccProfileName || `ICC Profile (${segLen - 2} bytes)`,
          });
        } else if (startsWithAscii(bytes, payloadStart, 'MPF')) {
          result.hasExifSegment = true;
          result.extraTags.push({ key: 'MPFThumbnail', value: `${segLen - 2} bytes` });
        }
      } else if (marker === 0xec) {
        result.hasIptcSegment = true;
        result.extraTags.push({ key: 'APP12Info', value: `${segLen - 2} bytes` });
      } else if (marker === 0xfe) {
        result.hasComments = true;
        const text = new TextDecoder('utf-8', { fatal: false })
          .decode(bytes.subarray(payloadStart, Math.min(segEnd, payloadStart + 80)))
          .replace(/\0/g, '')
          .trim();
        result.extraTags.push({ key: 'Comment', value: text || `${segLen - 2} bytes` });
      }
      pos = segEnd;
    }
  } else if (format === 'png' && bytes.length >= 8) {
    let pos = 8;
    while (pos + 12 <= bytes.length) {
      const len =
        ((bytes[pos] << 24) |
          (bytes[pos + 1] << 16) |
          (bytes[pos + 2] << 8) |
          bytes[pos + 3]) >>>
        0;
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      if (pos + 12 + len > bytes.length) break;
      if (type === 'eXIf' || type === 'tIME') {
        result.hasExifSegment = true;
        result.extraTags.push({ key: `PNG:${type}`, value: `${len} bytes` });
      } else if (type === 'tEXt' || type === 'zTXt') {
        result.hasComments = true;
        const preview = new TextDecoder('utf-8', { fatal: false })
          .decode(bytes.subarray(pos + 8, Math.min(pos + 8 + len, pos + 72)))
          .replace(/\0/g, ': ');
        result.extraTags.push({ key: `PNG:${type}`, value: preview.slice(0, 64) });
      } else if (type === 'iTXt') {
        result.hasXmpSegment = true;
        result.extraTags.push({ key: 'PNG:iTXt', value: `${len} bytes` });
      } else if (type === 'iCCP') {
        result.hasIcc = true;
        result.extraTags.push({ key: 'ColorProfile', value: result.iccProfileName || 'ICC Profile' });
      }
      pos += 12 + len;
      if (type === 'IEND') break;
    }
  } else if (format === 'webp' && bytes.length >= 12) {
    let pos = 12;
    while (pos + 8 <= bytes.length) {
      const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const chunkSize =
        (bytes[pos + 4] | (bytes[pos + 5] << 8) | (bytes[pos + 6] << 16) | (bytes[pos + 7] << 24)) >>>
        0;
      if (fourcc === 'EXIF') result.hasExifSegment = true;
      else if (fourcc === 'XMP ') result.hasXmpSegment = true;
      else if (fourcc === 'ICCP') {
        result.hasIcc = true;
        result.extraTags.push({ key: 'ColorProfile', value: result.iccProfileName || 'ICC Profile' });
      }
      pos += 8 + chunkSize + (chunkSize & 1);
    }
  }

  return result;
}

export async function readMetadata(blob: Blob): Promise<MetadataSummary> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const format = detectFormatFromBytes(bytes.subarray(0, 512));
  const binaryScan = scanBinaryMetadataChunks(bytes, format);

  const exifr = await import('exifr');
  let parsed: Record<string, unknown> | undefined;
  try {
    parsed = await exifr.parse(blob, {
      tiff: true,
      exif: true,
      gps: true,
      xmp: true,
      iptc: true,
      icc: true,
      jfif: false,
      ihdr: true,
      translateKeys: true,
      translateValues: true,
    });
  } catch {
    parsed = undefined;
  }

  let gpsCoords: { latitude?: number; longitude?: number } | undefined;
  try {
    gpsCoords = await exifr.gps(blob);
  } catch {
    gpsCoords = undefined;
  }

  const STRUCTURAL_IHDR_KEYS = new Set([
    'ImageWidth',
    'ImageHeight',
    'BitDepth',
    'ColorType',
    'Compression',
    'Filter',
    'Interlace',
  ]);
  const tags = parsed || {};
  const allKeys = Object.keys(tags).filter((k) => tags[k] !== undefined && tags[k] !== null);
  const keys = allKeys.filter((k) => !STRUCTURAL_IHDR_KEYS.has(k));

  const hasGps =
    typeof gpsCoords?.latitude === 'number' ||
    typeof gpsCoords?.longitude === 'number' ||
    keys.some((k) => k.toLowerCase().includes('gps'));

  const hasExif =
    binaryScan.hasExifSegment ||
    keys.some((k) =>
      ['Make', 'Model', 'ExposureTime', 'FNumber', 'ISO', 'DateTimeOriginal', 'LensModel', 'Orientation'].includes(k)
    ) ||
    hasGps;

  const hasXmp = binaryScan.hasXmpSegment || Boolean(tags.xmp || tags.CreatorTool || tags.MetadataDate);
  const hasIptc =
    binaryScan.hasIptcSegment ||
    Boolean(tags.Byline || tags.CopyrightNotice || tags.Headline || tags.Keywords);

  const previewTags = keys.slice(0, 24).map((k) => ({
    key: k,
    value: formatTagValue(tags[k]),
  }));
  const seenKeys = new Set(previewTags.map((t) => t.key.toLowerCase()));
  for (const extra of binaryScan.extraTags) {
    if (!seenKeys.has(extra.key.toLowerCase()) && previewTags.length < 32) {
      previewTags.push(extra);
    }
  }

  const extraTagCount = binaryScan.extraTags.filter((e) => !seenKeys.has(e.key.toLowerCase())).length;

  return {
    format,
    width:
      typeof tags.ImageWidth === 'number'
        ? tags.ImageWidth
        : typeof tags.ExifImageWidth === 'number'
          ? tags.ExifImageWidth
          : undefined,
    height:
      typeof tags.ImageHeight === 'number'
        ? tags.ImageHeight
        : typeof tags.ExifImageHeight === 'number'
          ? tags.ExifImageHeight
          : undefined,
    hasGps,
    latitude: gpsCoords?.latitude,
    longitude: gpsCoords?.longitude,
    altitude: typeof tags.GPSAltitude === 'number' ? tags.GPSAltitude : undefined,
    cameraMake: typeof tags.Make === 'string' ? tags.Make : undefined,
    cameraModel: typeof tags.Model === 'string' ? tags.Model : undefined,
    lensModel: typeof tags.LensModel === 'string' ? tags.LensModel : undefined,
    dateTaken: tags.DateTimeOriginal
      ? formatTagValue(tags.DateTimeOriginal)
      : tags.CreateDate
        ? formatTagValue(tags.CreateDate)
        : undefined,
    software:
      typeof tags.Software === 'string'
        ? tags.Software
        : typeof tags.CreatorTool === 'string'
          ? tags.CreatorTool
          : undefined,
    orientation: typeof tags.Orientation === 'number' ? tags.Orientation : undefined,
    hasExif,
    hasXmp,
    hasIptc,
    hasComments: binaryScan.hasComments,
    hasIcc: binaryScan.hasIcc,
    iccProfileName: binaryScan.iccProfileName,
    hasTrailingData: binaryScan.hasTrailingData,
    tagCount: keys.length + extraTagCount,
    previewTags,
  };
}

/**
 * Lossless binary segment stripper for JPEG.
 * Handles baseline and progressive scans, APP1 EXIF/XMP/Extended XMP, APP2 (MPF vs ICC_PROFILE),
 * APP12/APP13 IPTC, COM comments, and trailing post-EOI bytes.
 */
export function stripJpegMetadataBytes(bytes: Uint8Array, options: MetadataStripOptions): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Invalid JPEG stream.');
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let pos = 2;

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      kept.push(bytes.subarray(pos));
      break;
    }

    while (pos < bytes.length - 1 && bytes[pos + 1] === 0xff) {
      pos++;
    }
    if (pos + 1 >= bytes.length) break;

    const marker = bytes[pos + 1];

    // EOI: stop immediately so trailing data after EOI is trimmed when stripping metadata
    if (marker === 0xd9) {
      kept.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      if (!options.stripComments && !options.stripExifGps && pos < bytes.length) {
        kept.push(bytes.subarray(pos));
      }
      break;
    }

    // Standalone markers (RST0..RST7, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }

    // SOS (Start of Scan): emit header + entropy bytes cleanly until next non-stuffed JPEG marker
    if (marker === 0xda) {
      if (pos + 3 >= bytes.length) {
        kept.push(bytes.subarray(pos));
        break;
      }
      const sosLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      const scanStart = pos + 2 + sosLen;
      if (sosLen < 2 || scanStart > bytes.length) {
        kept.push(bytes.subarray(pos));
        break;
      }

      let p = scanStart;
      let foundNextMarker = false;
      while (p < bytes.length - 1) {
        if (bytes[p] === 0xff) {
          const next = bytes[p + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
            p += 2;
            continue;
          }
          if (next === 0xff) {
            p++;
            continue;
          }
          foundNextMarker = true;
          break;
        }
        p++;
      }

      if (foundNextMarker) {
        kept.push(bytes.subarray(pos, p));
        pos = p;
        continue;
      } else {
        kept.push(bytes.subarray(pos));
        break;
      }
    }

    if (pos + 3 >= bytes.length) {
      kept.push(bytes.subarray(pos));
      break;
    }

    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const segEnd = pos + 2 + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      kept.push(bytes.subarray(pos));
      break;
    }

    const payloadStart = pos + 4;
    let shouldDrop = false;

    if (marker === 0xe1) {
      const isExif = startsWithAscii(bytes, payloadStart, 'Exif');
      const isXmp =
        startsWithAscii(bytes, payloadStart, 'http://ns.adobe.com/xap/') ||
        startsWithAscii(bytes, payloadStart, 'http://ns.adobe.com/xmp/extension/');
      if (isExif && options.stripExifGps) shouldDrop = true;
      else if (isXmp && options.stripXmp) shouldDrop = true;
      else if (!isExif && !isXmp && options.stripExifGps && options.stripXmp) shouldDrop = true;
    } else if (marker === 0xed && options.stripIptc) {
      shouldDrop = true;
    } else if (marker === 0xec && (options.stripIptc || options.stripExifGps)) {
      // APP12 Picture Info / Ducky
      shouldDrop = true;
    } else if (marker === 0xe2) {
      // Differentiate APP2 ICC_PROFILE vs Multi-Picture Format (MPF) camera preview
      const isIcc = startsWithAscii(bytes, payloadStart, 'ICC_PROFILE');
      const isMpf = startsWithAscii(bytes, payloadStart, 'MPF');
      if (isIcc && options.stripIcc) shouldDrop = true;
      else if (isMpf && options.stripExifGps) shouldDrop = true;
      else if (!isIcc && !isMpf && options.stripIcc && options.stripExifGps) shouldDrop = true;
    } else if (marker === 0xfe && options.stripComments) {
      shouldDrop = true;
    }

    if (!shouldDrop) {
      kept.push(bytes.subarray(pos, segEnd));
    }
    pos = segEnd;
  }

  return concatUint8(kept);
}

/**
 * Lossless binary chunk stripper for PNG.
 * Strips eXIf, tEXt, iTXt, zTXt, tIME, and iCCP (if requested) while leaving IHDR, PLTE, tRNS, IDAT, IEND untouched.
 */
export function stripPngMetadataBytes(bytes: Uint8Array, options: MetadataStripOptions): Uint8Array {
  if (bytes.length < 8) throw new Error('Invalid PNG stream.');

  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const length =
      ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const totalChunkLen = 12 + length;
    if (pos + totalChunkLen > bytes.length) {
      kept.push(bytes.subarray(pos));
      break;
    }

    let drop = false;
    if (type === 'eXIf' && options.stripExifGps) drop = true;
    if ((type === 'tEXt' || type === 'zTXt') && (options.stripComments || options.stripIptc)) drop = true;
    if (type === 'iTXt' && (options.stripXmp || options.stripComments)) drop = true;
    if (type === 'tIME' && options.stripExifGps) drop = true;
    if (type === 'iCCP' && options.stripIcc) drop = true;

    if (!drop) {
      kept.push(bytes.subarray(pos, pos + totalChunkLen));
    }
    pos += totalChunkLen;
    if (type === 'IEND') break;
  }

  return concatUint8(kept);
}

/**
 * Lossless RIFF chunk stripper for WebP (removes EXIF, XMP , ICCP chunks and fixes VP8X flags & RIFF size).
 */
export function stripWebpMetadataBytes(bytes: Uint8Array, options: MetadataStripOptions): Uint8Array {
  if (bytes.length < 12) throw new Error('Invalid WebP stream.');

  const chunks: Uint8Array[] = [];
  let pos = 12;
  let removedExif = false;
  let removedXmp = false;
  let removedIcc = false;

  while (pos + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const chunkSize =
      (bytes[pos + 4] | (bytes[pos + 5] << 8) | (bytes[pos + 6] << 16) | (bytes[pos + 7] << 24)) >>> 0;
    const paddedSize = chunkSize + (chunkSize & 1);
    const totalLen = Math.min(bytes.length - pos, 8 + paddedSize);

    let drop = false;
    if (fourcc === 'EXIF' && options.stripExifGps) {
      drop = true;
      removedExif = true;
    } else if (fourcc === 'XMP ' && options.stripXmp) {
      drop = true;
      removedXmp = true;
    } else if (fourcc === 'ICCP' && options.stripIcc) {
      drop = true;
      removedIcc = true;
    }

    if (!drop) {
      const copy = new Uint8Array(bytes.subarray(pos, pos + totalLen));
      chunks.push(copy);
    }
    pos += totalLen;
  }

  if (chunks.length > 0 && String.fromCharCode(chunks[0][0], chunks[0][1], chunks[0][2], chunks[0][3]) === 'VP8X') {
    let flags = chunks[0][8];
    if (removedIcc) flags &= ~(1 << 5);
    if (removedExif) flags &= ~(1 << 3);
    if (removedXmp) flags &= ~(1 << 2);
    chunks[0][8] = flags;
  }

  const bodyLen = chunks.reduce((s, c) => s + c.length, 0);
  const riffSize = 4 + bodyLen;
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12), 0);
  header[4] = riffSize & 0xff;
  header[5] = (riffSize >> 8) & 0xff;
  header[6] = (riffSize >> 16) & 0xff;
  header[7] = (riffSize >> 24) & 0xff;

  return concatUint8([header, ...chunks]);
}

export async function removeImageMetadata(
  blob: Blob,
  format: DetectedFormat,
  options: MetadataStripOptions
): Promise<{
  cleanedBlob: Blob;
  outputFormat: DetectedFormat;
  beforeSummary: MetadataSummary;
  afterSummary: MetadataSummary;
  method: string;
}> {
  const beforeSummary = await readMetadata(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  let cleanedBlob: Blob;
  let outputFormat: DetectedFormat = format;
  let method = 'Binary header removal';

  const needsOrientationBake =
    options.stripExifGps && beforeSummary.orientation !== undefined && beforeSummary.orientation !== 1;

  if (format === 'heic' || format === 'heif') {
    const { bitmap } = await decodeHeicSmart(blob);
    try {
      const imgData = bitmapToImageData(bitmap, '#ffffff');
      const { blob: jpgBlob } = await encodeJpegRgba(imgData.data, bitmap.width, bitmap.height, {
        quality: 95,
        trellisMultipass: true,
      });
      cleanedBlob = jpgBlob;
      outputFormat = 'jpeg';
      method = 'HEIC decoded and re-encoded to clean JPEG without metadata headers';
    } finally {
      bitmap.close();
    }
  } else if (needsOrientationBake) {
    const decoded = await decodeImageBlob(blob);
    try {
      const imgData = bitmapToImageData(decoded.bitmap, format === 'jpeg' ? '#ffffff' : undefined);
      if (format === 'png') {
        const UPNG = (await import('upng-js')).default;
        const buf = UPNG.encode([imgData.data.buffer], decoded.width, decoded.height, 0);
        cleanedBlob = new Blob([buf], { type: 'image/png' });
        outputFormat = 'png';
      } else if (format === 'webp') {
        const { blob: webpBlob } = await encodeWebpRgba(imgData.data, decoded.width, decoded.height, {
          quality: 95,
        });
        cleanedBlob = webpBlob;
        outputFormat = 'webp';
      } else {
        const { blob: jpgBlob } = await encodeJpegRgba(imgData.data, decoded.width, decoded.height, {
          quality: 95,
          trellisMultipass: true,
        });
        cleanedBlob = jpgBlob;
        outputFormat = 'jpeg';
      }
      method = 'Orientation baked and re-encoded without metadata headers';
    } finally {
      decoded.bitmap.close();
    }
  } else if (format === 'jpeg') {
    const cleanBytes = stripJpegMetadataBytes(bytes, options);
    cleanedBlob = new Blob([cleanBytes.buffer as ArrayBuffer], { type: 'image/jpeg' });
    method = 'Lossless JPEG segment removal (pixel data untouched)';
  } else if (format === 'png') {
    const cleanBytes = stripPngMetadataBytes(bytes, options);
    cleanedBlob = new Blob([cleanBytes.buffer as ArrayBuffer], { type: 'image/png' });
    method = 'Lossless PNG metadata chunk removal (pixel data untouched)';
  } else if (format === 'webp') {
    const cleanBytes = stripWebpMetadataBytes(bytes, options);
    cleanedBlob = new Blob([cleanBytes.buffer as ArrayBuffer], { type: 'image/webp' });
    method = 'Lossless WebP RIFF metadata chunk removal (pixel data untouched)';
  } else {
    const decoded = await decodeImageBlob(blob);
    try {
      const imgData = bitmapToImageData(decoded.bitmap);
      const UPNG = (await import('upng-js')).default;
      const buf = UPNG.encode([imgData.data.buffer], decoded.width, decoded.height, 0);
      cleanedBlob = new Blob([buf], { type: 'image/png' });
      outputFormat = 'png';
      method = 'Clean PNG re-encode without metadata';
    } finally {
      decoded.bitmap.close();
    }
  }

  const afterSummary = await readMetadata(cleanedBlob);
  return {
    cleanedBlob,
    outputFormat,
    beforeSummary,
    afterSummary,
    method,
  };
}
