import { lanczosResizeRgba, parseHexRgbLinear } from './lanczos';
import { MAX_DIMENSION, MAX_PIXELS } from './magic-bytes';
import type { DecodedImageInfo, ResizeFitMode } from './types';

export function createSurface(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function getSurfaceContext(
  surface: OffscreenCanvas | HTMLCanvasElement
): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const ctx = surface.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not acquire 2D rendering context.');
  }
  return ctx as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
}

export async function encodeSurface(
  surface: OffscreenCanvas | HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  if ('convertToBlob' in surface) {
    return surface.convertToBlob({ type: mimeType, quality });
  }
  return new Promise<Blob>((resolve, reject) => {
    (surface as HTMLCanvasElement).toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Browser failed to encode ${mimeType}.`));
      },
      mimeType,
      quality
    );
  });
}

export function detectBitmapAlpha(bitmap: ImageBitmap): boolean {
  // Sample at up to 1024px max edge (1:1 for icons/thumbnails/docs, dense check for large photos)
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height, 1));
  const sw = Math.max(1, Math.round(bitmap.width * scale));
  const sh = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = createSurface(sw, sh);
  const ctx = getSurfaceContext(canvas);
  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(bitmap, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  canvas.width = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
}

export function assertSafeBitmap(bitmap: ImageBitmap) {
  if (
    bitmap.width <= 0 ||
    bitmap.height <= 0 ||
    bitmap.width > MAX_DIMENSION ||
    bitmap.height > MAX_DIMENSION ||
    bitmap.width * bitmap.height > MAX_PIXELS
  ) {
    bitmap.close();
    throw new Error(
      `Image dimensions (${bitmap.width}x${bitmap.height}) exceed safe browser memory limits (max ${MAX_DIMENSION}px edge, 50MP total).`
    );
  }
}

export async function decodeImageBitmap(blob: Blob): Promise<ImageBitmap> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    if (typeof document === 'undefined') {
      throw new Error('Could not decode image data.');
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image file could not be decoded. It may be corrupted.'));
        el.src = url;
      });
      bitmap = await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  assertSafeBitmap(bitmap);
  return bitmap;
}

export async function decodeImageBlob(blob: Blob): Promise<DecodedImageInfo> {
  const bitmap = await decodeImageBitmap(blob);
  const hasAlpha = detectBitmapAlpha(bitmap);
  return {
    width: bitmap.width,
    height: bitmap.height,
    hasAlpha,
    bitmap,
  };
}

/**
 * Composites straight-alpha RGBA buffer over an opaque hex background color
 * without resampling. Useful before JPEG encoding when dimensions match 1:1.
 */
export function compositeRgbaOnBackground(
  src: Uint8ClampedArray,
  backgroundColor: string
): Uint8ClampedArray {
  const rgbLin = parseHexRgbLinear(backgroundColor);
  if (!rgbLin) return new Uint8ClampedArray(src);
  // Decode linear back to 0..255 sRGB components for direct 1:1 matte blend
  const hex = backgroundColor.replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const num = Number.parseInt(full, 16);
  const bgR = (num >> 16) & 255;
  const bgG = (num >> 8) & 255;
  const bgB = num & 255;

  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (a === 255) {
      out[i] = src[i];
      out[i + 1] = src[i + 1];
      out[i + 2] = src[i + 2];
      out[i + 3] = 255;
    } else if (a === 0) {
      out[i] = bgR;
      out[i + 1] = bgG;
      out[i + 2] = bgB;
      out[i + 3] = 255;
    } else {
      const af = a / 255;
      const inv = 1 - af;
      out[i] = Math.round(src[i] * af + bgR * inv);
      out[i + 1] = Math.round(src[i + 1] * af + bgG * inv);
      out[i + 2] = Math.round(src[i + 2] * af + bgB * inv);
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Extracts raw straight RGBA pixel bytes from an ImageBitmap (or canvas) once.
 */
export function bitmapToImageData(
  source: ImageBitmap | OffscreenCanvas | HTMLCanvasElement,
  backgroundColor?: string
): ImageData {
  const w = source.width;
  const h = source.height;
  const surf = createSurface(w, h);
  const ctx = getSurfaceContext(surf);
  if (backgroundColor) {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.clearRect(0, 0, w, h);
  }
  ctx.drawImage(source, 0, 0, w, h);
  try {
    return ctx.getImageData(0, 0, w, h);
  } finally {
    // Drop the temporary RGBA surface before allocating encoder memory.
    surf.width = 0;
  }
}

export function imageDataToSurface(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): OffscreenCanvas | HTMLCanvasElement {
  const surf = createSurface(width, height);
  const ctx = getSurfaceContext(surf);
  const pixels = rgba.buffer instanceof ArrayBuffer
    ? new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length)
    : new Uint8ClampedArray(rgba);
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  return surf;
}

export interface RenderResizeOptions {
  backgroundColor?: string;
  fitMode?: ResizeFitMode;
  srcX?: number;
  srcY?: number;
  srcWidth?: number;
  srcHeight?: number;
  linearLight?: boolean;
}

/**
 * Computes proportional output dimensions fitting inside `(maxW, maxH)` while preserving aspect ratio.
 */
export function computeContainDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
  preventUpscale = false
): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0 || maxW <= 0 || maxH <= 0) {
    return { width: Math.max(1, maxW), height: Math.max(1, maxH) };
  }
  let scale = Math.min(maxW / srcW, maxH / srcH);
  if (preventUpscale && scale > 1) {
    scale = 1;
  }
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

/**
 * Resizes and optionally center-crops a source bitmap into straight RGBA using linear-light
 * separable Lanczos-3 resampling (with fast 1:1 passthrough when dimensions and crop match).
 */
export function resizeBitmapToRgba(
  bitmap: ImageBitmap,
  targetWidth: number,
  targetHeight: number,
  options: RenderResizeOptions = {}
): { data: Uint8ClampedArray; width: number; height: number } {
  const tw = Math.max(1, Math.round(targetWidth));
  const th = Math.max(1, Math.round(targetHeight));
  const bg = options.backgroundColor;
  const fitMode = options.fitMode ?? 'stretch';

  const baseSrcW = options.srcWidth ?? bitmap.width;
  const baseSrcH = options.srcHeight ?? bitmap.height;
  const baseSrcX = options.srcX ?? 0;
  const baseSrcY = options.srcY ?? 0;

  // Center-crop source rectangle when fitMode is 'cover'
  let cropX = baseSrcX;
  let cropY = baseSrcY;
  let cropW = baseSrcW;
  let cropH = baseSrcH;

  if (fitMode === 'cover') {
    const srcAspect = baseSrcW / baseSrcH;
    const dstAspect = tw / th;
    if (srcAspect > dstAspect) {
      cropW = Math.max(1, baseSrcH * dstAspect);
      cropX = baseSrcX + (baseSrcW - cropW) / 2;
    } else if (srcAspect < dstAspect) {
      cropH = Math.max(1, baseSrcW / dstAspect);
      cropY = baseSrcY + (baseSrcH - cropH) / 2;
    }
  }

  // Extract straight RGBA source pixels once
  const srcImg = bitmapToImageData(bitmap);

  // If 1:1 exact dimensions with no crop, skip Lanczos resampling completely
  if (
    Math.round(cropX) === 0 &&
    Math.round(cropY) === 0 &&
    Math.round(cropW) === bitmap.width &&
    Math.round(cropH) === bitmap.height &&
    tw === bitmap.width &&
    th === bitmap.height
  ) {
    return {
      data: bg ? compositeRgbaOnBackground(srcImg.data, bg) : srcImg.data,
      width: tw,
      height: th,
    };
  }

  return lanczosResizeRgba(srcImg.data, bitmap.width, bitmap.height, tw, th, {
    srcX: cropX,
    srcY: cropY,
    srcWidth: cropW,
    srcHeight: cropH,
    backgroundColor: bg,
    linearLight: options.linearLight ?? true,
  });
}

export function renderBitmapResized(
  bitmap: ImageBitmap,
  targetWidth: number,
  targetHeight: number,
  backgroundColorOrOptions?: string | RenderResizeOptions
): OffscreenCanvas | HTMLCanvasElement {
  const opts: RenderResizeOptions =
    typeof backgroundColorOrOptions === 'string'
      ? { backgroundColor: backgroundColorOrOptions }
      : backgroundColorOrOptions || {};

  const { data, width, height } = resizeBitmapToRgba(bitmap, targetWidth, targetHeight, opts);
  return imageDataToSurface(data, width, height);
}
