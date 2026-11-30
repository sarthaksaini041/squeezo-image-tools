// Pure image <-> tensor helpers shared by both segmentation models.
// Kept free of browser APIs so they can be verified outside a worker.

export type Normalization = {
  mean: readonly [number, number, number];
  deviation: readonly [number, number, number];
  /** Divide by the brightest channel value instead of 255 (U²-Net's training preprocessing). */
  divideByMax: boolean;
};

export const IMAGENET: Normalization = {
  mean: [0.485, 0.456, 0.406],
  deviation: [0.229, 0.224, 0.225],
  divideByMax: false,
};

/** RGBA pixels (row-major, size × size) -> planar float32 NCHW tensor data. */
export function toPlanarTensor(rgba: Uint8ClampedArray, size: number, normalization: Normalization) {
  const pixels = size * size;
  const input = new Float32Array(pixels * 3);
  let divisor = 255;
  if (normalization.divideByMax) {
    divisor = 1;
    for (let offset = 0; offset < rgba.length; offset += 4) {
      divisor = Math.max(divisor, rgba[offset], rgba[offset + 1], rgba[offset + 2]);
    }
  }
  const { mean, deviation } = normalization;
  for (let channel = 0; channel < 3; channel++) {
    const base = channel * pixels;
    for (let pixel = 0; pixel < pixels; pixel++) {
      input[base + pixel] = (rgba[pixel * 4 + channel] / divisor - mean[channel]) / deviation[channel];
    }
  }
  return input;
}

/** Logits -> probabilities in [0, 1]. */
export function sigmoidMatte(logits: ArrayLike<number>) {
  const matte = new Float32Array(logits.length);
  for (let index = 0; index < logits.length; index++) {
    const value = logits[index];
    matte[index] = value >= 0 ? 1 / (1 + Math.exp(-value)) : Math.exp(value) / (1 + Math.exp(value));
  }
  return matte;
}

/** Min-max stretch for models that already output probabilities (U²-Net). */
export function stretchMatte(scores: ArrayLike<number>) {
  let low = Infinity;
  let high = -Infinity;
  for (let index = 0; index < scores.length; index++) {
    low = Math.min(low, scores[index]);
    high = Math.max(high, scores[index]);
  }
  const range = high - low;
  const matte = new Float32Array(scores.length);
  if (!Number.isFinite(range) || range < 0.02) return null;
  for (let index = 0; index < scores.length; index++) {
    matte[index] = Math.max(0, Math.min(1, ((scores[index] - low) / range - 0.05) / 0.9));
  }
  return matte;
}

/** True when a matte separates a subject from the background rather than being empty, full or broken. */
export function hasSubject(matte: Float32Array) {
  let foreground = 0;
  for (let index = 0; index < matte.length; index++) {
    const value = matte[index];
    if (!Number.isFinite(value)) return false;
    if (value > 0.5) foreground++;
  }
  const share = foreground / matte.length;
  return share > 0.002 && share < 0.995;
}
