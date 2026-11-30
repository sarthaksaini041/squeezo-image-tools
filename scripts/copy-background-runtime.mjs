import { copyFile, mkdir } from 'node:fs/promises';

const destination = new URL('../public/models/ort-1.23.2/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const file of [
  'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm',
  // WebGPU runtime, loaded only for the high-detail background model.
  'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm',
]) {
  await copyFile(
    new URL(`../node_modules/onnxruntime-web/dist/${file}`, import.meta.url),
    new URL(file, destination),
  );
}
