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

// Face models for the Photo Checker (TinyFaceDetector + 68-point landmarks, MIT).
const faceDestination = new URL('../public/models/face-api/', import.meta.url);
await mkdir(faceDestination, { recursive: true });
for (const file of [
  'tiny_face_detector_model-weights_manifest.json', 'tiny_face_detector_model.bin',
  'face_landmark_68_model-weights_manifest.json', 'face_landmark_68_model.bin',
]) {
  await copyFile(
    new URL(`../node_modules/@vladmandic/face-api/model/${file}`, import.meta.url),
    new URL(file, faceDestination),
  );
}
await copyFile(
  new URL('../node_modules/@vladmandic/face-api/LICENSE', import.meta.url),
  new URL('LICENSE-face-api.txt', faceDestination),
);
