import { compressRgbaToExactKb } from '../image-engine/compress-to-kb';
import { encodeJpegRgba } from '../image-engine/codecs';
import { processSignatureCropToRgba } from '../image-engine/signature-process';
import { analyzeCanvas, type PhotoAnalysis } from '../photo-check/analyze';
import { blobToCanvas, encodeForTarget, renderCrop, replaceBackground } from '../photo-check/fix';
import { planCrop, type CropAdjust } from '../photo-check/geometry';
import { impossibleByteRange, kbRangeBytes, type PhotoTarget } from '../photo-check/target';
import type { CheckResult } from '../photo-check/checks';
import type { DocumentRequirement, ImageRequirement } from '../requirements/types';
import { compressPdfToTarget } from './document-adapter';
import { loadImageCanvas } from './load';

export interface SlotOutput {
  blob: Blob;
  bytes: number;
  width?: number;
  height?: number;
  pages?: number;
  /** True when the file is inside every limit the rules gave. */
  ok: boolean;
  /** Plain-language problems; empty when ok. */
  problems: string[];
}

const kbText = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/** Checks that matter for a ready-to-upload photo, as short plain sentences. */
function photoProblems(checks: CheckResult[], reached: boolean, target: PhotoTarget): string[] {
  const out: string[] = [];
  for (const c of checks) {
    if (c.status !== 'fail' && c.status !== 'warn') continue;
    if (c.id === 'file' || (target.genericFaceRules && (c.id === 'headSize' || c.id === 'eyeLine'))) continue;
    out.push(c.id === 'face' ? `${c.detail}` : c.id === 'background' ? 'The background is not plain. Tap "Make background plain" to fix it.' : c.detail);
  }
  if (!reached) {
    const min = target.minKb ? `${target.minKb}` : '';
    const max = target.maxKb ? `${target.maxKb}` : '';
    out.push(`The photo could not be saved inside the size limit (${min && max ? `${min} to ${max}` : max ? `up to ${max}` : `at least ${min}`} KB) without losing too much quality. Try a sharper original.`);
  }
  return out;
}

/** A photo that has been read and analysed once, so adjusting does not repeat the slow steps. */
export interface PhotoSession {
  canvas: HTMLCanvasElement;
  analysis: PhotoAnalysis;
  /** Whole-photo cut-outs already made, by background colour, so adjusting does not repeat them. */
  cutouts?: Map<string, HTMLCanvasElement>;
}

export async function preparePhoto(file: Blob, target: PhotoTarget, onStatus?: (m: string) => void): Promise<PhotoSession> {
  const { canvas } = await loadImageCanvas(file);
  const analysis = await analyzeCanvas(canvas, target, { bytes: file.size, format: 'jpeg' }, onStatus);
  return { canvas, analysis };
}

export interface PhotoRenderOptions {
  adjust?: CropAdjust;
  makeBackground?: boolean;
  onStatus?: (m: string) => void;
}

/** Centre-crops to the target shape when no face was found. */
function coverCrop(src: HTMLCanvasElement, target: PhotoTarget): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = target.widthPx;
  out.height = target.heightPx;
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = target.backgroundHex;
  ctx.fillRect(0, 0, out.width, out.height);
  const k = Math.max(out.width / src.width, out.height / src.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, (out.width - src.width * k) / 2, (out.height - src.height * k) / 2, src.width * k, src.height * k);
  return out;
}

export interface PhotoRender extends SlotOutput {
  canvas: HTMLCanvasElement;
  analysis: PhotoAnalysis;
  /** Checks run again on the finished photo. */
  checks: CheckResult[];
  filled: boolean;
}

export async function renderPhoto(session: PhotoSession, target: PhotoTarget, options: PhotoRenderOptions = {}): Promise<PhotoRender> {
  if (impossibleByteRange(target)) throw new Error('No whole-byte size fits these limits. Check the exact inequalities and the KB unit in your notice.');
  const { measure } = session.analysis;
  let source = session.canvas;
  if (options.makeBackground) {
    const key = target.backgroundHex;
    let cut = session.cutouts?.get(key);
    if (!cut) {
      cut = await replaceBackground(session.canvas, key, options.onStatus);
      (session.cutouts ??= new Map()).set(key, cut);
    }
    source = cut;
  }
  let filled = false;
  let canvas: HTMLCanvasElement;
  if (measure) {
    const plan = planCrop(measure, source.width, source.height, target.widthPx, target.heightPx, target.head, { adjust: options.adjust });
    filled = plan.filled;
    canvas = renderCrop(source, plan, measure.eyeMid, target);
  } else {
    canvas = coverCrop(source, target);
  }
  const encoded = await encodeForTarget(canvas, target);
  const finished = await blobToCanvas(encoded.blob);
  const after = await analyzeCanvas(finished, target, { bytes: encoded.bytes, format: 'jpeg' }, options.onStatus);
  const problems = photoProblems(after.checks, encoded.reachedTarget, target);
  if (filled) problems.push('The photo was too tight to fit the head size, so the edges were filled with the background colour. Use a photo with more space around your head.');
  return {
    blob: encoded.blob, bytes: encoded.bytes, width: canvas.width, height: canvas.height,
    ok: problems.length === 0, problems, canvas: finished, analysis: after, checks: after.checks, filled,
  };
}

// ---------------------------------------------------------------- signature and thumb

export interface InkBox { left: number; top: number; right: number; bottom: number; found: boolean }

/** Finds the dark ink on a light page, as fractions of the picture, with a small margin. */
export function detectInkBox(canvas: HTMLCanvasElement): InkBox {
  const k = Math.min(1, 512 / Math.max(canvas.width, canvas.height, 1));
  const sw = Math.max(1, Math.round(canvas.width * k));
  const sh = Math.max(1, Math.round(canvas.height * k));
  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(canvas, 0, 0, sw, sh);
  const px = ctx.getImageData(0, 0, sw, sh).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const threshold = Math.min(195, Math.max(105, sum / (sw * sh) - 38));
  let minX = sw, minY = sh, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < threshold) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) return { left: 0, top: 0, right: 1, bottom: 1, found: false };
  const pad = 0.04;
  return {
    left: Math.max(0, minX / sw - pad), top: Math.max(0, minY / sh - pad),
    right: Math.min(1, maxX / sw + pad), bottom: Math.min(1, maxY / sh + pad), found: true,
  };
}

import type { InkOptions } from './ink-defaults';
export type { InkOptions };
export { DEFAULT_SIGNATURE_INK, DEFAULT_THUMB_INK } from './ink-defaults';

/** Output size from the rules, or from the shape of the ink when the rules give none. */
export function inkOutputSize(rule: ImageRequirement | undefined, box: InkBox, srcW: number, srcH: number, fallbackLongEdge: number) {
  if (rule?.widthPx && rule?.heightPx) return { width: rule.widthPx, height: rule.heightPx, fromRules: true };
  const w = Math.max(1, (box.right - box.left) * srcW);
  const h = Math.max(1, (box.bottom - box.top) * srcH);
  const k = fallbackLongEdge / Math.max(w, h);
  return { width: Math.max(20, Math.round(w * k)), height: Math.max(20, Math.round(h * k)), fromRules: false };
}

export interface InkRender extends SlotOutput { canvas: HTMLCanvasElement; assumedSize: boolean }

export async function renderInk(
  source: HTMLCanvasElement, rule: ImageRequirement | undefined, kind: 'signature' | 'thumb', ink: InkOptions,
): Promise<InkRender> {
  const box = detectInkBox(source);
  const size = inkOutputSize(rule, box, source.width, source.height, kind === 'thumb' ? 300 : 500);
  const bitmap = await createImageBitmap(source);
  let rgba: Uint8ClampedArray;
  try {
    rgba = processSignatureCropToRgba(bitmap, source.width, source.height, box, size.width, size.height, ink.cleanup, ink.contrast);
  } finally {
    bitmap.close();
  }
  const range = kbRangeBytes(rule?.minKb, rule?.maxKb, rule?.kbUnit, rule);
  if (impossibleByteRange(range)) throw new Error('No whole-byte size fits these limits. Check the exact inequalities and the KB unit in your notice.');
  let blob: Blob;
  let reached = true;
  if (range.minBytes === undefined && range.maxBytes === undefined) {
    blob = (await encodeJpegRgba(rgba, size.width, size.height, { quality: 90, progressive: true, dpi: rule?.dpi ?? 200 })).blob;
  } else {
    const result = await compressRgbaToExactKb(rgba, size.width, size.height, {
      targetMaxBytes: Math.max(1024, range.maxBytes ?? 20 * 1024 * 1024),
      targetMinBytes: range.minBytes,
      outputFormat: 'jpeg',
      allowResize: false,
      allowAggressiveCompression: true,
      backgroundColor: '#ffffff',
      flattenTransparencyToJpeg: true,
      dpi: rule?.dpi ?? 200,
    });
    blob = result.blob;
    reached = result.targetReached && (range.minBytes === undefined || blob.size >= range.minBytes) && (range.maxBytes === undefined || blob.size <= range.maxBytes);
  }
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), size.width, size.height), 0, 0);

  const problems: string[] = [];
  const noun = kind === 'thumb' ? 'thumb impression' : 'signature';
  if (!box.found) problems.push(`We could not find a ${noun}. Use a dark pen or stamp pad on plain white paper and take the picture in daylight.`);
  let darkPixels = 0;
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] < 110) darkPixels++;
  if (box.found && darkPixels / (rgba.length / 4) < 0.004) problems.push(`The ${noun} looks very faint. Use a darker pen or stamp, or raise "Ink darkness".`);
  if (!reached) problems.push('It could not be saved inside the size limit without losing too much detail. Try a bigger original.');
  return {
    blob, bytes: blob.size, width: size.width, height: size.height, ok: problems.length === 0, problems,
    canvas, assumedSize: !size.fromRules,
  };
}

export async function prepareInkSource(file: Blob): Promise<HTMLCanvasElement> {
  return (await loadImageCanvas(file)).canvas;
}

// ---------------------------------------------------------------- documents

export async function processDocument(
  file: Blob, rule: DocumentRequirement | undefined, onProgress?: (p: number) => void,
): Promise<SlotOutput> {
  const range = kbRangeBytes(rule?.minKb, rule?.maxKb, rule?.kbUnit, rule);
  if (impossibleByteRange(range)) throw new Error('No whole-byte size fits these limits. Check the exact inequalities and the KB unit in your notice.');
  const target = range.maxBytes ?? 20 * 1024 * 1024;
  const result = await compressPdfToTarget(file, { targetBytes: target, minBytes: range.minBytes, onProgress });
  const problems: string[] = [];
  const reached = result.reachedTarget && (range.minBytes === undefined || result.bytes >= range.minBytes) && (range.maxBytes === undefined || result.bytes <= range.maxBytes);
  if (!reached) {
    problems.push(range.minBytes !== undefined && result.bytes < range.minBytes
      ? `This PDF has ${result.bytes} bytes. The minimum is ${range.minBytes} bytes. Use a higher-resolution scan.`
      : result.mode === 'lossless'
      ? `This PDF is ${kbText(result.bytes)}, which is more than the limit. Compress it with a PDF compressor or upload a smaller scan.`
      : 'It could not be made small enough. Use a smaller or simpler scan.');
  }
  return { blob: result.blob, bytes: result.bytes, pages: result.pageCount, ok: reached, problems };
}
