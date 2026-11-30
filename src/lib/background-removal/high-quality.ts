// High-detail segmentation with BiRefNet-lite (MIT licence, https://github.com/ZhengPeng7/BiRefNet).
// Runs only on WebGPU devices with shader-f16. The weights are fetched once from a pinned
// Hugging Face revision, checked against a fixed SHA-256 and kept in Cache Storage.
// Images never leave the device: only the model file is downloaded.

import type { InferenceSession } from 'onnxruntime-web';

export const HQ_SIZE = 1024;
export const HQ_MODEL = {
  url: 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx',
  sha256: 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402',
  bytes: 114_538_221,
};
const CACHE_NAME = 'squeezo-models-v1';

type Ort = typeof import('onnxruntime-web/webgpu');
let ort: Ort | undefined;
let session: InferenceSession | undefined;

export async function supportsHighQuality() {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
    const adapter = await gpu?.requestAdapter();
    return Boolean(adapter?.features.has('shader-f16'));
  } catch {
    return false;
  }
}

async function sha256(buffer: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function openCache() {
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return undefined; // Private windows and some browsers block Cache Storage.
  }
}

async function download(onProgress: (percent: number) => void) {
  const response = await fetch(HQ_MODEL.url, { credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`Model download failed (${response.status})`);
  const reader = response.body.getReader();
  const buffer = new Uint8Array(HQ_MODEL.bytes);
  let received = 0;
  let lastPercent = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (received + value.length > buffer.length) throw new Error('Model download was larger than expected');
    buffer.set(value, received);
    received += value.length;
    const percent = Math.floor((received / HQ_MODEL.bytes) * 100);
    if (percent !== lastPercent) onProgress((lastPercent = percent));
  }
  if (received !== HQ_MODEL.bytes) throw new Error('Model download was incomplete');
  return buffer.buffer;
}

async function loadModelBytes(onProgress: (percent: number) => void) {
  const cache = await openCache();
  const cached = await cache?.match(HQ_MODEL.url);
  if (cached) {
    const buffer = await cached.arrayBuffer();
    if (await sha256(buffer) === HQ_MODEL.sha256) return buffer;
    await cache?.delete(HQ_MODEL.url);
  }
  const buffer = await download(onProgress);
  if (await sha256(buffer) !== HQ_MODEL.sha256) throw new Error('Model checksum did not match');
  await cache?.put(HQ_MODEL.url, new Response(buffer, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buffer;
}

export async function getHighQualitySession(onProgress: (percent: number) => void) {
  if (session) return { ort: ort!, session };
  ort ??= await import('onnxruntime-web/webgpu');
  ort.env.logLevel = 'error';
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL('/models/ort-1.23.2/', self.location.origin).href;
  const bytes = await loadModelBytes(onProgress);
  session = await ort.InferenceSession.create(new Uint8Array(bytes), {
    executionProviders: ['webgpu'],
    logSeverityLevel: 3,
  });
  return { ort, session };
}

export function resetHighQuality() {
  void session?.release().catch(() => {});
  session = undefined;
}
