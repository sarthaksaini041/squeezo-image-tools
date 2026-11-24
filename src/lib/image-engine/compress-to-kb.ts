import { decodeHeicSmart, encodeJpegRgba, encodeWebpRgba, padJpegToMinimum } from './codecs';
import {
  assertSafeBitmap, bitmapToImageData, compositeRgbaOnBackground, computeContainDimensions,
  createSurface, decodeImageBitmap, detectBitmapAlpha, encodeSurface, getSurfaceContext, imageDataToSurface,
} from './decode';
import { createFidelityCheck } from './image-fidelity';
import { lanczosResizeRgba } from './lanczos';
import { optimizePngRgba } from './png-optimizer';
import type { CompressKbOptions, CompressKbResult, DetectedFormat, OutputFormat } from './types';

const MAX_PALETTE_PIXELS = 8_000_000;

export interface CompressRgbaKbOptions extends CompressKbOptions {
  originalBytes?: number;
  originalWidth?: number;
  originalHeight?: number;
  hasAlpha?: boolean;
  dpi?: number;
  sharpYuv?: boolean;
}

interface Candidate {
  blob: Blob;
  width: number;
  height: number;
  quality: number;
  kind: CompressKbResult['compressionKind'];
  encoder?: string;
}

function hasTransparency(data: Uint8ClampedArray) {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) return true;
  }
  return false;
}

function validateTarget({ targetMaxBytes, targetMinBytes }: CompressKbOptions) {
  if (!Number.isSafeInteger(targetMaxBytes) || targetMaxBytes < 1024) {
    throw new Error('Target size must be at least 1 KB (1,024 bytes).');
  }
  if (targetMinBytes !== undefined &&
    (!Number.isSafeInteger(targetMinBytes) || targetMinBytes < 0 || targetMinBytes > targetMaxBytes)) {
    throw new Error('Minimum target size must be between zero and the maximum target size.');
  }
}

async function losslessPng(data: Uint8ClampedArray, width: number, height: number) {
  if (width * height <= MAX_PALETTE_PIXELS) {
    return (await optimizePngRgba(data, width, height, { mode: 'lossless' })).blob;
  }
  return encodeSurface(imageDataToSurface(data, width, height), 'image/png');
}

async function searchCompression(
  source: Uint8ClampedArray, width: number, height: number, format: OutputFormat,
  options: CompressRgbaKbOptions, original?: Blob,
): Promise<CompressKbResult> {
  const { targetMaxBytes, targetMinBytes, allowResize, allowAggressiveCompression, hasAlpha, dpi } = options;
  const originalWidth = options.originalWidth ?? width;
  const originalHeight = options.originalHeight ?? height;
  const originalBytes = options.originalBytes ?? source.byteLength;
  const meetsTarget = (candidate: Candidate) =>
    candidate.blob.size <= targetMaxBytes &&
    (format === 'jpeg' || candidate.blob.size >= (targetMinBytes ?? 0));
  const finish = async (candidate: Candidate, warning?: string): Promise<CompressKbResult> => {
    const blob = format === 'jpeg' && targetMinBytes && candidate.blob.size < targetMinBytes
      ? await padJpegToMinimum(candidate.blob, Math.min(targetMaxBytes, targetMinBytes + 512))
      : candidate.blob;
    return {
      blob,
      mimeType: blob.type,
      format,
      originalBytes,
      actualBytes: blob.size,
      targetMaxBytes,
      targetMinBytes,
      targetReached: blob.size <= targetMaxBytes && blob.size >= (targetMinBytes ?? 0),
      qualityUsed: candidate.quality,
      compressionKind: candidate.kind,
      encoderUsed: candidate.encoder,
      originalWidth,
      originalHeight,
      outputWidth: candidate.width,
      outputHeight: candidate.height,
      resized: candidate.width !== originalWidth || candidate.height !== originalHeight,
      preservedAlpha: Boolean(hasAlpha) && format !== 'jpeg',
      warning,
    };
  };

  let bestSafe: Candidate | undefined;
  let smallest: Candidate | undefined;
  const originalCandidate: Candidate | undefined = original
    ? { blob: original, width, height, quality: 1, kind: 'passthrough' }
    : undefined;
  if (originalCandidate && meetsTarget(originalCandidate)) return finish(originalCandidate);
  if (originalCandidate) bestSafe = originalCandidate;

  let checkFidelity: ReturnType<typeof createFidelityCheck> | undefined;
  const isSafe = async (candidate: Candidate) => {
    if (candidate === originalCandidate ||
      (candidate.kind === 'lossless' && candidate.width === width && candidate.height === height)) {
      return true;
    }
    checkFidelity ??= createFidelityCheck(source, width, height);
    return checkFidelity(candidate.blob);
  };

  const rememberSmallest = (candidate: Candidate) => {
    if (!smallest || candidate.blob.size < smallest.blob.size) smallest = candidate;
    return candidate;
  };

  const minQuality = (w: number, h: number) => {
    if (format === 'png') return 16;
    if (allowAggressiveCompression) return w === width && h === height && allowResize ? 42 : 2;
    return 35;
  };

  const atSize = async (data: Uint8ClampedArray, w: number, h: number, probeOnly = false) => {
    const candidate = (blob: Blob, quality: number, kind: Candidate['kind'], encoder?: string) =>
      rememberSmallest({ blob, width: w, height: h, quality, kind, encoder });

    let lossless: Candidate | undefined;
    if (format === 'png') {
      lossless = candidate(await losslessPng(data, w, h), 1, 'lossless', 'PNG');
    }
    if (format === 'webp' && hasAlpha && w * h <= MAX_PALETTE_PIXELS && w === width && h === height) {
      const encoded = await encodeWebpRgba(data, w, h, { lossless: true });
      if (encoded.encoder === 'libwebp-wasm') lossless = candidate(encoded.blob, 1, 'lossless', 'libwebp');
    }
    if (lossless) {
      if (meetsTarget(lossless) && (allowAggressiveCompression || await isSafe(lossless))) return lossless;
      if (w === width && h === height && (!bestSafe || lossless.blob.size < bestSafe.blob.size)) bestSafe = lossless;
      // Palette quantization can change alpha values. Use lossless PNG for transparent sources.
      if (format === 'png' && (hasAlpha || w * h > MAX_PALETTE_PIXELS)) return;
    }

    const cache = new Map<number, Candidate>();
    const encode = async (quality: number) => {
      const cached = cache.get(quality);
      if (cached) return cached;
      let result: Candidate;
      if (format === 'png') {
        const encoded = await optimizePngRgba(data, w, h, {
          mode: 'lossy', colors: quality, skipLosslessComparison: true,
        });
        result = candidate(encoded.blob, quality / 256, 'quantized', 'PNG palette');
      } else {
        const encoded = format === 'webp'
          ? await encodeWebpRgba(data, w, h, { quality, sharpYuv: options.sharpYuv ?? true })
          : await encodeJpegRgba(data, w, h, { quality, dpi, trellisMultipass: !probeOnly });
        const encoder = encoded.encoder === 'mozjpeg-wasm' ? 'MozJPEG'
          : encoded.encoder === 'libwebp-wasm' ? 'libwebp' : 'Browser encoder';
        result = candidate(encoded.blob, quality / 100, 'lossy', encoder);
      }
      cache.set(quality, result);
      return result;
    };

    if (probeOnly) {
      const probe = await encode(format === 'png' ? 64 : 68);
      return meetsTarget(probe) ? probe : undefined;
    }

    const floor = minQuality(w, h);
    const ceiling = format === 'png' ? 256 : 100;
    // Search file sizes first. Only decode promising candidates, including the smallest one
    // that passes inspection if the requested cap requires excessive loss.
    const highest = await encode(ceiling);
    let fitting: Candidate | undefined;
    let sizeBoundary = ceiling;
    if (highest.blob.size <= targetMaxBytes) {
      fitting = highest;
    } else if ((await encode(floor)).blob.size <= targetMaxBytes) {
      let low = floor;
      let high = ceiling - 1;
      fitting = await encode(floor);
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        const probe = await encode(mid);
        if (probe.blob.size <= targetMaxBytes) {
          low = mid;
          fitting = probe;
        } else {
          high = mid - 1;
        }
      }
      sizeBoundary = low;
    } else {
      sizeBoundary = floor;
    }
    if (fitting && meetsTarget(fitting) && (allowAggressiveCompression || await isSafe(fitting))) return fitting;
    if (allowAggressiveCompression) return;

    let low = sizeBoundary;
    let high = ceiling;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const probe = await encode(mid);
      if (bestSafe && probe.blob.size >= bestSafe.blob.size && !meetsTarget(probe)) {
        high = mid - 1;
      } else if (await isSafe(probe)) {
        if (meetsTarget(probe)) return probe;
        if (!bestSafe || probe.blob.size < bestSafe.blob.size) bestSafe = probe;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
  };

  const fullSize = await atSize(source, width, height);
  if (fullSize) {
    const degraded = allowAggressiveCompression && !(await isSafe(fullSize));
    return finish(fullSize, degraded ? 'Aggressive compression may make fine details or colors look different.' : undefined);
  }

  if (allowResize) {
    // Light reductions get the same source-resolution quality check. Aggressive mode starts
    // near an area estimate, then uses bounded retries to find the largest dimensions that fit.
    const minSide = Math.min(width, height);
    const aggressiveFloor = Math.min(1, 2 / Math.max(width, height));
    let low = aggressiveFloor;
    let high = 1;
    let largest: Candidate | undefined;
    let largeSurface: ReturnType<typeof createSurface> | undefined;
    const resizeSurface = (w: number, h: number) => {
      largeSurface ??= imageDataToSurface(source, width, height);
      const surface = createSurface(w, h);
      const ctx = getSurfaceContext(surface);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(largeSurface, 0, 0, w, h);
      return surface;
    };
    const resize = (w: number, h: number) => {
      if (width * height <= 5_000_000) return lanczosResizeRgba(source, width, height, w, h, { linearLight: true }).data;
      // Native resampling avoids a full-image Float32 Lanczos intermediate on large photos.
      return getSurfaceContext(resizeSurface(w, h)).getImageData(0, 0, w, h).data;
    };
    let scale = Math.max(aggressiveFloor, Math.min(0.90, Math.sqrt(targetMaxBytes / (smallest?.blob.size ?? originalBytes)) * 0.94));
    const tested = new Set([width + 'x' + height]);
    for (let i = 0; i < (allowAggressiveCompression ? 8 : 2); i++) {
      const ratio = allowAggressiveCompression ? scale : (i === 0 ? 0.90 : 0.78);
      const w = Math.max(1, Math.round(width * ratio));
      const h = Math.max(1, Math.round(height * ratio));
      const key = w + 'x' + h;
      if (tested.has(key)) break;
      tested.add(key);
      const preview = resizeSurface(w, h);
      if (!allowAggressiveCompression) {
        checkFidelity ??= createFidelityCheck(source, width, height);
        // Avoid repeated codec work if resampling alone already softens visible detail.
        if (!(await checkFidelity(preview))) continue;
      }
      const result = await atSize(getSurfaceContext(preview).getImageData(0, 0, w, h).data, w, h, allowAggressiveCompression);
      if (result) {
        if (!allowAggressiveCompression) return finish(result);
        largest = result;
        low = scale;
      } else {
        high = scale;
      }
      if (largest && (high - low) * minSide <= 4) break;
      scale = largest ? (low + high) / 2 : Math.max(aggressiveFloor, scale * 0.5);
    }
    if (!largest && allowAggressiveCompression && (width > 1 || height > 1)) {
      const w = Math.max(1, Math.round(width * aggressiveFloor));
      const h = Math.max(1, Math.round(height * aggressiveFloor));
      largest = await atSize(resize(w, h), w, h);
    }
    if (largest) {
      const { width: w, height: h } = largest;
      const refined = await atSize(resize(w, h), w, h);
      return finish(refined ?? largest, 'Aggressive compression reduced the image dimensions to meet the size limit.');
    }
  }

  const fallback = allowAggressiveCompression
    ? (bestSafe && (!smallest || bestSafe.blob.size <= smallest.blob.size) ? bestSafe : smallest)
    : bestSafe;
  if (!fallback) {
    throw new Error('This output format would visibly reduce image quality. Try PNG or enable aggressive compression.');
  }
  const warning = fallback.blob.size < (targetMinBytes ?? 0)
    ? 'The image is smaller than the requested minimum.'
    : allowAggressiveCompression
      ? 'The image still exceeds the size limit. Try a larger limit or a different output format.'
      : 'The size limit would require noticeable quality loss. Try a larger limit or enable aggressive compression.';
  return finish(fallback, warning);
}

export async function compressRgbaToExactKb(
  data: Uint8ClampedArray, width: number, height: number, options: CompressRgbaKbOptions,
): Promise<CompressKbResult> {
  validateTarget(options);
  const hasAlpha = options.hasAlpha ?? hasTransparency(data);
  const format = options.outputFormat === 'auto' ? (hasAlpha ? 'png' : 'jpeg') : options.outputFormat;
  if (format === 'jpeg' && hasAlpha && !options.flattenTransparencyToJpeg) {
    return searchCompression(data, width, height, 'png', { ...options, hasAlpha });
  }
  const source = format === 'jpeg' && hasAlpha
    ? compositeRgbaOnBackground(data, options.backgroundColor ?? '#ffffff') : data;
  return searchCompression(source, width, height, format, { ...options, hasAlpha });
}

export async function compressToExactKb(
  inputBlob: Blob, inputFormat: DetectedFormat, options: CompressKbOptions,
): Promise<CompressKbResult> {
  validateTarget(options);
  const isHeif = inputFormat === 'heic' || inputFormat === 'heif';
  const bitmap = isHeif ? (await decodeHeicSmart(inputBlob)).bitmap : await decodeImageBitmap(inputBlob);
  if (isHeif) assertSafeBitmap(bitmap);

  const { width: originalWidth, height: originalHeight } = bitmap;
  const { width, height } = computeContainDimensions(
    originalWidth, originalHeight, options.maxWidth ?? originalWidth, options.maxHeight ?? originalHeight, true,
  );
  const sameDimensions = width === originalWidth && height === originalHeight;
  let previewOriginalBlob: Blob | undefined;
  let imageData: ImageData;

  try {
    if (sameDimensions &&
      (inputFormat === 'jpeg' || inputFormat === 'png' || inputFormat === 'webp') &&
      (options.outputFormat === 'auto' || options.outputFormat === inputFormat) &&
      inputBlob.size <= options.targetMaxBytes && inputBlob.size >= (options.targetMinBytes ?? 0)) {
      const blob = inputBlob.slice(0, inputBlob.size, inputFormat === 'jpeg' ? 'image/jpeg' : 'image/' + inputFormat);
      return {
        blob, format: inputFormat, mimeType: blob.type, originalBytes: blob.size, actualBytes: blob.size,
        targetMaxBytes: options.targetMaxBytes, targetMinBytes: options.targetMinBytes, targetReached: true,
        qualityUsed: 1, compressionKind: 'passthrough', originalWidth, originalHeight,
        outputWidth: width, outputHeight: height, resized: false,
        preservedAlpha: inputFormat !== 'jpeg' && detectBitmapAlpha(bitmap),
      };
    }
    if (isHeif) {
      const preview = computeContainDimensions(originalWidth, originalHeight, 960, 960, true);
      const surface = createSurface(preview.width, preview.height);
      getSurfaceContext(surface).drawImage(bitmap, 0, 0, preview.width, preview.height);
      previewOriginalBlob = await encodeSurface(surface, 'image/png');
    }
    if (sameDimensions) {
      imageData = bitmapToImageData(bitmap);
    } else {
      const surface = createSurface(width, height);
      const ctx = getSurfaceContext(surface);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, width, height);
      imageData = ctx.getImageData(0, 0, width, height);
    }
  } finally {
    bitmap.close();
  }

  const hasAlpha = hasTransparency(imageData.data);
  let format: OutputFormat = options.outputFormat === 'auto'
    ? (inputFormat === 'webp' || inputFormat === 'png' ? inputFormat : hasAlpha ? 'png' : 'jpeg')
    : options.outputFormat;
  const keptTransparency = hasAlpha && format === 'jpeg' && !options.flattenTransparencyToJpeg;
  if (keptTransparency) format = 'png';

  const source = hasAlpha && format === 'jpeg'
    ? compositeRgbaOnBackground(imageData.data, options.backgroundColor ?? '#ffffff') : imageData.data;
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/' + format;
  const original = sameDimensions && inputFormat === format
    ? inputBlob.slice(0, inputBlob.size, mime) : undefined;
  const result = await searchCompression(source, width, height, format, {
    ...options, hasAlpha, originalWidth, originalHeight, originalBytes: inputBlob.size,
  }, original);

  result.previewOriginalBlob = previewOriginalBlob;
  const warnings = [
    result.warning,
    keptTransparency ? 'PNG output keeps the original transparency.' : undefined,
    inputFormat === 'gif' ? 'GIF files are exported as a still image from the first frame.' : undefined,
  ];
  result.warning = warnings.filter(Boolean).join(' ') || undefined;
  return result;
}
