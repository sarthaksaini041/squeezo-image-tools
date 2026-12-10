import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { MAX_DIMENSION, MAX_PIXELS } from '../image-engine/magic-bytes';

import { getHighQualitySession, HQ_SIZE, resetHighQuality } from './high-quality';
import { imageLuminance, refineMask } from './refine-mask';
import { MASK_SIZE, type Quality, type WorkerRequest, type WorkerResponse } from './protocol';
import { hasSubject, IMAGENET, sigmoidMatte, stretchMatte, toPlanarTensor } from './tensor';

const MAX_GUIDE_EDGE = 1024;
const NO_SUBJECT = 'No clear subject was found. Try a photo where the subject stands out from the background.';
let session: InferenceSession | undefined;
let highQualityFailed = false;

env.logLevel = 'error';
env.wasm.numThreads = 1;
env.wasm.wasmPaths = new URL('/models/ort-1.23.2/', self.location.origin).href;

function post(message: WorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

/** Draws the image onto a white square and returns its RGBA pixels. */
function squarePixels(bitmap: ImageBitmap, size: number) {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser could not open the image editor.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size, size);
  context.drawImage(bitmap, 0, 0, size, size);
  return context.getImageData(0, 0, size, size).data;
}

async function standardMatte(rgba: Uint8ClampedArray) {
  if (!session) {
    post({ type: 'status', message: 'Loading the background remover…' });
    const response = await fetch('/models/u2netp.onnx');
    if (!response.ok) throw new Error('Model unavailable');
    session = await InferenceSession.create(await response.arrayBuffer(), {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    });
  }
  post({ type: 'status', message: 'Finding the subject…' });
  const tensor = new Tensor('float32', toPlanarTensor(rgba, MASK_SIZE, { ...IMAGENET, divideByMax: true }), [1, 3, MASK_SIZE, MASK_SIZE]);
  try {
    const outputName = session.outputNames[0];
    const result = await session.run({ [session.inputNames[0]]: tensor }, [outputName]);
    const prediction = result[outputName];
    try {
      const scores = prediction.data as Float32Array;
      return scores.length === MASK_SIZE ** 2 ? stretchMatte(scores) : null;
    } finally {
      prediction.dispose();
    }
  } finally {
    tensor.dispose();
  }
}

async function highQualityMatte(rgba: Uint8ClampedArray) {
  post({ type: 'status', message: 'Loading the high-detail model…' });
  const { ort, session: hq } = await getHighQualitySession((percent) => {
    post({ type: 'status', message: `Downloading the high-detail model (one time)… ${percent}%` });
  });
  post({ type: 'status', message: 'Finding the subject in high detail…' });
  const tensor = new ort.Tensor('float32', toPlanarTensor(rgba, HQ_SIZE, IMAGENET), [1, 3, HQ_SIZE, HQ_SIZE]);
  try {
    const outputName = hq.outputNames[0];
    const result = await hq.run({ [hq.inputNames[0]]: tensor }, [outputName]);
    const prediction = result[outputName];
    try {
      const logits = await prediction.getData() as Float32Array;
      if (logits.length !== HQ_SIZE ** 2) return null;
      const matte = sigmoidMatte(logits);
      return hasSubject(matte) ? matte : null;
    } finally {
      prediction.dispose();
    }
  } finally {
    tensor.dispose();
  }
}

async function removeBackground({ file, quality }: WorkerRequest) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened. Choose a readable JPG, PNG, WebP, or AVIF.');
  });
  const { width, height } = bitmap;
  const guideScale = Math.min(1, MAX_GUIDE_EDGE / Math.max(width, height));
  const maskWidth = Math.max(1, Math.round(width * guideScale));
  const maskHeight = Math.max(1, Math.round(height * guideScale));
  let standardInput: Uint8ClampedArray;
  let highInput: Uint8ClampedArray | undefined;
  let detailPixels: Uint8ClampedArray;

  try {
    if (width * height > MAX_PIXELS || Math.max(width, height) > MAX_DIMENSION) {
      throw new Error('This image is too large to edit. Resize it to under 50 megapixels and try again.');
    }
    standardInput = squarePixels(bitmap, MASK_SIZE);
    if (quality === 'high' && !highQualityFailed) highInput = squarePixels(bitmap, HQ_SIZE);
    const canvas = new OffscreenCanvas(maskWidth, maskHeight);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This browser could not open the image editor.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, maskWidth, maskHeight);
    context.drawImage(bitmap, 0, 0, maskWidth, maskHeight);
    detailPixels = context.getImageData(0, 0, maskWidth, maskHeight).data;
  } finally {
    bitmap.close();
  }

  let matte: Float32Array | null = null;
  let size = MASK_SIZE;
  let guideSource = standardInput;
  let used: Quality = 'standard';

  if (highInput) {
    try {
      matte = await highQualityMatte(highInput);
      if (matte) {
        size = HQ_SIZE;
        guideSource = highInput;
        used = 'high';
      }
    } catch {
      // Unsupported GPU, blocked download or a driver error: fall back to the standard model.
      highQualityFailed = true;
      resetHighQuality();
    }
    if (!matte) post({ type: 'status', message: 'High detail is not available here. Using the standard model…' });
  }

  if (!matte) {
    try {
      matte = await standardMatte(standardInput);
    } catch {
      post({
        type: 'error',
        message: 'The background remover could not load. Check your connection and try again.',
        restartWorker: true,
      });
      return;
    }
  }
  if (!matte) throw new Error(NO_SUBJECT);

  post({ type: 'status', message: 'Refining the edges…' });
  const bytes = refineMask(
    matte, imageLuminance(guideSource), size, imageLuminance(detailPixels), maskWidth, maskHeight,
    used === 'standard' ? { guide: guideSource, detail: detailPixels } : undefined,
  );
  post({ type: 'result', mask: { bytes, width: maskWidth, height: maskHeight }, width, height, quality: used }, [bytes.buffer]);
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  void removeBackground(event.data).catch((error: unknown) => {
    post({ type: 'error', message: error instanceof Error ? error.message : 'Background removal failed.' });
  });
});
