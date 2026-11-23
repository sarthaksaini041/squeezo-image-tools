import {
  detectExifOrientationFromBlob,
  encodeJpegRgba,
  encodeWebpRgba,
  type JpegEncoderKind,
  type WebpEncoderKind,
} from './codecs';
import { decodeImageBlob, resizeBitmapToRgba } from './decode';
import { lanczosResizeRgba } from './lanczos';
import { optimizePngRgba } from './png-optimizer';
import type { CompressKbOptions, CompressKbResult, DetectedFormat, OutputFormat } from './types';

function formatToMime(fmt: OutputFormat): string {
  if (fmt === 'png') return 'image/png';
  if (fmt === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export interface CompressRgbaKbOptions extends CompressKbOptions {
  originalBytes?: number;
  originalWidth?: number;
  originalHeight?: number;
  hasAlpha?: boolean;
  dpi?: number;
  sharpYuv?: boolean;
}

async function encodeRgbaLossy(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  format: 'jpeg' | 'webp',
  qualityPercent: number,
  options: { dpi?: number; sharpYuv?: boolean }
): Promise<{ blob: Blob; encoder: JpegEncoderKind | WebpEncoderKind }> {
  if (format === 'webp') {
    return encodeWebpRgba(rgba, width, height, {
      quality: qualityPercent,
      sharpYuv: options.sharpYuv,
    });
  }
  return encodeJpegRgba(rgba, width, height, {
    quality: qualityPercent,
    progressive: true,
    trellisMultipass: true,
    dpi: options.dpi,
  });
}

function makeScaledRgba(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  backgroundColor?: string
): { data: Uint8ClampedArray; width: number; height: number } {
  if (dstW === srcW && dstH === srcH) {
    return { data: srcRgba, width: srcW, height: srcH };
  }
  return lanczosResizeRgba(srcRgba, srcW, srcH, dstW, dstH, {
    backgroundColor,
    linearLight: true,
  });
}

/**
 * Compresses straight RGBA pixel buffer directly to an exact target KB budget (with optional
 * min-byte floor and DPI metadata), avoiding double JPEG/Canvas encoding.
 */
export async function compressRgbaToExactKb(
  baseRgba: Uint8ClampedArray,
  baseW: number,
  baseH: number,
  options: CompressRgbaKbOptions
): Promise<CompressKbResult> {
  const {
    targetMaxBytes,
    targetMinBytes,
    outputFormat,
    allowResize,
    backgroundColor,
    flattenTransparencyToJpeg,
    dpi,
    sharpYuv,
  } = options;

  if (targetMaxBytes < 1024) {
    throw new Error('Target size must be at least 1 KB (1,024 bytes).');
  }
  if (targetMinBytes !== undefined && targetMinBytes > targetMaxBytes) {
    throw new Error('Minimum target size cannot exceed maximum target size.');
  }

  const origBytes = options.originalBytes ?? baseRgba.byteLength;
  const origW = options.originalWidth ?? baseW;
  const origH = options.originalHeight ?? baseH;
  const hasAlpha = options.hasAlpha ?? false;

  let targetFmt: OutputFormat =
    outputFormat === 'auto' ? (hasAlpha ? 'png' : 'jpeg') : outputFormat;
  let warning: string | undefined;

  if (hasAlpha && targetFmt === 'jpeg' && !flattenTransparencyToJpeg) {
    targetFmt = 'png';
    warning =
      'Transparency preserved by keeping PNG encoding. Select WebP for smaller transparent files, or enable background fill to export JPEG.';
  }

  // PNG Path: lossless -> UPNG quantized [16..256] -> optional Lanczos scale down + re-tune palette
  if (targetFmt === 'png') {
    const lossless = await optimizePngRgba(baseRgba, baseW, baseH, { mode: 'lossless' });
    if (
      lossless.blob.size <= targetMaxBytes &&
      (!targetMinBytes || lossless.blob.size >= targetMinBytes)
    ) {
      return {
        blob: lossless.blob,
        mimeType: 'image/png',
        format: 'png',
        originalBytes: origBytes,
        actualBytes: lossless.blob.size,
        targetMaxBytes,
        targetMinBytes,
        targetReached: true,
        qualityUsed: 1,
        compressionKind: 'lossless',
        encoderUsed: 'UPNG Lossless',
        originalWidth: origW,
        originalHeight: origH,
        outputWidth: baseW,
        outputHeight: baseH,
        resized: baseW !== origW || baseH !== origH,
        preservedAlpha: hasAlpha,
        warning,
      };
    }

    let lo = 16;
    let hi = 256;
    let bestQuantBlob: Blob | null = null;
    let bestColors = 16;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const q = await optimizePngRgba(baseRgba, baseW, baseH, {
        mode: 'lossy',
        colors: mid,
        skipLosslessComparison: true,
      });
      if (q.blob.size <= targetMaxBytes) {
        bestQuantBlob = q.blob;
        bestColors = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (bestQuantBlob && (!targetMinBytes || bestQuantBlob.size >= targetMinBytes)) {
      return {
        blob: bestQuantBlob,
        mimeType: 'image/png',
        format: 'png',
        originalBytes: origBytes,
        actualBytes: bestQuantBlob.size,
        targetMaxBytes,
        targetMinBytes,
        targetReached: true,
        qualityUsed: Number((bestColors / 256).toFixed(2)),
        compressionKind: 'quantized',
        encoderUsed: 'UPNG Palette',
        originalWidth: origW,
        originalHeight: origH,
        outputWidth: baseW,
        outputHeight: baseH,
        resized: baseW !== origW || baseH !== origH,
        preservedAlpha: hasAlpha,
        warning,
      };
    }

    if (allowResize) {
      let sLo = 0.12;
      let sHi = 0.95;
      let bestScaled: { blob: Blob; w: number; h: number; colors: number } | null = null;
      for (let iter = 0; iter < 8; iter++) {
        const sMid = (sLo + sHi) / 2;
        const sw = Math.max(8, Math.round(baseW * sMid));
        const sh = Math.max(8, Math.round(baseH * sMid));
        const scaled = makeScaledRgba(baseRgba, baseW, baseH, sw, sh);
        const q = await optimizePngRgba(scaled.data, sw, sh, {
          mode: 'lossy',
          colors: 96,
          skipLosslessComparison: true,
        });
        if (q.blob.size <= targetMaxBytes) {
          bestScaled = { blob: q.blob, w: sw, h: sh, colors: 96 };
          sLo = sMid;
        } else {
          sHi = sMid;
        }
      }
      if (bestScaled) {
        const withinBand =
          bestScaled.blob.size <= targetMaxBytes &&
          (!targetMinBytes || bestScaled.blob.size >= targetMinBytes);
        return {
          blob: bestScaled.blob,
          mimeType: 'image/png',
          format: 'png',
          originalBytes: origBytes,
          actualBytes: bestScaled.blob.size,
          targetMaxBytes,
          targetMinBytes,
          targetReached: withinBand,
          qualityUsed: Number((bestScaled.colors / 256).toFixed(2)),
          compressionKind: 'quantized',
          encoderUsed: 'UPNG Palette + Lanczos-3',
          originalWidth: origW,
          originalHeight: origH,
          outputWidth: bestScaled.w,
          outputHeight: bestScaled.h,
          resized: true,
          preservedAlpha: hasAlpha,
          warning,
        };
      }
    }

    const minQuant = await optimizePngRgba(baseRgba, baseW, baseH, {
      mode: 'lossy',
      colors: 16,
      skipLosslessComparison: true,
    });
    const finalPng = minQuant.blob.size < lossless.blob.size ? minQuant.blob : lossless.blob;
    const reached =
      finalPng.size <= targetMaxBytes && (!targetMinBytes || finalPng.size >= targetMinBytes);
    return {
      blob: finalPng,
      mimeType: 'image/png',
      format: 'png',
      originalBytes: origBytes,
      actualBytes: finalPng.size,
      targetMaxBytes,
      targetMinBytes,
      targetReached: reached,
      qualityUsed: Number((16 / 256).toFixed(2)),
      compressionKind: 'quantized',
      encoderUsed: 'UPNG Palette',
      originalWidth: origW,
      originalHeight: origH,
      outputWidth: baseW,
      outputHeight: baseH,
      resized: baseW !== origW || baseH !== origH,
      preservedAlpha: hasAlpha,
      warning:
        warning ||
        (!reached
          ? 'Transparent PNG exceeded the target size at original dimensions. Enable automatic resize or switch output format to WebP.'
          : undefined),
    };
  }

  // Lossy MozJPEG / libwebp path
  const lossyFmt: 'jpeg' | 'webp' = targetFmt === 'webp' ? 'webp' : 'jpeg';
  const qMax = 98;
  // Preserve visual quality before resorting to extreme blocking when allowResize is true
  const qFloor = allowResize ? 50 : 15;
  const matteBg = lossyFmt === 'jpeg' ? backgroundColor || '#ffffff' : undefined;
  const encoderLabel = lossyFmt === 'webp' ? 'libwebp WASM' : 'MozJPEG WASM';

  const searchQualityAtRgba = async (
    rgba: Uint8ClampedArray,
    w: number,
    h: number,
    minQ: number,
    maxQ: number
  ) => {
    const topRes = await encodeRgbaLossy(rgba, w, h, lossyFmt, maxQ, { dpi, sharpYuv });
    if (topRes.blob.size <= targetMaxBytes) {
      return { blob: topRes.blob, quality: maxQ, encoder: topRes.encoder, underTarget: true };
    }

    const floorRes = await encodeRgbaLossy(rgba, w, h, lossyFmt, minQ, { dpi, sharpYuv });
    if (floorRes.blob.size > targetMaxBytes) {
      return { blob: floorRes.blob, quality: minQ, encoder: floorRes.encoder, underTarget: false };
    }

    let lo = minQ + 1;
    let hi = maxQ - 1;
    let bestBlob = floorRes.blob;
    let bestQ = minQ;
    let bestEncoder = floorRes.encoder;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cand = await encodeRgbaLossy(rgba, w, h, lossyFmt, mid, { dpi, sharpYuv });
      if (cand.blob.size <= targetMaxBytes) {
        bestBlob = cand.blob;
        bestQ = mid;
        bestEncoder = cand.encoder;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    return { blob: bestBlob, quality: bestQ, encoder: bestEncoder, underTarget: true };
  };

  const fullDim = await searchQualityAtRgba(baseRgba, baseW, baseH, qFloor, qMax);
  if (
    fullDim.underTarget &&
    (!targetMinBytes || fullDim.blob.size >= targetMinBytes)
  ) {
    const lowQWarn =
      fullDim.quality < 35
        ? `Hit target using aggressive Q${fullDim.quality} at full ${baseW}x${baseH} resolution. Enable resize if you prefer sharper pixels at smaller dimensions.`
        : undefined;
    return {
      blob: fullDim.blob,
      mimeType: formatToMime(lossyFmt),
      format: lossyFmt,
      originalBytes: origBytes,
      actualBytes: fullDim.blob.size,
      targetMaxBytes,
      targetMinBytes,
      targetReached: true,
      qualityUsed: Number((fullDim.quality / 100).toFixed(2)),
      compressionKind: 'lossy',
      encoderUsed: fullDim.encoder === 'mozjpeg-wasm' ? 'MozJPEG' : fullDim.encoder === 'libwebp-wasm' ? 'libwebp' : encoderLabel,
      originalWidth: origW,
      originalHeight: origH,
      outputWidth: baseW,
      outputHeight: baseH,
      resized: baseW !== origW || baseH !== origH,
      preservedAlpha: lossyFmt === 'webp' ? hasAlpha : false,
      warning: warning || lowQWarn,
    };
  }

  // If minimum quality floor (Q50) exceeded budget and resize is allowed, find largest crisp scale
  if (!fullDim.underTarget && allowResize) {
    let sLo = 0.12;
    let sHi = 0.96;
    let bestScaled: {
      rgba: Uint8ClampedArray;
      w: number;
      h: number;
      blob: Blob;
      encoder: JpegEncoderKind | WebpEncoderKind;
    } | null = null;

    for (let i = 0; i < 7; i++) {
      const sMid = (sLo + sHi) / 2;
      const sw = Math.max(16, Math.round(baseW * sMid));
      const sh = Math.max(16, Math.round(baseH * sMid));
      const scaled = makeScaledRgba(baseRgba, baseW, baseH, sw, sh, matteBg);
      const probe = await encodeRgbaLossy(scaled.data, sw, sh, lossyFmt, 78, { dpi, sharpYuv });
      if (probe.blob.size <= targetMaxBytes) {
        bestScaled = {
          rgba: scaled.data,
          w: sw,
          h: sh,
          blob: probe.blob,
          encoder: probe.encoder,
        };
        sLo = sMid;
      } else {
        sHi = sMid;
      }
    }

    if (bestScaled) {
      // Refine quality upward [50..96] at the selected crisp resolution so every allowed byte boosts detail
      const refined = await searchQualityAtRgba(bestScaled.rgba, bestScaled.w, bestScaled.h, 50, 96);
      const withinBand =
        refined.blob.size <= targetMaxBytes &&
        (!targetMinBytes || refined.blob.size >= targetMinBytes);
      return {
        blob: refined.blob,
        mimeType: formatToMime(lossyFmt),
        format: lossyFmt,
        originalBytes: origBytes,
        actualBytes: refined.blob.size,
        targetMaxBytes,
        targetMinBytes,
        targetReached: withinBand,
        qualityUsed: Number((refined.quality / 100).toFixed(2)),
        compressionKind: 'lossy',
        encoderUsed: refined.encoder === 'mozjpeg-wasm' ? 'MozJPEG + Lanczos-3' : refined.encoder === 'libwebp-wasm' ? 'libwebp + Lanczos-3' : encoderLabel,
        originalWidth: origW,
        originalHeight: origH,
        outputWidth: bestScaled.w,
        outputHeight: bestScaled.h,
        resized: true,
        preservedAlpha: lossyFmt === 'webp' ? hasAlpha : false,
        warning:
          warning ||
          (!withinBand && targetMinBytes
            ? `Scaled to ${bestScaled.w}x${bestScaled.h} (${(refined.blob.size / 1024).toFixed(1)} KB), outside requested ${(targetMinBytes / 1024).toFixed(0)}-${(targetMaxBytes / 1024).toFixed(0)} KB band.`
            : undefined),
      };
    }

    // Emergency minimum-size fallback when even 12% dimensions at Q78 exceed extreme tiny budgets (e.g., 1 KB)
    const minW = Math.max(16, Math.round(baseW * 0.12));
    const minH = Math.max(16, Math.round(baseH * 0.12));
    const minScaled = makeScaledRgba(baseRgba, baseW, baseH, minW, minH, matteBg);
    const tiny = await searchQualityAtRgba(minScaled.data, minW, minH, 20, 75);
    const reachedTiny =
      tiny.blob.size <= targetMaxBytes &&
      (!targetMinBytes || tiny.blob.size >= targetMinBytes);
    return {
      blob: tiny.blob,
      mimeType: formatToMime(lossyFmt),
      format: lossyFmt,
      originalBytes: origBytes,
      actualBytes: tiny.blob.size,
      targetMaxBytes,
      targetMinBytes,
      targetReached: reachedTiny,
      qualityUsed: Number((tiny.quality / 100).toFixed(2)),
      compressionKind: 'lossy',
      encoderUsed: tiny.encoder === 'mozjpeg-wasm' ? 'MozJPEG + Lanczos-3' : 'libwebp + Lanczos-3',
      originalWidth: origW,
      originalHeight: origH,
      outputWidth: minW,
      outputHeight: minH,
      resized: true,
      preservedAlpha: lossyFmt === 'webp' ? hasAlpha : false,
      warning:
        reachedTiny
          ? warning
          : `Extreme target ${(targetMaxBytes / 1024).toFixed(1)} KB is too tight even after scaling to ${minW}x${minH} (produced ${(tiny.blob.size / 1024).toFixed(1)} KB). Choose a larger KB budget.`,
    };
  }

  const fallbackBlob = fullDim.blob;
  const withinBand =
    fallbackBlob.size <= targetMaxBytes &&
    (!targetMinBytes || fallbackBlob.size >= targetMinBytes);

  let reason = warning;
  if (!withinBand) {
    reason =
      fallbackBlob.size > targetMaxBytes
        ? `Even at minimum quality (${qFloor}%), ${baseW}x${baseH} produces ${(fallbackBlob.size / 1024).toFixed(1)} KB. Enable automatic dimension reduction to reach ${(targetMaxBytes / 1024).toFixed(0)} KB without severe artifacts.`
        : `At maximum quality (${qMax}%), output is ${(fallbackBlob.size / 1024).toFixed(1)} KB, below the ${(targetMinBytes! / 1024).toFixed(0)} KB minimum.`;
  }

  return {
    blob: fallbackBlob,
    mimeType: formatToMime(lossyFmt),
    format: lossyFmt,
    originalBytes: origBytes,
    actualBytes: fallbackBlob.size,
    targetMaxBytes,
    targetMinBytes,
    targetReached: withinBand,
    qualityUsed: Number((fullDim.quality / 100).toFixed(2)),
    compressionKind: 'lossy',
    encoderUsed: fullDim.encoder === 'mozjpeg-wasm' ? 'MozJPEG' : fullDim.encoder === 'libwebp-wasm' ? 'libwebp' : encoderLabel,
    originalWidth: origW,
    originalHeight: origH,
    outputWidth: baseW,
    outputHeight: baseH,
    resized: baseW !== origW || baseH !== origH,
    preservedAlpha: lossyFmt === 'webp' ? hasAlpha : false,
    warning: reason,
  };
}

/**
 * Binary-searches quality (and optionally Lanczos-3 dimensions / UPNG palette colors)
 * to produce the highest visual quality output satisfying `size <= targetMaxBytes` (and `>= targetMinBytes`).
 * Returns the original file untouched when format, orientation, dimensions, and byte budget already satisfy constraints.
 */
export async function compressToExactKb(
  inputBlob: Blob,
  inputFormat: DetectedFormat,
  options: CompressKbOptions
): Promise<CompressKbResult> {
  const {
    targetMaxBytes,
    targetMinBytes,
    outputFormat,
    maxWidth,
    maxHeight,
    backgroundColor,
    flattenTransparencyToJpeg,
  } = options;

  if (targetMaxBytes < 1024) {
    throw new Error('Target size must be at least 1 KB (1,024 bytes).');
  }
  if (targetMinBytes !== undefined && targetMinBytes > targetMaxBytes) {
    throw new Error('Minimum target size cannot exceed maximum target size.');
  }

  const decoded = await decodeImageBlob(inputBlob);
  const { bitmap, width: origW, height: origH, hasAlpha } = decoded;

  try {
    let targetFmt: OutputFormat;
    let passthroughWarning: string | undefined;

    if (outputFormat === 'auto') {
      if (hasAlpha) targetFmt = 'png';
      else if (inputFormat === 'webp') targetFmt = 'webp';
      else targetFmt = 'jpeg';
    } else {
      targetFmt = outputFormat;
    }

    if (hasAlpha && targetFmt === 'jpeg' && !flattenTransparencyToJpeg) {
      targetFmt = 'png';
      passthroughWarning =
        'Transparency preserved by keeping PNG encoding. Select WebP for smaller transparent files, or enable background fill to export JPEG.';
    }

    let baseW = origW;
    let baseH = origH;
    if (maxWidth && baseW > maxWidth) {
      const r = maxWidth / baseW;
      baseW = maxWidth;
      baseH = Math.max(1, Math.round(baseH * r));
    }
    if (maxHeight && baseH > maxHeight) {
      const r = maxHeight / baseH;
      baseH = maxHeight;
      baseW = Math.max(1, Math.round(baseW * r));
    }

    // Lossless passthrough: avoid unnecessary re-encoding if file already satisfies format, orientation, size, and dims
    const matchesFormat =
      (inputFormat === 'jpeg' && targetFmt === 'jpeg') ||
      (inputFormat === 'png' && targetFmt === 'png') ||
      (inputFormat === 'webp' && targetFmt === 'webp');

    if (
      matchesFormat &&
      baseW === origW &&
      baseH === origH &&
      inputBlob.size <= targetMaxBytes &&
      (!targetMinBytes || inputBlob.size >= targetMinBytes)
    ) {
      const exifOrientation =
        inputFormat === 'jpeg' ? await detectExifOrientationFromBlob(inputBlob) : 1;
      if (exifOrientation === 1) {
        return {
          blob: inputBlob,
          mimeType: formatToMime(targetFmt),
          format: targetFmt,
          originalBytes: inputBlob.size,
          actualBytes: inputBlob.size,
          targetMaxBytes,
          targetMinBytes,
          targetReached: true,
          qualityUsed: 1,
          compressionKind: 'passthrough',
          encoderUsed: 'Original passthrough',
          originalWidth: origW,
          originalHeight: origH,
          outputWidth: origW,
          outputHeight: origH,
          resized: false,
          preservedAlpha: targetFmt !== 'jpeg' ? hasAlpha : false,
          warning: passthroughWarning,
        };
      }
    }

    // Extract single RGBA working buffer at (baseW, baseH) using Lanczos-3 when shrinking max bounds
    const matteBg = targetFmt === 'jpeg' ? backgroundColor || '#ffffff' : undefined;
    const baseImg = resizeBitmapToRgba(bitmap, baseW, baseH, {
      backgroundColor: matteBg,
      linearLight: true,
    });

    const result = await compressRgbaToExactKb(baseImg.data, baseW, baseH, {
      ...options,
      outputFormat: targetFmt,
      originalBytes: inputBlob.size,
      originalWidth: origW,
      originalHeight: origH,
      hasAlpha,
    });

    if (passthroughWarning && !result.warning) {
      result.warning = passthroughWarning;
    }
    return result;
  } finally {
    bitmap.close();
  }
}
