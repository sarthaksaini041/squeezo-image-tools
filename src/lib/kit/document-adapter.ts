/**
 * The one place the Kit builder compresses documents. PDFs go through the real engine in
 * src/lib/pdf/compress.ts; a picture becomes a one-page PDF first. Both are loaded only when used.
 */
import type { CompressPdfOptions, CompressPdfResult } from '@/lib/pdf/compress';

export type { CompressPdfOptions, CompressPdfResult };

async function isPdf(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === '%PDF-';
}

export async function compressPdfToTarget(file: Blob, opts: CompressPdfOptions): Promise<CompressPdfResult> {
  if (await isPdf(file)) {
    const m = await import('@/lib/pdf/compress');
    return m.compressPdfToTarget(file, opts);
  }
  const m = await import('./picture-to-pdf');
  return m.pictureToPdf(file, opts);
}
