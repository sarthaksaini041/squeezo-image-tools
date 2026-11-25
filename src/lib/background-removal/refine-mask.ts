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
  for (let y = 0; y < size; y++) {
    let row = 0;
    for (let x = 0; x < size; x++) {
      row += values[y * size + x];
      sums[(y + 1) * stride + x + 1] = row + sums[y * stride + x + 1];
    }
  }

  const means = new Float32Array(values.length);
  for (let y = 0; y < size; y++) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(size, y + radius + 1);
    for (let x = 0; x < size; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(size, x + radius + 1);
      const sum = sums[bottom * stride + right] - sums[top * stride + right]
        - sums[bottom * stride + left] + sums[top * stride + left];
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

export function refineMask(
  matte: Float32Array, guide: Float32Array, size: number,
  detail: Float32Array, width: number, height: number,
) {
  const radius = 3;
  const regularization = 0.001;
  const sums = new Float64Array((size + 1) ** 2);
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
      const guided = Math.max(0, Math.min(1, a * detail[index] + b));
      // Apply the correction at uncertain edges and keep confident model pixels.
      const mix = 4 * base * (1 - base);
      alpha[index] = 255 * (base + mix * (guided - base));
    }
  }

  return alpha;
}
