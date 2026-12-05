import { countSignificantFaces, evaluateChecks, summarizeChecks, type CheckResult, type CheckSummary } from './checks';
import { detectFaces, type DetectedFace, type StatusCallback } from './face-detector';
import { measureFace, type Box, type FaceMeasure } from './geometry';
import { backgroundStats, exposureStats, grayFromRgba, laplacianVariance } from './stats';
import type { PhotoTarget } from './target';

export interface PhotoAnalysis {
  frameW: number;
  frameH: number;
  faces: DetectedFace[];
  /** The largest face, used for measuring and fixing. */
  primary: DetectedFace | null;
  measure: FaceMeasure | null;
  checks: CheckResult[];
  summary: CheckSummary;
}

const STATS_EDGE = 800;
const SHARPNESS_SIZE = 160;

const area = (f: DetectedFace) => f.box.width * f.box.height;

function sharpnessOf(source: HTMLCanvasElement, face: Box): number {
  const pad = 0.1;
  const x = Math.max(0, face.x - face.width * pad);
  const y = Math.max(0, face.y - face.height * pad);
  const w = Math.min(source.width - x, face.width * (1 + 2 * pad));
  const h = Math.min(source.height - y, face.height * (1 + 2 * pad));
  const patch = document.createElement('canvas');
  patch.width = patch.height = SHARPNESS_SIZE;
  const ctx = patch.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x, y, w, h, 0, 0, SHARPNESS_SIZE, SHARPNESS_SIZE);
  return laplacianVariance(grayFromRgba(ctx.getImageData(0, 0, SHARPNESS_SIZE, SHARPNESS_SIZE).data), SHARPNESS_SIZE, SHARPNESS_SIZE);
}

/** Runs face detection and every check against a target. */
export async function analyzeCanvas(
  canvas: HTMLCanvasElement,
  target: PhotoTarget,
  file?: { bytes: number; format: string },
  onStatus?: StatusCallback,
  knownFaces?: DetectedFace[],
): Promise<PhotoAnalysis> {
  const faces = (knownFaces ?? await detectFaces(canvas, onStatus)).slice().sort((a, b) => area(b) - area(a));
  onStatus?.('Checking the photo…');
  const primary = faces[0] ?? null;
  const measure = primary ? measureFace(primary.points) : null;
  const count = countSignificantFaces(faces.map(area));

  const k = Math.min(1, STATS_EDGE / Math.max(canvas.width, canvas.height));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(canvas.width * k));
  small.height = Math.max(1, Math.round(canvas.height * k));
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const pixels = ctx.getImageData(0, 0, small.width, small.height).data;
  const scaled = (b: Box): Box => ({ x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k });

  const checks = evaluateChecks({
    frameW: canvas.width,
    frameH: canvas.height,
    faces: count,
    measure,
    target,
    background: backgroundStats(pixels, small.width, small.height, measure ? scaled(measure.box) : null),
    sharpness: measure ? sharpnessOf(canvas, measure.box) : null,
    exposure: measure ? exposureStats(pixels, small.width, small.height, scaled(measure.box)) : null,
    file,
  });
  return { frameW: canvas.width, frameH: canvas.height, faces, primary, measure, checks, summary: summarizeChecks(checks) };
}
