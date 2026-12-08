import { PDFDocument } from 'pdf-lib';
import { openPdf } from './pdfjs';

export interface CompressPdfOptions {
  /** The file must be at most this many bytes. */
  targetBytes: number;
  /** If given, a result smaller than this is padded up to it (some forms set a minimum too). */
  minBytes?: number;
  /** Convert pages to grayscale. Much smaller for black-and-white documents. */
  grayscale?: boolean;
  /** 0 to 1. */
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export interface CompressPdfResult {
  blob: Blob;
  bytes: number;
  /** "lossless": pages untouched, text stays selectable. "rasterized": pages re-drawn as JPEG images. */
  mode: 'lossless' | 'rasterized';
  pageCount: number;
  dpi?: number;
  quality?: number;
  reachedTarget: boolean;
  /** True only when the original PDF bytes are returned without rewriting. */
  originalUnchanged?: true;
}

export type PdfErrorCode = 'encrypted' | 'broken' | 'unsupported' | 'empty' | 'memory';

export class PdfCompressError extends Error {
  code: PdfErrorCode;
  constructor(code: PdfErrorCode, message: string) {
    super(message);
    this.name = 'PdfCompressError';
    this.code = code;
  }
}

const DPI_LADDER = [150, 120, 100, 85, 72, 60];
const Q_MAX = 0.92;
const Q_GOOD = 0.6;
const Q_MIN = 0.3;
/** Pixels of cached page bitmaps kept in memory between quality trials (about 4 bytes each). */
const CACHE_PIXEL_BUDGET = 36_000_000;
const MAX_SIDE_PX = 4096;
const A4 = { short: 595.28, long: 841.89 };

// ───────────────────────────────────────────── helpers

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Compression was cancelled.', 'AbortError');
}

type Kind = 'pdf' | 'jpeg' | 'png' | 'unknown';

function sniff(bytes: Uint8Array): Kind {
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 1024)));
  if (head.includes('%PDF-')) return 'pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  return 'unknown';
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) { reject(new PdfCompressError('memory', 'This browser could not encode the page. Try a smaller PDF.')); return; }
        blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
      },
      'image/jpeg',
      quality,
    );
  });
}

function toGrayscale(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(image, 0, 0);
}

function scaledCopy(source: HTMLCanvasElement, ratio: number): HTMLCanvasElement {
  if (ratio >= 0.999) return source;
  const copy = makeCanvas(source.width * ratio, source.height * ratio);
  const ctx = copy.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, copy.width, copy.height);
  return copy;
}

function freeCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

async function assemble(jpegs: Uint8Array[], sizes: PageSize[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < jpegs.length; i++) {
    const image = await doc.embedJpg(jpegs[i]);
    const page = doc.addPage([sizes[i].width, sizes[i].height]);
    page.drawImage(image, { x: 0, y: 0, width: sizes[i].width, height: sizes[i].height });
  }
  return doc.save({ useObjectStreams: true, addDefaultPage: false });
}

/** Adds an unused, uncompressed stream so the file reaches `minBytes`. Viewers ignore it. */
async function padToMinimum(bytes: Uint8Array, minBytes: number): Promise<Uint8Array> {
  if (bytes.length >= minBytes) return bytes;
  let current = bytes;
  let fill = minBytes - bytes.length;
  for (let attempt = 0; attempt < 4 && current.length < minBytes; attempt++) {
    const trial = await PDFDocument.load(bytes, { updateMetadata: false });
    trial.context.register(trial.context.stream(new Uint8Array(fill)));
    current = await trial.save({ useObjectStreams: true });
    fill += minBytes - current.length;
  }
  return current;
}

// ───────────────────────────────────────────── page sources

interface PageSize { width: number; height: number }

interface PageSource {
  count: number;
  sizes: PageSize[];
  /** Draws page `index` onto a white canvas at roughly `dpi` (never larger than MAX_SIDE_PX). */
  render(index: number, dpi: number): Promise<HTMLCanvasElement>;
  dispose(): void;
}

function renderScale(size: PageSize, dpi: number) {
  return Math.min(dpi / 72, MAX_SIDE_PX / Math.max(size.width, size.height));
}

async function pdfSource(bytes: Uint8Array): Promise<PageSource> {
  let opened;
  try {
    opened = await openPdf(bytes.slice());
  } catch (error) {
    if ((error as { code?: string })?.code === 'password') {
      throw new PdfCompressError('encrypted', 'This PDF is password protected. Remove the password in your PDF viewer, then try again.');
    }
    throw new PdfCompressError('broken', 'This PDF could not be read. It may be damaged. Try opening and re-saving it in another PDF viewer.');
  }
  const doc = opened.doc;
  if (doc.numPages < 1) throw new PdfCompressError('empty', 'This PDF has no pages.');
  const sizes: PageSize[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const view = page.getViewport({ scale: 1 });
    sizes.push({ width: view.width, height: view.height });
    page.cleanup();
  }
  return {
    count: doc.numPages,
    sizes,
    async render(index, dpi) {
      const page = await doc.getPage(index + 1);
      const viewport = page.getViewport({ scale: renderScale(sizes[index], dpi) });
      const canvas = makeCanvas(viewport.width, viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new PdfCompressError('memory', 'This browser ran out of memory for the page image.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        throw new PdfCompressError('broken', `Page ${index + 1} could not be drawn. The PDF may be damaged.`);
      }
      page.cleanup();
      return canvas;
    },
    dispose() { opened.destroy(); },
  };
}

async function imageSource(blob: Blob): Promise<PageSource> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new PdfCompressError('broken', 'This image could not be opened.');
  }
  // Fit the picture on an A4 page that follows its orientation, without stretching it.
  const landscape = bitmap.width > bitmap.height;
  const box = landscape ? { width: A4.long, height: A4.short } : { width: A4.short, height: A4.long };
  const fit = Math.min(box.width / bitmap.width, box.height / bitmap.height);
  const size = { width: bitmap.width * fit, height: bitmap.height * fit };
  return {
    count: 1,
    sizes: [size],
    async render(_index, dpi) {
      const scale = Math.min(renderScale(size, dpi), bitmap.width / size.width);
      const canvas = makeCanvas(size.width * scale, size.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new PdfCompressError('memory', 'This browser ran out of memory for the image.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    },
    dispose() { bitmap.close(); },
  };
}

// ───────────────────────────────────────────── rasterize and search

interface Attempt { bytes: Uint8Array; dpi: number; quality: number }

async function rasterizeToTarget(
  source: PageSource,
  opts: CompressPdfOptions,
  report: (p: number) => void,
): Promise<{ best: Attempt | null; smallest: Attempt }> {
  const { targetBytes, grayscale, signal } = opts;
  const n = source.count;
  const prepare = async (index: number, dpi: number) => {
    const canvas = await source.render(index, dpi);
    if (grayscale) toGrayscale(canvas);
    return canvas;
  };

  // 1. Estimate with a few sample pages: render once at the top resolution and shrink for the others.
  const sampleIdx = Array.from(new Set([0, Math.floor((n - 1) / 2), n - 1]));
  const samples: HTMLCanvasElement[] = [];
  for (const index of sampleIdx) {
    throwIfAborted(signal);
    samples.push(await prepare(index, DPI_LADDER[0]));
    await tick();
  }
  const estimates: number[] = [];
  for (const dpi of DPI_LADDER) {
    let total = 0;
    for (let s = 0; s < samples.length; s++) {
      const ratio = Math.min(1, renderScale(source.sizes[sampleIdx[s]], dpi) / renderScale(source.sizes[sampleIdx[s]], DPI_LADDER[0]));
      const canvas = scaledCopy(samples[s], ratio);
      total += (await canvasToJpeg(canvas, Q_GOOD)).length;
      if (canvas !== samples[s]) freeCanvas(canvas);
    }
    estimates.push((total / samples.length) * n);
    throwIfAborted(signal);
    await tick();
  }
  samples.forEach(freeCanvas);
  report(0.2);

  // Start at the sharpest resolution whose estimate at good quality fits; else the smallest one.
  let startRung = estimates.findIndex((e) => e <= targetBytes * 1.05);
  if (startRung < 0) startRung = DPI_LADDER.length - 1;

  const track: { smallest: Attempt | null } = { smallest: null };
  let evaluations = 0;
  const maxEvaluations = Math.max(8, (DPI_LADDER.length - startRung) * 8);

  for (let rung = startRung; rung < DPI_LADDER.length; rung++) {
    const dpi = DPI_LADDER[rung];
    // Render every page once at this resolution; keep the bitmaps if they fit the memory budget.
    let pixels = 0;
    for (let i = 0; i < n; i++) {
      const s = renderScale(source.sizes[i], dpi);
      pixels += source.sizes[i].width * s * source.sizes[i].height * s;
    }
    const cached: Array<HTMLCanvasElement | null> = pixels <= CACHE_PIXEL_BUDGET ? new Array(n).fill(null) : [];
    const keep = cached.length > 0;

    const evaluate = async (quality: number): Promise<Attempt> => {
      const jpegs: Uint8Array[] = [];
      for (let i = 0; i < n; i++) {
        throwIfAborted(signal);
        const canvas = keep ? (cached[i] ??= await prepare(i, dpi)) : await prepare(i, dpi);
        jpegs.push(await canvasToJpeg(canvas, quality));
        if (!keep) freeCanvas(canvas);
        evaluations++;
        report(0.2 + 0.75 * Math.min(0.98, evaluations / (maxEvaluations * n)));
        await tick();
      }
      const bytes = await assemble(jpegs, source.sizes);
      const attempt = { bytes, dpi, quality };
      if (!track.smallest || bytes.length < track.smallest.bytes.length) track.smallest = attempt;
      return attempt;
    };

    try {
      const top = await evaluate(Q_MAX);
      if (top.bytes.length <= targetBytes) return { best: top, smallest: track.smallest! };
      const floor = await evaluate(Q_MIN);
      if (floor.bytes.length > targetBytes) continue; // even the lowest quality is too big: try a lower resolution
      let lo = Q_MIN;
      let hi = Q_MAX;
      let best = floor;
      // Prefer a sharper page over a crisper JPEG: below Q_GOOD, try the next resolution first.
      while (hi - lo > (keep ? 0.012 : 0.03)) {
        const mid = (lo + hi) / 2;
        const attempt = await evaluate(mid);
        if (attempt.bytes.length <= targetBytes) { best = attempt; lo = mid; } else { hi = mid; }
      }
      // A lower resolution at better quality looks clearer than a sharp but blocky page.
      if (best.quality < Q_GOOD && rung < DPI_LADDER.length - 1 && estimates[rung + 1] <= targetBytes) continue;
      cached.forEach((c) => c && freeCanvas(c));
      return { best, smallest: track.smallest! };
    } finally {
      cached.forEach((c) => c && freeCanvas(c));
    }
  }
  return { best: null, smallest: track.smallest! };
}

// ───────────────────────────────────────────── lossless path

async function loadForLossless(bytes: Uint8Array): Promise<PDFDocument> {
  let source: PDFDocument;
  try {
    source = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    if (/encrypt/i.test(message)) {
      throw new PdfCompressError('encrypted', 'This PDF is password protected. Remove the password in your PDF viewer, then try again.');
    }
    throw error;
  }
  const pageCount = source.getPageCount();
  if (pageCount < 1) throw new PdfCompressError('empty', 'This PDF has no pages.');
  return source;
}

async function losslessResave(source: PDFDocument): Promise<Uint8Array> {
  try {
    // Copy only the pages (and what they use) into a fresh file: drops unused objects, metadata and attachments.
    const out = await PDFDocument.create({ updateMetadata: false });
    const pages = await out.copyPages(source, source.getPageIndices());
    pages.forEach((page) => out.addPage(page));
    return await out.save({ useObjectStreams: true, addDefaultPage: false });
  } catch {
    source.setTitle('');
    source.setAuthor('');
    source.setSubject('');
    source.setKeywords([]);
    source.setCreator('');
    source.setProducer('');
    return source.save({ useObjectStreams: true });
  }
}

// ───────────────────────────────────────────── public API

/**
 * Shrinks a PDF (or a JPG/PNG photo of a document) to at most `targetBytes`.
 * A readable, non-empty PDF already in range is returned unchanged. Otherwise first tries a lossless re-save. If that is not small enough, pages are redrawn as JPEG
 * images, searching resolution and quality for the sharpest result that still fits.
 */
export async function compressPdfToTarget(file: Blob, opts: CompressPdfOptions): Promise<CompressPdfResult> {
  const { targetBytes, minBytes, signal } = opts;
  const report = (p: number) => opts.onProgress?.(Math.max(0, Math.min(1, p)));
  if (!Number.isFinite(targetBytes) || targetBytes < 1024) {
    throw new PdfCompressError('unsupported', 'Choose a target of at least 1 KB.');
  }
  report(0);
  const input = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);
  const kind = sniff(input);
  if (kind === 'unknown') throw new PdfCompressError('unsupported', 'Choose a PDF, JPG or PNG file.');

  const finish = async (
    bytes: Uint8Array,
    result: Omit<CompressPdfResult, 'blob' | 'bytes'>,
  ): Promise<CompressPdfResult> => {
    let out = bytes;
    if (minBytes && out.length < minBytes && out.length <= targetBytes) {
      const padded = await padToMinimum(out, minBytes);
      if (padded.length <= targetBytes) out = padded;
    }
    report(1);
    return { ...result, blob: new Blob([out as BlobPart], { type: 'application/pdf' }), bytes: out.length };
  };

  let pageCount = 1;
  if (kind === 'pdf') {
    let lossless: { bytes: Uint8Array; pageCount: number } | null = null;
    try {
      const source = await loadForLossless(input);
      const pages = source.getPageCount();
      throwIfAborted(signal);
      if (input.length <= targetBytes && (!minBytes || input.length >= minBytes)) {
        return finish(input, { mode: 'lossless', pageCount: pages, reachedTarget: true, originalUnchanged: true });
      }
      lossless = { bytes: await losslessResave(source), pageCount: pages };
    } catch (error) {
      if (error instanceof PdfCompressError || (error as Error)?.name === 'AbortError') throw error;
      // pdf-lib could not parse it; pdf.js is more forgiving, so try the rasterizing path.
    }
    report(0.05);
    throwIfAborted(signal);
    if (lossless) {
      pageCount = lossless.pageCount;
      const smallest = lossless.bytes.length < input.length ? lossless.bytes : input;
      if (smallest.length <= targetBytes) {
        return finish(smallest, { mode: 'lossless', pageCount, reachedTarget: true });
      }
    }
  }

  const source = kind === 'pdf' ? await pdfSource(input) : await imageSource(file);
  try {
    pageCount = source.count;
    const { best, smallest } = await rasterizeToTarget(source, opts, report);
    const chosen = best ?? smallest;
    return finish(chosen.bytes, {
      mode: 'rasterized',
      pageCount,
      dpi: chosen.dpi,
      quality: Math.round(chosen.quality * 100) / 100,
      reachedTarget: Boolean(best),
    });
  } finally {
    source.dispose();
  }
}
