// Fast guided filtering, adapted for alpha upsampling. The low-resolution
// mask supplies subject confidence and the original image supplies edge detail.
// https://arxiv.org/abs/1505.00996

export function imageLuminance(data: Uint8ClampedArray) {
  const luminance = new Float32Array(data.length / 4);
  for (let pixel = 0, offset = 0; pixel < luminance.length; pixel++, offset += 4) {
    luminance[pixel] = (0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2]) / 255;
  }
  return luminance;
}

function boxMean(values: Float32Array, size: number, radius: number, sums: Float64Array) {
  const stride = size + 1;
  const rows = sums.length / stride;
  const means = new Float32Array(values.length);
  // Keep only the integral rows still needed by the radius-wide window.
  // Clear row zero because this same scratch buffer is used for every mean.
  sums.fill(0, 0, stride);
  let built = 0;
  for (let y = 0; y < size; y++) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(size, y + radius + 1);
    while (built < bottom) {
      const prev = (built % rows) * stride;
      const next = ((built + 1) % rows) * stride;
      let row = 0;
      for (let x = 0; x < size; x++) {
        row += values[built * size + x];
        sums[next + x + 1] = row + sums[prev + x + 1];
      }
      built++;
    }
    const topOffset = (top % rows) * stride;
    const bottomOffset = (bottom % rows) * stride;
    for (let x = 0; x < size; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(size, x + radius + 1);
      const sum = sums[bottomOffset + right] - sums[topOffset + right]
        - sums[bottomOffset + left] + sums[topOffset + left];
      means[y * size + x] = sum / ((right - left) * (bottom - top));
    }
  }
  return means;
}

function resizeAxis(length: number, size: number) {
  return Array.from({ length }, (_, index) => {
    const coord = Math.max(0, Math.min(size - 1, ((index + 0.5) / length) * size - 0.5));
    const low = Math.floor(coord);
    return { low, high: Math.min(low + 1, size - 1), fraction: coord - low };
  });
}

type ColorGuide = { guide: Uint8ClampedArray; detail: Uint8ClampedArray };
type ChromaCoefficients = {
  channel: 0 | 2;
  slope: Float32Array;
  intercept: Float32Array;
  strength: Float32Array;
};

const MIN_CHROMA_GAIN = 0.002;

function hasChromaVariation(pixels: Uint8ClampedArray) {
  const red = pixels[0] - pixels[1];
  const blue = pixels[2] - pixels[1];
  for (let i = 4; i < pixels.length; i += 4) {
    if (pixels[i] - pixels[i + 1] !== red || pixels[i + 2] - pixels[i + 1] !== blue) return true;
  }
  return false;
}

function opponentChannel(rgba: Uint8ClampedArray, channel: 0 | 2) {
  const guide = new Float32Array(rgba.length / 4);
  for (let i = 0; i < guide.length; i++) guide[i] = (rgba[i * 4 + channel] - rgba[i * 4 + 1]) / 255;
  return guide;
}

export function refineMask(
  matte: Float32Array, guide: Float32Array, size: number,
  detail: Float32Array, width: number, height: number, color?: ColorGuide,
) {
  const radius = 3;
  const regularization = 0.001;
  const sums = new Float64Array((size + 1) * Math.min(size + 1, 2 * radius + 2));
  const mean = (values: Float32Array) => boxMean(values, size, radius, sums);
  const guideSquared = guide.map((value) => value * value);
  const guideTimesMatte = guide.map((value, index) => value * matte[index]);
  const meanGuide = mean(guide);
  const meanMatte = mean(matte);
  const variance = mean(guideSquared);
  const covariance = mean(guideTimesMatte);

  const slope = covariance.map((value, index) => (
    (value - meanGuide[index] * meanMatte[index])
    / (Math.max(0, variance[index] - meanGuide[index] ** 2) + regularization)
  ));
  const intercept = meanMatte.map((value, index) => value - slope[index] * meanGuide[index]);
  const meanSlope = mean(slope);
  const meanIntercept = mean(intercept);
  // Luminance alone cannot resolve boundaries between similarly bright colors.
  // Fit two color contrasts, but let them compete only where they explain the
  // model matte substantially better than luminance. Keep the original path
  // for confident pixels and for edges with no useful color evidence.
  const explained = color && hasChromaVariation(color.guide) ? covariance.map((value, i) => {
    const signal = value - meanGuide[i] * meanMatte[i];
    return signal * slope[i];
  }) : null;
  const chroma: ChromaCoefficients[] = !color || !explained ? [] : ([0, 2] as const).flatMap((channel) => {
    const samples = opponentChannel(color.guide, channel);
    const average = mean(samples);
    const moment = mean(samples.map((value) => value * value));
    const cross = mean(samples.map((value, i) => value * matte[i]));
    const slopes = cross.map((value, i) => (
      (value - average[i] * meanMatte[i]) / (Math.max(0, moment[i] - average[i] ** 2) + regularization)
    ));
    let maxGain = 0;
    const gain = cross.map((value, i) => {
      const colorExplained = (value - average[i] * meanMatte[i]) * slopes[i];
      const extra = Math.max(0, colorExplained - 1.35 * explained[i]);
      maxGain = Math.max(maxGain, extra);
      return extra;
    });
    // Box means and linear interpolation cannot exceed the original maximum.
    // Avoid forming unused coefficients and inspecting output pixels when a
    // channel cannot reach the minimum contribution anywhere.
    if (maxGain < MIN_CHROMA_GAIN) return [];
    const offsets = meanMatte.map((value, i) => value - slopes[i] * average[i]);
    return [{ channel, slope: mean(slopes), intercept: mean(offsets), strength: mean(gain) }];
  });

  const xCoords = resizeAxis(width, size);
  const yCoords = resizeAxis(height, size);
  const alpha = new Uint8ClampedArray(width * height);

  for (let y = 0; y < height; y++) {
    const { low, high, fraction: v } = yCoords[y];
    const top = low * size;
    const bottom = high * size;
    for (let x = 0; x < width; x++) {
      const { low: left, high: right, fraction: u } = xCoords[x];
      const p00 = top + left;
      const p01 = top + right;
      const p10 = bottom + left;
      const p11 = bottom + right;
      const w00 = (1 - u) * (1 - v);
      const w01 = u * (1 - v);
      const w10 = (1 - u) * v;
      const w11 = u * v;

      const base = matte[p00] * w00 + matte[p01] * w01 + matte[p10] * w10 + matte[p11] * w11;
      const index = y * width + x;
      if (base < 0.004 || base > 0.996) {
        alpha[index] = base < 0.004 ? 0 : 255;
        continue;
      }

      const a = meanSlope[p00] * w00 + meanSlope[p01] * w01 + meanSlope[p10] * w10 + meanSlope[p11] * w11;
      const b = meanIntercept[p00] * w00 + meanIntercept[p01] * w01 + meanIntercept[p10] * w10 + meanIntercept[p11] * w11;
      let guided = Math.max(0, Math.min(1, a * detail[index] + b));
      if (color && chroma.length) {
        const interpolate = (field: Float32Array) => field[p00] * w00 + field[p01] * w01 + field[p10] * w10 + field[p11] * w11;
        const firstGain = interpolate(chroma[0].strength);
        const secondGain = chroma[1] ? interpolate(chroma[1].strength) : 0;
        const strongest = Math.max(firstGain, secondGain);
        if (strongest > MIN_CHROMA_GAIN) {
          const offset = index * 4;
          const green = color.detail[offset + 1];
          const predict = ({ channel, slope: a, intercept: b }: ChromaCoefficients) =>
            interpolate(a) * ((color.detail[offset + channel] - green) / 255) + interpolate(b);
          const first = predict(chroma[0]);
          const second = chroma[1] ? predict(chroma[1]) : 0;
          const prediction = Math.max(0, Math.min(1, (first * firstGain + second * secondGain) / (firstGain + secondGain)));
          const weight = Math.min(1, (strongest - MIN_CHROMA_GAIN) / 0.012);
          guided += weight * (prediction - guided);
        }
      }
      // Apply the correction at uncertain edges and keep confident model pixels.
      const mix = 4 * base * (1 - base);
      alpha[index] = 255 * (base + mix * (guided - base));
    }
  }

  return alpha;
}
