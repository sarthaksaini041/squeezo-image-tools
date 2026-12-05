import type { Box } from './geometry';

/** Pixel statistics used by the checks. Pure functions over RGBA data so they run in Node tests. */

export const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

export interface BackgroundStats {
  mean: { r: number; g: number; b: number };
  /** Spread of brightness after ignoring the 4% most extreme pixels. */
  lumaStd: number;
  /** Brightness difference between the left and right sides, 0-255. */
  sideDiff: number;
  samples: number;
}

/**
 * Samples the picture edges (left and right strips, plus the top strip), skipping the area the
 * head, hair and shoulders can occupy, so what is measured is the wall or backdrop.
 */
export function backgroundStats(rgba: Uint8ClampedArray, width: number, height: number, face: Box | null): BackgroundStats | null {
  const sideW = Math.max(2, Math.round(width * 0.12));
  const topH = Math.max(2, Math.round(height * 0.08));
  const bottomLimit = Math.round(height * 0.75);
  const skipLeft = face ? face.x - face.width * 0.45 : Infinity;
  const skipRight = face ? face.x + face.width * 1.45 : -Infinity;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 60000)));
  const lumas: number[] = [];
  let sr = 0, sg = 0, sb = 0, leftSum = 0, leftN = 0, rightSum = 0, rightN = 0;
  for (let y = 0; y < bottomLimit; y += step) {
    const inTop = y < topH;
    for (let x = 0; x < width; x += step) {
      const inLeft = x < sideW;
      const inRight = x >= width - sideW;
      if (!inTop && !inLeft && !inRight) continue;
      if (x > skipLeft && x < skipRight) continue;
      const i = (y * width + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const l = luma(r, g, b);
      lumas.push(l);
      sr += r; sg += g; sb += b;
      if (x < width / 2) { leftSum += l; leftN++; } else { rightSum += l; rightN++; }
    }
  }
  if (lumas.length < 150) return null;
  lumas.sort((a, b) => a - b);
  const trim = Math.floor(lumas.length * 0.04);
  const core = lumas.slice(trim, lumas.length - trim);
  const m = core.reduce((s, v) => s + v, 0) / core.length;
  const variance = core.reduce((s, v) => s + (v - m) ** 2, 0) / core.length;
  const n = lumas.length;
  return {
    mean: { r: sr / n, g: sg / n, b: sb / n },
    lumaStd: Math.sqrt(variance),
    sideDiff: leftN && rightN ? Math.abs(leftSum / leftN - rightSum / rightN) : 0,
    samples: n,
  };
}

export interface ExposureStats {
  /** Average brightness of the face, 0-255. */
  meanLuma: number;
  /** Share of face pixels that are almost pure white (0-1). */
  clipHigh: number;
  /** Share of face pixels that are almost pure black (0-1). */
  clipLow: number;
  /** Brightness gap between the two halves of the face, 0-255. */
  sideDiff: number;
}

/** Brightness statistics for the inner part of the face (cheeks, nose, forehead). */
export function exposureStats(rgba: Uint8ClampedArray, width: number, height: number, face: Box): ExposureStats {
  const x0 = Math.max(0, Math.round(face.x + face.width * 0.15));
  const x1 = Math.min(width, Math.round(face.x + face.width * 0.85));
  const y0 = Math.max(0, Math.round(face.y + face.height * 0.1));
  const y1 = Math.min(height, Math.round(face.y + face.height * 0.9));
  const mid = (x0 + x1) / 2;
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 20000)));
  let sum = 0, n = 0, hi = 0, lo = 0, ls = 0, ln = 0, rs = 0, rn = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      const l = luma(rgba[i], rgba[i + 1], rgba[i + 2]);
      sum += l; n++;
      if (l >= 250) hi++;
      if (l <= 12) lo++;
      if (x < mid) { ls += l; ln++; } else { rs += l; rn++; }
    }
  }
  if (!n) return { meanLuma: 0, clipHigh: 0, clipLow: 0, sideDiff: 0 };
  return { meanLuma: sum / n, clipHigh: hi / n, clipLow: lo / n, sideDiff: ln && rn ? Math.abs(ls / ln - rs / rn) : 0 };
}

export function grayFromRgba(rgba: Uint8ClampedArray): Float32Array {
  const gray = new Float32Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i++) gray[i] = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  return gray;
}

/** Variance of the 4-neighbour Laplacian: high for crisp detail, low for blur. */
export function laplacianVariance(gray: ArrayLike<number>, width: number, height: number): number {
  if (width < 3 || height < 3) return 0;
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      sum += v; sumSq += v * v; n++;
    }
  }
  const m = sum / n;
  return sumSq / n - m * m;
}
