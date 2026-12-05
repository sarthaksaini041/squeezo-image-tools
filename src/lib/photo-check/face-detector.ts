import type { Box, Pt } from './geometry';

/**
 * Browser-only face detection. The model code (TensorFlow.js, about 1.3 MB) and the two model
 * files (about 550 KB, served from /models/face-api/) are loaded on first use, never with the page.
 */

type FaceApi = typeof import('@vladmandic/face-api');

const MODEL_URL = '/models/face-api';
let apiPromise: Promise<FaceApi> | null = null;

export interface DetectedFace {
  score: number;
  box: Box;
  /** 68 landmark points in the coordinates of the canvas that was passed in. */
  points: Pt[];
}

export type StatusCallback = (message: string) => void;

export function loadFaceApi(onStatus?: StatusCallback): Promise<FaceApi> {
  if (!apiPromise) {
    apiPromise = (async () => {
      onStatus?.('Loading the face checker (one time, about 2 MB)…');
      const faceapi = await import('@vladmandic/face-api/dist/face-api.esm.js');
      const tf = faceapi.tf as unknown as { setBackend(name: string): Promise<boolean>; ready(): Promise<void> };
      try {
        await tf.setBackend('webgl');
        await tf.ready();
      } catch {
        await tf.setBackend('cpu');
        await tf.ready();
      }
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      ]);
      return faceapi;
    })();
    apiPromise.catch(() => { apiPromise = null; });
  }
  return apiPromise;
}

/** Longest side given to the detector. Larger photos are shrunk first; results are scaled back. */
const DETECT_EDGE = 1024;

/** Finds faces and their 68 landmarks. Coordinates are returned in the input canvas's pixels. */
export async function detectFaces(source: HTMLCanvasElement, onStatus?: StatusCallback): Promise<DetectedFace[]> {
  const faceapi = await loadFaceApi(onStatus);
  onStatus?.('Looking for your face…');
  const scale = Math.min(1, DETECT_EDGE / Math.max(source.width, source.height));
  let input = source;
  if (scale < 1) {
    input = document.createElement('canvas');
    input.width = Math.max(1, Math.round(source.width * scale));
    input.height = Math.max(1, Math.round(source.height * scale));
    const ctx = input.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, input.width, input.height);
  }
  // Let the browser paint the status message before the model blocks the main thread.
  await new Promise((resolve) => setTimeout(resolve, 16));
  const run = (image: HTMLCanvasElement, inputSize: number, scoreThreshold: number) =>
    faceapi.detectAllFaces(image, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold })).withFaceLandmarks();
  let results = await run(input, 512, 0.5);
  let offset = { x: 0, y: 0 };
  if (!results.length) results = await run(input, 608, 0.3);
  if (!results.length) {
    // The detector is tuned for faces that are small in the picture. When one fills most of the
    // frame (as in a finished passport photo), show it the same picture with grey margins around it.
    const padded = document.createElement('canvas');
    offset = { x: Math.round(input.width / 2), y: Math.round(input.height / 2) };
    padded.width = input.width * 2;
    padded.height = input.height * 2;
    const pctx = padded.getContext('2d')!;
    pctx.fillStyle = '#808080';
    pctx.fillRect(0, 0, padded.width, padded.height);
    pctx.drawImage(input, offset.x, offset.y);
    results = await run(padded, 512, 0.4);
  }
  const k = 1 / scale;
  return results.map((r) => ({
    score: r.detection.score,
    box: { x: (r.detection.box.x - offset.x) * k, y: (r.detection.box.y - offset.y) * k, width: r.detection.box.width * k, height: r.detection.box.height * k },
    points: r.landmarks.positions.map((p) => ({ x: (p.x - offset.x) * k, y: (p.y - offset.y) * k })),
  }));
}
