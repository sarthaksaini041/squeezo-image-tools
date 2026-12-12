import { decodeHeicSmart, encodeJpegRgba, encodeWebpRgba } from './codecs';
import { compressToExactKb } from './compress-to-kb';
import { bitmapToImageData, computeContainDimensions, decodeImageBlob, imageDataToSurface, encodeSurface, resizeBitmapToRgba } from './decode';
import { optimizePngBitmap, optimizePngRgba } from './png-optimizer';
import { optimizeStrictPng } from './strict-png';
import { MAX_DIMENSION, MAX_PIXELS } from './magic-bytes';
import type { CompressKbOptions, DetectedFormat, OutputFormat, ResizeFitMode } from './types';

export type WorkerTaskPayload =
  | {
      type: 'compress-kb';
      blob: Blob;
      format: DetectedFormat;
      options: CompressKbOptions;
    }
  | {
      type: 'compress-lossy';
      blob: Blob;
      format: 'jpeg' | 'webp';
      quality: number;
      backgroundColor?: string;
      sharpYuv?: boolean;
    }
  | {
      type: 'compress-png';
      blob: Blob;
      mode: 'lossless' | 'lossy';
      colors: number;
    }
  | {
      type: 'resize';
      blob: Blob;
      targetWidth?: number;
      targetHeight?: number;
      scalePercent?: number;
      fitMode?: ResizeFitMode;
      preventUpscale?: boolean;
      format: OutputFormat;
      quality: number;
      backgroundColor?: string;
      sharpYuv?: boolean;
    }
  | {
      type: 'heic-to-jpg';
      blob: Blob;
      quality: number;
      generatePreviewPng?: boolean;
      maxDecodedPixels?: number;
    };

export async function executeImageTask(payload: WorkerTaskPayload) {
  if (payload.type === 'compress-kb') {
    return compressToExactKb(payload.blob, payload.format, payload.options);
  }

  if (payload.type === 'heic-to-jpg') {
    const { bitmap, decoder } = await decodeHeicSmart(payload.blob);
    try {
      const w = bitmap.width;
      const h = bitmap.height;
      if (payload.maxDecodedPixels && (w > 16_384 || h > 16_384 || w * h > payload.maxDecodedPixels)) {
        throw new Error('HEIC decoded dimensions exceed this tool’s limit.');
      }
      const imgData = bitmapToImageData(bitmap, '#ffffff');
      bitmap.close();
      const { blob, encoder } = await encodeJpegRgba(imgData.data, w, h, {
        quality: payload.quality,
        progressive: true,
        trellisMultipass: true,
      });

      let previewOriginalBlob: Blob | undefined;
      if (payload.generatePreviewPng !== false) {
        const surf = imageDataToSurface(imgData.data, w, h);
        previewOriginalBlob = await encodeSurface(surf, 'image/png');
      }

      return {
        blob,
        previewOriginalBlob,
        width: w,
        height: h,
        decoder,
        encoder,
      };
    } finally {
      bitmap.close();
    }
  }

  if (payload.type === 'compress-png' && payload.mode === 'lossless') return optimizeStrictPng(payload.blob);

  const decoded = await decodeImageBlob(payload.blob);
  const { bitmap, width, height, hasAlpha } = decoded;
  try {
    if (payload.type === 'compress-lossy') {
      const bg = payload.format === 'jpeg' ? payload.backgroundColor || '#ffffff' : undefined;
      const imgData = bitmapToImageData(bitmap, bg);
      bitmap.close();
      if (payload.format === 'webp') {
        const { blob, encoder } = await encodeWebpRgba(imgData.data, width, height, {
          quality: payload.quality,
          sharpYuv: payload.sharpYuv,
        });
        return { blob, width, height, hasAlpha, encoder };
      }
      const { blob, encoder } = await encodeJpegRgba(imgData.data, width, height, {
        quality: payload.quality,
        progressive: true,
        trellisMultipass: true,
      });
      return { blob, width, height, hasAlpha, encoder };
    }

    if (payload.type === 'compress-png') {
      const res = await optimizePngBitmap(
        bitmap,
        { mode: payload.mode, colors: payload.colors },
        payload.blob.size,
        payload.blob
      );
      return {
        blob: res.blob,
        width,
        height,
        hasAlpha,
        modeUsed: res.modeUsed,
        usedOriginalFallback: res.usedOriginalFallback,
      };
    }

    if (payload.type === 'resize') {
      const fitMode: ResizeFitMode = payload.fitMode ?? 'stretch';
      let outW: number;
      let outH: number;

      if (payload.scalePercent && payload.scalePercent > 0) {
        const ratio = payload.scalePercent / 100;
        outW = Math.max(1, Math.round(width * ratio));
        outH = Math.max(1, Math.round(height * ratio));
      } else {
        const reqW = Math.max(1, Math.round(payload.targetWidth ?? width));
        const reqH = Math.max(1, Math.round(payload.targetHeight ?? height));
        if (fitMode === 'contain') {
          const fitted = computeContainDimensions(width, height, reqW, reqH, payload.preventUpscale);
          outW = fitted.width;
          outH = fitted.height;
        } else {
          outW = reqW;
          outH = reqH;
        }
      }

      if (payload.preventUpscale && fitMode !== 'contain' && (outW > width || outH > height)) {
        if (fitMode === 'cover') {
          const s = Math.min(width / outW, height / outH);
          outW = Math.max(1, Math.round(outW * s));
          outH = Math.max(1, Math.round(outH * s));
        } else {
          outW = Math.min(outW, width);
          outH = Math.min(outH, height);
        }
      }

      if (outW > MAX_DIMENSION || outH > MAX_DIMENSION || outW * outH > MAX_PIXELS) {
        throw new Error('The resized image would exceed the 16,384 px edge or 50 megapixel limit. Choose a smaller size.');
      }
      const bg = payload.format === 'jpeg' ? payload.backgroundColor || '#ffffff' : undefined;
      const resized = resizeBitmapToRgba(bitmap, outW, outH, {
        backgroundColor: bg,
        fitMode,
        linearLight: true,
      });

      if (payload.format === 'png') {
        const res = await optimizePngRgba(resized.data, outW, outH, { mode: 'lossless' });
        return {
          blob: res.blob,
          width: outW,
          height: outH,
          originalWidth: width,
          originalHeight: height,
          hasAlpha,
          encoder: 'UPNG Lossless',
        };
      }

      if (payload.format === 'webp') {
        const { blob, encoder } = await encodeWebpRgba(resized.data, outW, outH, {
          quality: payload.quality,
          sharpYuv: payload.sharpYuv,
        });
        return {
          blob,
          width: outW,
          height: outH,
          originalWidth: width,
          originalHeight: height,
          hasAlpha,
          encoder,
        };
      }

      const { blob, encoder } = await encodeJpegRgba(resized.data, outW, outH, {
        quality: payload.quality,
        progressive: true,
        trellisMultipass: true,
      });
      return {
        blob,
        width: outW,
        height: outH,
        originalWidth: width,
        originalHeight: height,
        hasAlpha: false,
        encoder,
      };
    }

    throw new Error('Unknown image worker task.');
  } finally {
    bitmap.close();
  }
}

if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.addEventListener('message', async (event: MessageEvent<{ id: string; payload: WorkerTaskPayload }>) => {
    const { id, payload } = event.data;
    try {
      const result = await executeImageTask(payload);
      self.postMessage({ id, ok: true, result });
    } catch (err) {
      self.postMessage({
        id,
        ok: false,
        error: err instanceof Error ? err.message : 'Image processing failed in worker.',
      });
    }
  });
}
