import type { AlphaMask } from './protocol';

const MAX_EXPORT_EDGE = 4096;

export type Point = { x: number; y: number };
export type Stroke = { mode: 'erase' | 'restore'; size: number; strength?: 0.5 | 1; points: Point[]; clearInside?: boolean; oval?: boolean; keepBox?: { left: number; top: number; right: number; bottom: number }; pixelGrid?: { width: number; height: number } };
export type ExportFormat = 'png' | 'webp' | 'jpeg';
export type Matte = boolean | 'alpha' | 'inverse' | { cutoff: number; color?: true };
export type Background = 'transparent' | string;

export function makeMaskImage(mask: AlphaMask) {
  const canvas = document.createElement('canvas');
  canvas.width = mask.width;
  canvas.height = mask.height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(mask.width, mask.height);
  for (let i = 0; i < mask.bytes.length; i++) image.data[i * 4 + 3] = mask.bytes[i];
  context.putImageData(image, 0, 0);
  return canvas;
}

export function fitImage(width: number, height: number, limit: number) {
  const scale = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function cutoutExportDimensions(width: number, height: number) {
  return fitImage(width, height, MAX_EXPORT_EDGE);
}

function paintMask(scratch: HTMLCanvasElement, baseMask: HTMLCanvasElement, strokes: Stroke[]) {
  const { width, height } = scratch;
  const mask = scratch.getContext('2d')!;
  mask.globalCompositeOperation = 'source-over';
  mask.globalAlpha = 1;
  mask.clearRect(0, 0, width, height);
  mask.drawImage(baseMask, 0, 0, width, height);
  mask.lineCap = 'round';
  mask.lineJoin = 'round';
  for (const stroke of strokes) {
    const start = stroke.points[0];
    if (!start) continue;
    const diameter = Math.max(1, stroke.size * Math.min(width, height));
    mask.globalCompositeOperation = stroke.mode === 'erase' ? 'destination-out' : 'source-over';
    mask.globalAlpha = stroke.strength ?? 1;
    mask.lineWidth = diameter;
    mask.strokeStyle = '#fff';
    mask.fillStyle = '#fff';
    if (stroke.keepBox && stroke.pixelGrid) {
      // The box uses half-open export bounds. Scale only for smaller previews.
      const box = stroke.keepBox;
      const grid = stroke.pixelGrid;
      const left = box.left * width / grid.width;
      const top = box.top * height / grid.height;
      const right = box.right * width / grid.width;
      const bottom = box.bottom * height / grid.height;
      if (stroke.mode === 'restore' || stroke.clearInside) {
        // Source-over restores the source (limited by its alpha);
        // destination-out clears the same shape, with antialiasing on curves.
        if (stroke.oval) {
          const rx = (right - left) / 2, ry = (bottom - top) / 2;
          mask.beginPath();
          mask.ellipse(left + rx, top + ry, rx, ry, 0, 0, 2 * Math.PI);
          mask.fill();
        } else {
          mask.fillRect(left, top, right - left, bottom - top);
        }
        continue;
      }
      mask.clearRect(0, 0, width, top);
      mask.clearRect(0, bottom, width, height - bottom);
      mask.clearRect(0, top, left, bottom - top);
      mask.clearRect(right, top, width - right, bottom - top);
      continue;
    }
    if (stroke.pixelGrid) {
      // Draw precisely one export cell, scaling the same cell for the smaller preview.
      const grid = stroke.pixelGrid;
      const x = Math.min(grid.width - 1, Math.floor(start.x * grid.width));
      const y = Math.min(grid.height - 1, Math.floor(start.y * grid.height));
      mask.fillRect(x * width / grid.width, y * height / grid.height, width / grid.width, height / grid.height);
      continue;
    }
    mask.beginPath();
    if (stroke.points.length > 1) {
      mask.moveTo(start.x * width, start.y * height);
      for (let index = 1; index < stroke.points.length; index++) {
        const point = stroke.points[index];
        mask.lineTo(point.x * width, point.y * height);
      }
      mask.stroke();
    } else {
      mask.arc(start.x * width, start.y * height, diameter / 2, 0, Math.PI * 2);
      mask.fill();
    }
  }

  mask.globalAlpha = 1;
}

export function paintCutout(
  output: HTMLCanvasElement, scratch: HTMLCanvasElement, source: CanvasImageSource,
  baseMask: HTMLCanvasElement, strokes: Stroke[], background: Background, reuseMask = false,
) {
  const { width, height } = output;
  if (scratch.width !== width) { scratch.width = width; reuseMask = false; }
  if (scratch.height !== height) { scratch.height = height; reuseMask = false; }
  if (!reuseMask) paintMask(scratch, baseMask, strokes);
  const context = output.getContext('2d')!;
  context.globalCompositeOperation = 'source-over';
  context.clearRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(scratch, 0, 0);
  if (background !== 'transparent') {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  context.globalCompositeOperation = 'source-over';
}

// The worker may decode a file successfully even if the window bitmap overload rejects it.
async function decodeExportSource(file: File) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { pixels: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    const img = new Image();
    const url = URL.createObjectURL(file);
    const release = () => { img.onload = img.onerror = null; img.removeAttribute('src'); URL.revokeObjectURL(url); };
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('This image could not be decoded for export.'));
        img.src = url;
      });
      // Rasterize once before compositing: GPU DOM-image conversion on some
      // browsers rounds WebP chroma differently, especially visible at faint alpha.
      const { width, height } = cutoutExportDimensions(img.naturalWidth, img.naturalHeight);
      if (width !== img.naturalWidth || height !== img.naturalHeight) {
        // Keep the native export's draw-time resampling, notably its treatment
        // of fractional alpha, without allocating a giant full-resolution canvas.
        return { pixels: img, width: img.naturalWidth, height: img.naturalHeight, release };
      }
      const decoded = document.createElement('canvas');
      decoded.width = width;
      decoded.height = height;
      try { decoded.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, width, height); }
      catch (error) { decoded.width = decoded.height = 0; throw error; }
      release();
      return { pixels: decoded, width, height, release: () => { decoded.width = decoded.height = 0; } };
    } catch (error) { release(); throw error; }
  }
}

async function cropExport(output: HTMLCanvasElement, x: number, y: number, width: number, height: number) {
  // Keep the native fast path; only allocate this crop-sized fallback if the overload fails.
  let pixels: HTMLCanvasElement | ImageBitmap;
  try { pixels = await createImageBitmap(output, x, y, width, height); }
  catch {
    const crop = document.createElement('canvas');
    crop.width = width;
    crop.height = height;
    try { crop.getContext('2d')!.drawImage(output, x, y, width, height, 0, 0, width, height); }
    catch (error) { crop.width = crop.height = 0; throw error; }
    pixels = crop;
  }
  try {
    output.width = width;
    output.height = height;
    output.getContext('2d')!.drawImage(pixels, 0, 0);
  } finally { if ('close' in pixels) pixels.close(); else pixels.width = pixels.height = 0; }
}

// Use the same export grid, mask resampling, edits and source alpha for both paths.
async function composeCutout(file: File, mask: AlphaMask, strokes: Stroke[]) {
  const source = await decodeExportSource(file);
  const output = document.createElement('canvas');
  try {
    const { width, height } = cutoutExportDimensions(source.width, source.height);
    output.width = width;
    output.height = height;
    // Compose in place: first the edited mask, then the source constrained by its alpha.
    // Unlike the interactive preview, a one-shot export needs no second full-size canvas.
    const baseMask = makeMaskImage(mask);
    try {
      paintMask(output, baseMask, strokes);
    } finally {
      baseMask.width = baseMask.height = 0;
    }
    const context = output.getContext('2d')!;
    context.globalCompositeOperation = 'source-in';
    context.drawImage(source.pixels, 0, 0, width, height);
    return output;
  } catch (error) {
    output.width = output.height = 0;
    throw error;
  } finally {
    source.release();
  }
}

export async function inspectTransparency(file: File, mask: AlphaMask, strokes: Stroke[]) {
  const output = await composeCutout(file, mask, strokes);
  try {
    const { width, height } = output;
    const context = output.getContext('2d')!;
    const strip = Math.max(1, Math.floor(65_536 / width));
    let clear = 0, opaque = 0;
    let left = width, right = -1, top = height, bottom = -1;
    // Find placement while counting; don't decode again or retain a full alpha plane.
    for (let y = 0; y < height; y += strip) {
      const rows = Math.min(strip, height - y);
      const rgba = context.getImageData(0, y, width, rows).data;
      for (let row = 0, i = 3; row < rows; row++) {
        let first = width, last = -1;
        for (let x = 0; x < width; x++, i += 4) {
          const a = rgba[i];
          if (!a) { clear++; continue; }
          if (a === 255) opaque++;
          if (first === width) first = x;
          last = x;
        }
        if (last < 0) continue;
        left = Math.min(left, first);
        right = Math.max(right, last);
        top = Math.min(top, y + row);
        bottom = y + row;
      }
    }
    const trim = right < 0 ? null : {
      width: right - left + 1, height: bottom - top + 1,
      left, top, right: width - 1 - right, bottom: height - 1 - bottom,
    };
    return { clear, opaque, partial: width * height - clear - opaque, trim };
  } finally {
    output.width = output.height = 0;
  }
}

export async function exportCutout(
  file: File, mask: AlphaMask, strokes: Stroke[], background: Background, format: ExportFormat, matte: Matte = false, trim: boolean | 'square' | 'transparent-square' = false,
) {
  if (typeof matte === 'object' && (!Number.isInteger(matte.cutoff) || matte.cutoff < 1 || matte.cutoff > 255)) throw new Error('Stencil cutoff must be between 1 and 255.');
  let output = await composeCutout(file, mask, strokes);
  try {
    const { width, height } = output;
    const context = output.getContext('2d')!;
    const square = trim === 'square' || trim === 'transparent-square';
    const fill = matte || square ? 'transparent' : format === 'jpeg' && background === 'transparent' ? '#ffffff' : background;
    if (fill !== 'transparent') {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = fill;
      context.fillRect(0, 0, width, height);
    }
    context.globalCompositeOperation = 'source-over';
    if (typeof matte === 'object') {
      // Use the edited cutout alpha for both exports. Read only one bounded strip at a time.
      const strip = Math.max(1, Math.floor(65_536 / width));
      for (let y = 0; y < height; y += strip) {
        const data = context.getImageData(0, y, width, Math.min(strip, height - y));
        const rgba = data.data;
        for (let i = 0; i < rgba.length; i += 4) {
          const shade = rgba[i + 3] >= matte.cutoff ? 255 : 0;
          if (matte.color) {
            rgba[i + 3] = shade;
          } else {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = shade;
            rgba[i + 3] = 255;
          }
        }
        context.putImageData(data, 0, y);
      }
    } else if (matte) {
      // Use the final alpha (including original transparency and edits), in place.
      const ctx = output.getContext('2d')!;
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = matte === 'inverse' ? '#000' : '#fff';
      ctx.fillRect(0, 0, width, height);
      if (matte !== 'alpha') {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = matte === 'inverse' ? '#fff' : '#000';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (trim) {
      if (matte || (trim !== 'square' && background !== 'transparent') || format !== 'png') throw new Error('Trimming requires a transparent PNG.');
      // Only the optional trim reads pixels. Keep each read at or below 65,536 pixels (256 KiB).
      let left = width, right = -1, top = height, bottom = -1;
      const strip = Math.max(1, Math.floor(65_536 / width));
      for (let y = 0; y < height; y += strip) {
        const rows = Math.min(strip, height - y);
        const rgba = context.getImageData(0, y, width, rows).data;
        for (let row = 0; row < rows; row++) {
          const start = row * width * 4 + 3;
          let first = 0, last = width - 1;
          while (first < width && rgba[start + first * 4] === 0) first++;
          if (first === width) continue;
          while (last > first && rgba[start + last * 4] === 0) last--;
          left = Math.min(left, first);
          right = Math.max(right, last);
          top = Math.min(top, y + row);
          bottom = y + row;
        }
      }
      if (right < 0) throw new Error(square ? 'No visible pixels to frame. Restore part of the subject first.' : 'No visible pixels to trim. Restore part of the subject or use Download image to save the empty canvas.');
      if (square) {
        // Center all edited alpha, including faint edges. Small subjects stay at natural size.
        const w = right - left + 1, h = bottom - top + 1;
        const long = Math.max(w, h);
        const side = Math.min(1024, long + 2 * Math.ceil(long / 8));
        const scale = Math.min(1, (side - 2 * Math.ceil(side / 10)) / long);
        const dw = w * scale, dh = h * scale;
        const framed = document.createElement('canvas');
        framed.width = framed.height = side;
        try {
          const ctx = framed.getContext('2d')!;
          if (trim === 'square') {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, side, side);
          }
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(output, left, top, w, h, Math.floor((side-dw)/2), Math.floor((side-dh)/2), dw, dh);
        } catch (error) { framed.width = framed.height = 0; throw error; }
        output.width = output.height = 0;
        output = framed;
      } else if (left || top || right !== width - 1 || bottom !== height - 1) {
        const w = right - left + 1, h = bottom - top + 1;
        await cropExport(output, left, top, w, h);
      }
    }
    const type = `image/${format}`;
    const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, type, 0.92));
    if (blob?.type === type) return blob;
    if (format === 'webp') {
      const { encodeWebpRgba } = await import('../image-engine/codecs');
      const data = output.getContext('2d')!.getImageData(0, 0, width, height).data;
      return (await encodeWebpRgba(data, width, height, { quality: 0.92 })).blob;
    }
    throw new Error('This image could not be saved. Try PNG or a smaller image.');
  } finally {
    output.width = output.height = 0;
  }
}
