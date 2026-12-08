import { compressRgbaToExactKb, encodeJpegRgba } from '../image-engine';
import { makeMaskImage, paintCutout } from '../background-removal/cutout';
import type { MaskResult, WorkerRequest, WorkerResponse } from '../background-removal/protocol';
import type { CropPlan, FaceMeasure } from './geometry';
import type { PhotoTarget } from './target';

function canvasOf(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

/**
 * Draws the planned crop at exactly the target size: rotated so the eyes are level, scaled so the
 * head has the planned size, with the eyes on the planned point. Big photos are halved step by step
 * first so the final shrink keeps fine detail.
 */
export function renderCrop(src: HTMLCanvasElement, plan: CropPlan, eyeMid: FaceMeasure['eyeMid'], target: PhotoTarget): HTMLCanvasElement {
  let work = src;
  let scale = plan.scale;
  let ex = eyeMid.x;
  let ey = eyeMid.y;
  while (scale < 0.5 && work.width > 64 && work.height > 64) {
    const half = canvasOf(Math.round(work.width / 2), Math.round(work.height / 2));
    const hctx = half.getContext('2d')!;
    hctx.imageSmoothingQuality = 'high';
    hctx.drawImage(work, 0, 0, half.width, half.height);
    ex *= half.width / work.width;
    ey *= half.height / work.height;
    scale *= work.width / half.width;
    work = half;
  }
  const out = canvasOf(target.widthPx, target.heightPx);
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = target.backgroundHex;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.translate(plan.eyeTarget.x, plan.eyeTarget.y);
  ctx.rotate(plan.rotation);
  ctx.scale(scale, scale);
  ctx.drawImage(work, -ex, -ey);
  ctx.restore();
  return out;
}

function runMaskWorker(file: File, onStatus?: (m: string) => void): Promise<MaskResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../background-removal/segment.worker.ts', import.meta.url), { type: 'module' });
    const done = () => { window.clearTimeout(timer); worker.terminate(); };
    const fail = (message: string) => { done(); reject(new Error(message)); };
    let timer = window.setTimeout(() => fail('Changing the background took too long. Try again.'), 120_000);
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'status') {
        onStatus?.(message.message);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => fail('Changing the background took too long. Try again.'), 120_000);
      } else if (message.type === 'result') {
        done();
        resolve(message);
      } else {
        fail(message.message);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail('This browser could not start the background changer.');
    };
    worker.postMessage({ file, quality: 'standard' } satisfies WorkerRequest);
  });
}

/** Longest side sent to the cut-out model; the mask is scaled back up to the full photo. */
const CUTOUT_EDGE = 1280;

/**
 * Cuts the person out with the on-device model and paints a plain colour behind them. Run this on
 * the whole photo, before cropping, so the model sees the full person (hair, shoulders) and not a
 * tight face crop.
 */
export async function replaceBackground(
  canvas: HTMLCanvasElement, hex: string, onStatus?: (m: string) => void,
): Promise<HTMLCanvasElement> {
  const k = Math.min(1, CUTOUT_EDGE / Math.max(canvas.width, canvas.height));
  const small = canvasOf(Math.max(1, Math.round(canvas.width * k)), Math.max(1, Math.round(canvas.height * k)));
  const sctx = small.getContext('2d')!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(canvas, 0, 0, small.width, small.height);
  const blob = await new Promise<Blob | null>((resolve) => small.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('The photo could not be prepared for the background changer.');
  const { mask } = await runMaskWorker(new File([blob], 'photo.jpg', { type: 'image/jpeg' }), onStatus);
  const out = canvasOf(canvas.width, canvas.height);
  paintCutout(out, canvasOf(1, 1), canvas, makeMaskImage(mask), [], hex);
  return out;
}

export interface EncodedPhoto { blob: Blob; bytes: number; reachedTarget: boolean }

/** Saves the canvas as a JPG, at the highest quality that fits the target's KB range. */
export async function encodeForTarget(canvas: HTMLCanvasElement, target: PhotoTarget): Promise<EncodedPhoto> {
  const { width, height } = canvas;
  const rgba = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
  if (target.maxBytes === undefined && target.minBytes === undefined) {
    const { blob } = await encodeJpegRgba(rgba, width, height, { quality: 92, progressive: true, trellisMultipass: true, dpi: target.dpi });
    return { blob, bytes: blob.size, reachedTarget: true };
  }
  const result = await compressRgbaToExactKb(rgba, width, height, {
    targetMaxBytes: Math.max(1024, target.maxBytes ?? 20 * 1024 * 1024),
    targetMinBytes: target.minBytes,
    outputFormat: 'jpeg',
    allowResize: false,
    allowAggressiveCompression: true,
    backgroundColor: target.backgroundHex,
    flattenTransparencyToJpeg: true,
    dpi: target.dpi,
  });
  return { blob: result.blob, bytes: result.actualBytes, reachedTarget: result.targetReached
    && (target.minBytes === undefined || result.actualBytes >= target.minBytes)
    && (target.maxBytes === undefined || result.actualBytes <= target.maxBytes) };
}

export async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const canvas = canvasOf(bitmap.width, bitmap.height);
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}
