import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { MAX_DIMENSION, MAX_PIXELS } from '../image-engine/magic-bytes';

import { imageLuminance, refineMask } from './refine-mask';
import { MASK_SIZE, type WorkerResponse } from './protocol';

const mean = [0.485, 0.456, 0.406];
const deviation = [0.229, 0.224, 0.225];
const MAX_GUIDE_EDGE = 1024;
let session: InferenceSession | undefined;

env.logLevel = 'error';
env.wasm.numThreads = 1;
env.wasm.wasmPaths = new URL('/models/ort-1.23.2/', self.location.origin).href;

function post(message: WorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer });
}

async function removeBackground(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened. Choose a readable JPG, PNG, WebP, or AVIF.');
  });
  const { width, height } = bitmap;
  const pixels = MASK_SIZE ** 2;
  const input = new Float32Array(pixels * 3);
  const guideScale = Math.min(1, MAX_GUIDE_EDGE / Math.max(width, height));
  const maskWidth = Math.max(1, Math.round(width * guideScale));
  const maskHeight = Math.max(1, Math.round(height * guideScale));
  let guide: Float32Array;
  let detail: Float32Array;

  try {
    if (width * height > MAX_PIXELS || Math.max(width, height) > MAX_DIMENSION) {
      throw new Error('This image is too large to edit. Resize it to under 50 megapixels and try again.');
    }
    const canvas = new OffscreenCanvas(MASK_SIZE, MASK_SIZE);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This browser could not open the image editor.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
    context.drawImage(bitmap, 0, 0, MASK_SIZE, MASK_SIZE);
    const { data } = context.getImageData(0, 0, MASK_SIZE, MASK_SIZE);
    guide = imageLuminance(data);
    let brightest = 1;
    for (let offset = 0; offset < data.length; offset += 4) {
      brightest = Math.max(brightest, data[offset], data[offset + 1], data[offset + 2]);
    }
    for (let channel = 0; channel < 3; channel++) {
      for (let pixel = 0; pixel < pixels; pixel++) {
        input[channel * pixels + pixel] = (data[pixel * 4 + channel] / brightest - mean[channel]) / deviation[channel];
      }
    }
    canvas.width = maskWidth;
    canvas.height = maskHeight;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, maskWidth, maskHeight);
    context.drawImage(bitmap, 0, 0, maskWidth, maskHeight);
    detail = imageLuminance(context.getImageData(0, 0, maskWidth, maskHeight).data);
  } finally {
    bitmap.close();
  }

  if (!session) {
    post({ type: 'status', message: 'Loading the background remover…' });
    try {
      const response = await fetch('/models/u2netp.onnx');
      if (!response.ok) throw new Error('Model unavailable');
      session = await InferenceSession.create(await response.arrayBuffer(), {
        executionProviders: ['wasm'],
        logSeverityLevel: 3,
      });
    } catch {
      post({
        type: 'error',
        message: 'The background remover could not load. Check your connection and try again.',
        restartWorker: true,
      });
      return;
    }
  }

  post({ type: 'status', message: 'Finding the subject…' });
  const tensor = new Tensor('float32', input, [1, 3, MASK_SIZE, MASK_SIZE]);
  const outputName = session.outputNames[0];
  try {
    const result = await session.run({ [session.inputNames[0]]: tensor }, [outputName]);
    const prediction = result[outputName];
    try {
      const scores = prediction.data as Float32Array;
      let low = Infinity;
      let high = -Infinity;
      for (const score of scores) {
        low = Math.min(low, score);
        high = Math.max(high, score);
      }
      if (!Number.isFinite(high - low) || high - low < 0.02 || scores.length !== pixels) {
        throw new Error('No clear subject was found. Try a photo where the subject stands out from the background.');
      }
      const matte = scores.map((score) => (
        Math.max(0, Math.min(1, ((score - low) / (high - low) - 0.05) / 0.90))
      ));
      post({ type: 'status', message: 'Refining the edges…' });
      const bytes = refineMask(matte, guide, MASK_SIZE, detail, maskWidth, maskHeight);
      post({ type: 'result', mask: { bytes, width: maskWidth, height: maskHeight }, width, height }, [bytes.buffer]);
    } finally {
      prediction.dispose();
    }
  } finally {
    tensor.dispose();
  }
}

self.addEventListener('message', (event: MessageEvent<File>) => {
  void removeBackground(event.data).catch((error: unknown) => {
    post({ type: 'error', message: error instanceof Error ? error.message : 'Background removal failed.' });
  });
});
