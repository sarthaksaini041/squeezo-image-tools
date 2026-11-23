/**
 * High-precision separable 2-pass Lanczos-3 resampler running in linear-light
 * with premultiplied alpha to eliminate dark edge halos and gamma darkening.
 */

export interface LanczosOptions {
  /** Optional source crop rectangle in source pixel coordinates. */
  srcX?: number;
  srcY?: number;
  srcWidth?: number;
  srcHeight?: number;
  /** Optional background color (e.g. '#ffffff') to composite non-opaque output against. */
  backgroundColor?: string;
  /** Optional Lanczos radius (default 3 = Lanczos-3). */
  lobes?: number;
  /** Resample in physical linear light (default true). Set false for crisp thin dark ink on light paper. */
  linearLight?: boolean;
}

const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const s = i / 255;
  SRGB_TO_LINEAR[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

const LUT_SIZE = 4096;
const LINEAR_TO_SRGB = new Uint8Array(LUT_SIZE + 1);
for (let i = 0; i <= LUT_SIZE; i++) {
  const lin = i / LUT_SIZE;
  const s = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

function linearToSrgbByte(lin: number): number {
  if (lin <= 0) return 0;
  if (lin >= 1) return 255;
  return LINEAR_TO_SRGB[Math.round(lin * LUT_SIZE)];
}

export function parseHexRgbLinear(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  let full = clean;
  if (clean.length === 3) {
    full = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [1, 1, 1];
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [SRGB_TO_LINEAR[r], SRGB_TO_LINEAR[g], SRGB_TO_LINEAR[b]];
}

function lanczosWeight(x: number, lobes: number): number {
  if (x === 0) return 1;
  const ax = Math.abs(x);
  if (ax >= lobes) return 0;
  const pix = Math.PI * ax;
  return (Math.sin(pix) / pix) * (Math.sin(pix / lobes) / (pix / lobes));
}

interface TapFilter {
  starts: Int32Array;
  counts: Int32Array;
  weights: Float32Array;
  stride: number;
}

function buildAxisFilter(
  srcStart: number,
  srcSpan: number,
  srcMax: number,
  dstSize: number,
  lobes: number
): TapFilter {
  const ratio = srcSpan / dstSize;
  // Widen kernel footprint when downscaling to suppress high-frequency aliasing/moire
  const filterScale = ratio > 1 ? ratio : 1;
  const radius = lobes * filterScale;
  const maxTaps = Math.ceil(radius * 2) + 3;

  const starts = new Int32Array(dstSize);
  const counts = new Int32Array(dstSize);
  const weights = new Float32Array(dstSize * maxTaps);

  for (let dstIdx = 0; dstIdx < dstSize; dstIdx++) {
    const center = srcStart + ((dstIdx + 0.5) * srcSpan) / dstSize - 0.5;
    const minIdx = Math.max(0, Math.ceil(center - radius));
    const maxIdx = Math.min(srcMax - 1, Math.floor(center + radius));

    let tapCount = 0;
    let sum = 0;
    const baseOffset = dstIdx * maxTaps;

    for (let srcIdx = minIdx; srcIdx <= maxIdx; srcIdx++) {
      const w = lanczosWeight((srcIdx - center) / filterScale, lobes);
      if (w !== 0) {
        weights[baseOffset + tapCount] = w;
        sum += w;
        tapCount++;
      }
    }

    if (tapCount === 0 || Math.abs(sum) < 1e-8) {
      const clampIdx = Math.max(0, Math.min(srcMax - 1, Math.round(center)));
      starts[dstIdx] = clampIdx;
      counts[dstIdx] = 1;
      weights[baseOffset] = 1;
    } else {
      const invSum = 1 / sum;
      for (let t = 0; t < tapCount; t++) {
        weights[baseOffset + t] *= invSum;
      }
      starts[dstIdx] = minIdx;
      counts[dstIdx] = tapCount;
    }
  }

  return { starts, counts, weights, stride: maxTaps };
}

/**
 * Separable Lanczos-3 resampling operating on RGBA Uint8ClampedArray / ImageData.
 * Uses linear-light color math + premultiplied alpha for high detail without edge halos.
 */
export function lanczosResizeRgba(
  srcData: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  options: LanczosOptions = {}
): { data: Uint8ClampedArray; width: number; height: number } {
  const dstW = Math.max(1, Math.round(targetWidth));
  const dstH = Math.max(1, Math.round(targetHeight));
  const lobes = options.lobes ?? 3;
  const linearLight = options.linearLight !== false;

  const srcX = Math.max(0, options.srcX ?? 0);
  const srcY = Math.max(0, options.srcY ?? 0);
  const srcSpanW = Math.max(1e-6, Math.min(srcWidth - srcX, options.srcWidth ?? srcWidth));
  const srcSpanH = Math.max(1e-6, Math.min(srcHeight - srcY, options.srcHeight ?? srcHeight));
  const bgLinear = parseHexRgbLinear(options.backgroundColor);

  // Fast 1:1 path with optional crop / background composite
  if (
    dstW === srcWidth &&
    dstH === srcHeight &&
    srcX === 0 &&
    srcY === 0 &&
    srcSpanW === srcWidth &&
    srcSpanH === srcHeight
  ) {
    const out = new Uint8ClampedArray(srcData.length);
    if (!bgLinear) {
      out.set(srcData);
      return { data: out, width: dstW, height: dstH };
    }
    const [bgR, bgG, bgB] = bgLinear;
    const bgSrgbR = linearToSrgbByte(bgR);
    const bgSrgbG = linearToSrgbByte(bgG);
    const bgSrgbB = linearToSrgbByte(bgB);
    for (let i = 0; i < srcData.length; i += 4) {
      const a = srcData[i + 3] / 255;
      if (a >= 0.999) {
        out[i] = srcData[i];
        out[i + 1] = srcData[i + 1];
        out[i + 2] = srcData[i + 2];
        out[i + 3] = 255;
      } else if (a <= 0.001) {
        out[i] = bgSrgbR;
        out[i + 1] = bgSrgbG;
        out[i + 2] = bgSrgbB;
        out[i + 3] = 255;
      } else if (linearLight) {
        out[i] = linearToSrgbByte(SRGB_TO_LINEAR[srcData[i]] * a + bgR * (1 - a));
        out[i + 1] = linearToSrgbByte(SRGB_TO_LINEAR[srcData[i + 1]] * a + bgG * (1 - a));
        out[i + 2] = linearToSrgbByte(SRGB_TO_LINEAR[srcData[i + 2]] * a + bgB * (1 - a));
        out[i + 3] = 255;
      } else {
        out[i] = Math.round(srcData[i] * a + bgSrgbR * (1 - a));
        out[i + 1] = Math.round(srcData[i + 1] * a + bgSrgbG * (1 - a));
        out[i + 2] = Math.round(srcData[i + 2] * a + bgSrgbB * (1 - a));
        out[i + 3] = 255;
      }
    }
    return { data: out, width: dstW, height: dstH };
  }

  const filterX = buildAxisFilter(srcX, srcSpanW, srcWidth, dstW, lobes);
  const filterY = buildAxisFilter(srcY, srcSpanH, srcHeight, dstH, lobes);

  // Determine active source row bounds touched by vertical filter to save work on tight crops
  let activeMinY = srcHeight;
  let activeMaxY = -1;
  for (let y = 0; y < dstH; y++) {
    const sy = filterY.starts[y];
    const ey = sy + filterY.counts[y] - 1;
    if (sy < activeMinY) activeMinY = sy;
    if (ey > activeMaxY) activeMaxY = ey;
  }
  activeMinY = Math.max(0, activeMinY);
  activeMaxY = Math.min(srcHeight - 1, activeMaxY);

  // Pass 1: Horizontal resample into premultiplied buffer (dstW x srcHeight)
  const horiz = new Float32Array(dstW * srcHeight * 4);
  const xStarts = filterX.starts;
  const xCounts = filterX.counts;
  const xWeights = filterX.weights;
  const xStride = filterX.stride;

  for (let sy = activeMinY; sy <= activeMaxY; sy++) {
    const srcRowBase = sy * srcWidth * 4;
    const dstRowBase = sy * dstW * 4;
    for (let dx = 0; dx < dstW; dx++) {
      const startX = xStarts[dx];
      const count = xCounts[dx];
      const wBase = dx * xStride;

      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let t = 0; t < count; t++) {
        const w = xWeights[wBase + t];
        const p = srcRowBase + (startX + t) * 4;
        const a = srcData[p + 3] * (1 / 255);
        if (a > 0) {
          const wa = w * a;
          if (linearLight) {
            accR += SRGB_TO_LINEAR[srcData[p]] * wa;
            accG += SRGB_TO_LINEAR[srcData[p + 1]] * wa;
            accB += SRGB_TO_LINEAR[srcData[p + 2]] * wa;
          } else {
            accR += (srcData[p] * (1 / 255)) * wa;
            accG += (srcData[p + 1] * (1 / 255)) * wa;
            accB += (srcData[p + 2] * (1 / 255)) * wa;
          }
          accA += wa;
        }
      }

      const outIdx = dstRowBase + dx * 4;
      horiz[outIdx] = accR;
      horiz[outIdx + 1] = accG;
      horiz[outIdx + 2] = accB;
      horiz[outIdx + 3] = accA;
    }
  }

  // Pass 2: Vertical resample + unpremultiply + sRGB byte output
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const yStarts = filterY.starts;
  const yCounts = filterY.counts;
  const yWeights = filterY.weights;
  const yStride = filterY.stride;

  const bgChannel = bgLinear
    ? linearLight
      ? bgLinear
      : [linearToSrgbByte(bgLinear[0]) / 255, linearToSrgbByte(bgLinear[1]) / 255, linearToSrgbByte(bgLinear[2]) / 255]
    : null;

  for (let dy = 0; dy < dstH; dy++) {
    const startY = yStarts[dy];
    const count = yCounts[dy];
    const wBase = dy * yStride;
    const outRowBase = dy * dstW * 4;

    for (let dx = 0; dx < dstW; dx++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let t = 0; t < count; t++) {
        const w = yWeights[wBase + t];
        const hIdx = ((startY + t) * dstW + dx) * 4;
        accR += horiz[hIdx] * w;
        accG += horiz[hIdx + 1] * w;
        accB += horiz[hIdx + 2] * w;
        accA += horiz[hIdx + 3] * w;
      }

      const clampedA = accA < 0 ? 0 : accA > 1 ? 1 : accA;
      const outIdx = outRowBase + dx * 4;

      if (bgChannel) {
        const invA = 1 - clampedA;
        const rVal = accR + bgChannel[0] * invA;
        const gVal = accG + bgChannel[1] * invA;
        const bVal = accB + bgChannel[2] * invA;
        out[outIdx] = linearLight ? linearToSrgbByte(rVal) : Math.max(0, Math.min(255, Math.round(rVal * 255)));
        out[outIdx + 1] = linearLight ? linearToSrgbByte(gVal) : Math.max(0, Math.min(255, Math.round(gVal * 255)));
        out[outIdx + 2] = linearLight ? linearToSrgbByte(bVal) : Math.max(0, Math.min(255, Math.round(bVal * 255)));
        out[outIdx + 3] = 255;
      } else if (clampedA <= 0.002) {
        out[outIdx] = 0;
        out[outIdx + 1] = 0;
        out[outIdx + 2] = 0;
        out[outIdx + 3] = 0;
      } else {
        const invAlpha = 1 / clampedA;
        const rVal = accR * invAlpha;
        const gVal = accG * invAlpha;
        const bVal = accB * invAlpha;
        out[outIdx] = linearLight ? linearToSrgbByte(rVal) : Math.max(0, Math.min(255, Math.round(rVal * 255)));
        out[outIdx + 1] = linearLight ? linearToSrgbByte(gVal) : Math.max(0, Math.min(255, Math.round(gVal * 255)));
        out[outIdx + 2] = linearLight ? linearToSrgbByte(bVal) : Math.max(0, Math.min(255, Math.round(bVal * 255)));
        out[outIdx + 3] = Math.min(255, Math.max(0, Math.round(clampedA * 255)));
      }
    }
  }

  return { data: out, width: dstW, height: dstH };
}
