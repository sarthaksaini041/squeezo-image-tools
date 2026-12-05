/** Turns one picture (JPG/PNG/HEIC...) into a one-page PDF under the size limit. Loaded only when a picture is added as a document. */
import { compressRgbaToExactKb } from '../image-engine/compress-to-kb';
import { loadImageCanvas } from './load';
import type { CompressPdfOptions, CompressPdfResult } from '@/lib/pdf/compress';

/** A4 in PDF points; pictures are fitted inside it. */
const A4 = { width: 595.28, height: 841.89 };
const MAX_EDGE = 1800;
/** Headroom for the PDF structure around the embedded JPG. */
const PDF_OVERHEAD = 1500;

export async function pictureToPdf(file: Blob, opts: CompressPdfOptions): Promise<CompressPdfResult> {
  const { targetBytes, minBytes, grayscale, onProgress, signal } = opts;
  const abortIfNeeded = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  const { canvas } = await loadImageCanvas(file);
  abortIfNeeded();
  onProgress?.(0.3);

  const scale = Math.min(1, MAX_EDGE / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale));
  const h = Math.max(1, Math.round(canvas.height * scale));
  const flat = document.createElement('canvas');
  flat.width = w;
  flat.height = h;
  const ctx = flat.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, w, h);
  if (grayscale) {
    const data = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < data.data.length; i += 4) {
      const g = 0.299 * data.data[i] + 0.587 * data.data[i + 1] + 0.114 * data.data[i + 2];
      data.data[i] = data.data[i + 1] = data.data[i + 2] = g;
    }
    ctx.putImageData(data, 0, 0);
  }

  // Try the whole picture first; if even the lowest quality is too big, shrink it and try again.
  const { PDFDocument } = await import('pdf-lib');
  let width = w;
  let height = h;
  let source = flat;
  let best: CompressPdfResult | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    abortIfNeeded();
    onProgress?.(0.4 + attempt * 0.1);
    const rgba = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
    const jpg = await compressRgbaToExactKb(rgba, width, height, {
      targetMaxBytes: Math.max(1024, targetBytes - PDF_OVERHEAD),
      targetMinBytes: minBytes ? Math.max(0, minBytes - PDF_OVERHEAD) : undefined,
      outputFormat: 'jpeg',
      allowResize: false,
      allowAggressiveCompression: true,
      backgroundColor: '#ffffff',
      flattenTransparencyToJpeg: true,
    });
    const doc = await PDFDocument.create();
    const image = await doc.embedJpg(new Uint8Array(await jpg.blob.arrayBuffer()));
    const fit = Math.min(A4.width / width, A4.height / height);
    const pw = width * fit;
    const ph = height * fit;
    const page = doc.addPage([pw, ph]);
    page.drawImage(image, { x: 0, y: 0, width: pw, height: ph });
    const bytes = await doc.save();
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    best = {
      blob, bytes: blob.size, mode: 'rasterized', pageCount: 1,
      dpi: Math.round((width / (pw / 72))), quality: jpg.qualityUsed,
      reachedTarget: blob.size <= targetBytes && blob.size >= (minBytes ?? 0),
    };
    if (best.reachedTarget || blob.size < targetBytes) break;
    width = Math.max(120, Math.round(width * 0.75));
    height = Math.max(120, Math.round(height * 0.75));
    const next = document.createElement('canvas');
    next.width = width;
    next.height = height;
    const nctx = next.getContext('2d', { willReadFrequently: true })!;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(flat, 0, 0, width, height);
    source = next;
  }
  onProgress?.(1);
  return best as CompressPdfResult;
}
