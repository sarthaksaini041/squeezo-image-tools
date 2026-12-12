import { detectFormatFromBytes, MAX_DIMENSION, MAX_PIXELS } from './magic-bytes';
import { readHeifSpatialExtents } from './heif-pdf-limits';
import { runImageTask } from './worker-pool';
import { replaceFileExtension } from './download';
import type { BatchItemResult, OutputFormat } from './types';

export interface Recipe {
  format: OutputFormat;
  quality: number;
  maxWidth: number | null;
  background: string;
}

export const defaults: Recipe = { format: 'webp', quality: 82, maxWidth: null, background: '#ffffff' };

export function readRecipe(value: string | null): Recipe | null {
  if (!value) return null;
  try {
    const { format, quality, maxWidth, background } = JSON.parse(value);
    if (!['webp', 'jpeg', 'png'].includes(format) ||
        !Number.isInteger(quality) || quality < 1 || quality > 100 ||
        (maxWidth !== null && (!Number.isInteger(maxWidth) || maxWidth < 1 || maxWidth > MAX_DIMENSION)) ||
        typeof background !== 'string' || !/^#[0-9a-f]{6}$/i.test(background)) return null;
    return { format, quality, maxWidth, background };
  } catch {
    return null;
  }
}

const signature = async (blob: Blob) => detectFormatFromBytes(new Uint8Array(await blob.slice(0, 512).arrayBuffer()));

// Browsers without HEIF support need a decodable, lossless intermediate for comparison and resizing.
const previews = new WeakMap<File, Blob>();
export function sourcePreview(file: File) {
  return previews.get(file) ?? file;
}

async function prepare(file: File, signal: AbortSignal) {
  const format = await signature(file);
  if ((format === 'heic' || format === 'heif') && !previews.has(file)) {
    const declared = await readHeifSpatialExtents(file);
    if (declared.some(({width, height}) => width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS)) {
      throw new Error('HEIF dimensions exceed the browser memory limit.');
    }
    const { decodeHeicSmart } = await import('./codecs');
    const { assertSafeBitmap, createSurface, encodeSurface, getSurfaceContext } = await import('./decode');
    signal.throwIfAborted();
    const { bitmap } = await decodeHeicSmart(file);
    try {
      signal.throwIfAborted();
      assertSafeBitmap(bitmap);
      const surface = createSurface(bitmap.width, bitmap.height);
      try {
        getSurfaceContext(surface).drawImage(bitmap, 0, 0);
        previews.set(file, await encodeSurface(surface, 'image/png'));
      } finally {
        surface.width = surface.height = 0;
      }
    } finally {
      bitmap.close();
    }
  }
  return format;
}

interface Converted {
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}

export async function convert(file: File, recipe: Recipe, signal: AbortSignal) {
  const input = await prepare(file, signal);
  const { format, maxWidth, quality, background } = recipe;
  const result = await runImageTask<Converted>({
    type: 'resize',
    blob: sourcePreview(file),
    targetWidth: maxWidth ?? undefined,
    fitMode: 'contain',
    preventUpscale: true,
    format,
    quality: quality / 100,
    backgroundColor: background,
  }, signal);
  signal.throwIfAborted();
  if (await signature(result.blob) !== format || result.width > (maxWidth ?? result.originalWidth)) {
    throw new Error('The browser could not create the requested output. Try another format.');
  }
  const extension = format === 'jpeg' ? 'jpg' : format;
  return {
    ...result,
    filename: replaceFileExtension(file.name.replace(/[\\/]/g, '_'), extension, '-converted'),
    note: `${extension.toUpperCase()} · ${result.blob.size.toLocaleString('en-US')} bytes`,
    warning: input === 'gif' ? 'GIF files are exported as a still image.' : undefined,
  };
}

export function variantWidths(width: number) {
  return [...[480, 960, 1440].filter(size => size < width), width];
}

export async function responsivePack(
  items: BatchItemResult[], recipe: Recipe, signal: AbortSignal, progress: (message: string) => void
) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const snippets: string[] = [];
  const ext = recipe.format === 'jpeg' ? 'jpg' : recipe.format;
  // Sequential processing keeps only one resize job active at a time. Use the original, never a lossy derivative.
  for (const [i, item] of items.entries()) {
    signal.throwIfAborted();
    if (!item.outputBlob || !item.outputWidth || !item.outputHeight) throw new Error('Finish converting the batch first.');
    const widths = variantWidths(item.outputWidth);
    const candidates: string[] = [];
    // Generated names avoid collisions and prevent untrusted file names from entering the HTML.
    const name = (w: number) => `image-${i + 1}-${w}.${ext}`;
    for (const width of widths) {
      signal.throwIfAborted();
      progress(`Image ${i + 1} of ${items.length} · ${width} px`);
      const blob = width === item.outputWidth ? item.outputBlob
        : (await convert(item.originalFile, { ...recipe, maxWidth: width }, signal)).blob;
      zip.file(name(width), blob);
      candidates.push(`${name(width)} ${width}w`);
    }
    snippets.push(`<img src="${name(item.outputWidth)}" srcset="${candidates.join(', ')}" sizes="100vw" width="${item.outputWidth}" height="${item.outputHeight}" alt="">`);
  }
  zip.file('images.txt', ['<!-- Add alt text for informative images and adjust sizes for your layout. -->', ...snippets].join('\n\n'));
  progress('Creating ZIP…');
  return zip.generateAsync({ type: 'blob' });
}
