import type { DetectedFormat, OutputFormat } from './types';

export interface PhotoFacts {
  name: string;
  format: DetectedFormat;
  bytes: number;
  width: number;
  height: number;
  storedPixels?: boolean;
  storedDpi?: { x: number; y: number };
}

export interface PhotoRequirements {
  maxBytes: number;
  minBytes?: number;
  format?: OutputFormat;
  width?: number;
  height?: number;
  dpi?: number;
}

export const photoTypeNames: Partial<Record<DetectedFormat, string>> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF' };
export const photoByteText = (n: number) => n.toLocaleString('en-US');
export const photoDpiText = ({ x, y }: { x: number; y: number }) => x === y ? `${x} DPI` : `${x} × ${y} DPI`;

export function parsePhotoRequirements(
  maxBytes: number | undefined, formKb: boolean, outputFormat: 'auto' | OutputFormat, min: string, width: string, height: string, expectedDpi = '',
): PhotoRequirements | null {
  if (maxBytes === undefined || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) return null;
  const minRaw = min.trim() === '' ? undefined : Number(min) * (formKb ? 1000 : 1024);
  const minBytes = minRaw === undefined ? undefined : Math.ceil(minRaw - minRaw * Number.EPSILON);
  const pixel = (v: string) => v.trim() === '' ? undefined : Number(v);
  const w = pixel(width), h = pixel(height);
  if (minBytes !== undefined && (!Number.isSafeInteger(minBytes) || minBytes <= 0 || minBytes > maxBytes)) return null;
  if ([w, h].some((n) => n !== undefined && (!Number.isSafeInteger(n) || n < 1 || n > 16384))) return null;
  const dpi = pixel(expectedDpi);
  if (dpi !== undefined && (!Number.isSafeInteger(dpi) || dpi < 1 || dpi > 65535)) return null;
  return { maxBytes, minBytes, format: outputFormat === 'auto' ? undefined : outputFormat, width: w, height: h, ...(dpi === undefined ? {} : { dpi }) };
}

export function checkPhotoRequirements(file: PhotoFacts, rules: PhotoRequirements) {
  const issues: string[] = [];
  if (rules.format && rules.format !== file.format) {
    issues.push(`The form needs ${photoTypeNames[rules.format]}, but this file is ${photoTypeNames[file.format] ?? file.format.toUpperCase()}.`);
  } else if (rules.format) {
    const ext = file.name.includes('.') ? file.name.split('.').at(-1)?.toLowerCase() : undefined;
    if (rules.format === 'jpeg' ? ext !== 'jpg' && ext !== 'jpeg' : ext !== rules.format) {
      issues.push(`The filename extension does not match the ${photoTypeNames[rules.format]} image format.`);
    }
  }
  if (rules.minBytes !== undefined && file.bytes < rules.minBytes) issues.push(`Below the minimum of ${photoByteText(rules.minBytes)} bytes.`);
  if (file.bytes > rules.maxBytes) issues.push(`Above the maximum of ${photoByteText(rules.maxBytes)} bytes.`);
  if (file.format === 'jpeg' && file.storedPixels === false && (rules.width !== undefined || rules.height !== undefined)) {
    issues.push('The stored JPG dimensions could not be verified. Check the dimensions in your image editor.');
  } else {
    if (rules.width !== undefined && file.width !== rules.width) issues.push(`Width must be ${rules.width} px.`);
    if (rules.height !== undefined && file.height !== rules.height) issues.push(`Height must be ${rules.height} px.`);
  }
  if (rules.dpi !== undefined) {
    if (file.format !== 'jpeg' && file.format !== 'png') {
      issues.push('Stored DPI can only be checked for JPG and PNG.');
    } else if (!file.storedDpi) {
      issues.push('No stored DPI could be verified in this file.');
    } else if (file.storedDpi.x !== rules.dpi || file.storedDpi.y !== rules.dpi) {
      issues.push(`Expected ${rules.dpi} DPI, found ${photoDpiText(file.storedDpi)}.`);
    }
  }
  return issues;
}
