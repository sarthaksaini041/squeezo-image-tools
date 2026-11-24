import { createSurface, getSurfaceContext } from './decode';

const PATCH_SIZE = 12;
const GRID_SIZE = 8;

interface Patch {
  x: number;
  y: number;
  pixels: Uint8ClampedArray;
}

function luminance(pixels: Uint8ClampedArray, i: number) {
  return (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) * pixels[i + 3] / 255;
}

function patchErrors(reference: Uint8ClampedArray, candidate: Uint8ClampedArray, width: number) {
  const count = reference.length / 4;
  let sumRef = 0;
  let sumOut = 0;
  let squaredRef = 0;
  let squaredOut = 0;
  let cross = 0;
  let color = 0;
  let alpha = 0;
  let edge = 0;

  for (let i = 0; i < reference.length; i += 4) {
    const a = luminance(reference, i);
    const b = luminance(candidate, i);
    sumRef += a;
    sumOut += b;
    squaredRef += a * a;
    squaredOut += b * b;
    cross += a * b;

    const opacity = Math.min(reference[i + 3], candidate[i + 3]) / 255;
    alpha += Math.abs(reference[i + 3] - candidate[i + 3]);
    for (let channel = 0; channel < 3; channel++) {
      color += opacity * Math.abs(reference[i + channel] - candidate[i + channel]);
    }

    if ((i / 4) % width !== 0) {
      edge += Math.abs((a - luminance(reference, i - 4)) - (b - luminance(candidate, i - 4)));
    }
    if (i >= width * 4) {
      edge += Math.abs((a - luminance(reference, i - width * 4)) - (b - luminance(candidate, i - width * 4)));
    }
  }

  // Local SSIM luminance and contrast/structure terms, with independent edge,
  // color and alpha errors so a high structure score cannot mask their loss.
  const meanRef = sumRef / count;
  const meanOut = sumOut / count;
  const varianceRef = squaredRef / count - meanRef ** 2;
  const varianceOut = squaredOut / count - meanOut ** 2;
  const covariance = cross / count - meanRef * meanOut;
  const structure = ((2 * meanRef * meanOut + 6.5025) / (meanRef ** 2 + meanOut ** 2 + 6.5025)) *
    ((2 * covariance + 58.5225) / (varianceRef + varianceOut + 58.5225));

  return { structure, color: color / (count * 3), alpha: alpha / count, edge: edge / (count * 2) };
}

/** Compare patches at source resolution so averaging a thumbnail cannot hide lost detail. */
export function createFidelityCheck(source: Uint8ClampedArray, width: number, height: number) {
  const patchW = Math.min(PATCH_SIZE, width);
  const patchH = Math.min(PATCH_SIZE, height);
  const cols = Math.min(GRID_SIZE, Math.ceil(width / patchW));
  const rows = Math.min(GRID_SIZE, Math.ceil(height / patchH));
  const patches: Patch[] = [];
  const surface = createSurface(patchW, patchH);
  const ctx = getSurfaceContext(surface);
  ctx.imageSmoothingQuality = 'high';

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // Offset neighboring rows/columns to avoid sampling the same codec block alignment.
      const x = Math.min(width - patchW, Math.round((col + (row % 3 + 1) / 4) * width / cols - patchW / 2));
      const y = Math.min(height - patchH, Math.round((row + (col % 3 + 1) / 4) * height / rows - patchH / 2));
      const startX = Math.max(0, x);
      const startY = Math.max(0, y);
      const pixels = new Uint8ClampedArray(patchW * patchH * 4);
      for (let line = 0; line < patchH; line++) {
        const offset = ((startY + line) * width + startX) * 4;
        pixels.set(source.subarray(offset, offset + patchW * 4), line * patchW * 4);
      }
      patches.push({ x: startX, y: startY, pixels });
    }
  }

  return async (image: Blob | ReturnType<typeof createSurface>): Promise<boolean> => {
    const rendered = image instanceof Blob ? await createImageBitmap(image) : image;
    try {
      const xScale = rendered.width / width;
      const yScale = rendered.height / height;
      let structureSum = 0;
      let colorSum = 0;
      let edgeSum = 0;
      let weakPatches = 0;

      for (const { x, y, pixels } of patches) {
        ctx.clearRect(0, 0, patchW, patchH);
        ctx.drawImage(rendered, x * xScale, y * yScale, patchW * xScale, patchH * yScale, 0, 0, patchW, patchH);
        const errors = patchErrors(pixels, ctx.getImageData(0, 0, patchW, patchH).data, patchW);
        if (errors.alpha > 2 || errors.color > 18 || errors.structure < 0.60) return false;
        if (errors.structure < 0.90 || errors.edge > 8 || errors.color > 10) weakPatches++;
        structureSum += errors.structure;
        colorSum += errors.color;
        edgeSum += errors.edge;
      }

      return structureSum / patches.length >= 0.965 && colorSum / patches.length <= 5 &&
        edgeSum / patches.length <= 4 && weakPatches <= Math.floor(patches.length * 0.08);
    } finally {
      if (image instanceof Blob) (rendered as ImageBitmap).close();
    }
  };
}
