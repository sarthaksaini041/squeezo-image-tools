import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Lazy loader for pdf.js. The library is large, so it is imported only when a PDF is
 * actually opened. The legacy build is used so older Android browsers still work.
 * The worker, fonts, CMaps and image decoders are copied to /pdfjs/ at build time
 * (scripts/copy-pdf-runtime.mjs) so everything is served from our own origin.
 */
const BASE = '/pdfjs/';

type PdfjsModule = typeof import('pdfjs-dist');
let loading: Promise<PdfjsModule> | null = null;

export function loadPdfjs(): Promise<PdfjsModule> {
  loading ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((mod) => {
    mod.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.mjs`;
    return mod as PdfjsModule;
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

export type PdfPasswordError = Error & { code: 'password' };

/** Opens a PDF from bytes. pdf.js takes ownership of the array, so pass a copy. */
export async function openPdf(data: Uint8Array): Promise<{ doc: PDFDocumentProxy; destroy: () => void }> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    cMapUrl: `${BASE}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${BASE}standard_fonts/`,
    wasmUrl: `${BASE}wasm/`,
  });
  try {
    return { doc: await task.promise, destroy: () => { void task.destroy(); } };
  } catch (error) {
    const name = (error as { name?: string })?.name;
    if (name === 'PasswordException') {
      const err = new Error('This PDF is password protected.') as PdfPasswordError;
      err.code = 'password';
      throw err;
    }
    throw error;
  }
}

export interface PageText {
  page: number;
  text: string;
}

/** Reads the text of the given pages (1-based). Lines are rebuilt from item positions. */
export async function extractPageTexts(
  doc: PDFDocumentProxy,
  pages: number[],
  onProgress?: (done: number, total: number) => void,
): Promise<PageText[]> {
  const out: PageText[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = await doc.getPage(pages[i]);
    const content = await page.getTextContent();
    const lines: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue;
      const x = item.transform[4];
      const y = item.transform[5];
      const height = item.height || 10;
      let line = lines.find((l) => Math.abs(l.y - y) < height * 0.5);
      if (!line) { line = { y, parts: [] }; lines.push(line); }
      line.parts.push({ x, str: item.str });
    }
    lines.sort((a, b) => b.y - a.y);
    const text = lines
      .map((l) => l.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
    out.push({ page: pages[i], text });
    page.cleanup();
    onProgress?.(i + 1, pages.length);
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}

const PAGE_HINT = /photograph|photo\b|signature|thumb|\bkb\b|kilobyte|pixels?|\bdpi\b|upload/i;

/** Pages that mention photo, signature, thumb or KB limits, for the "find pages for me" option. */
export function pagesMentioningUploadRules(texts: PageText[]): number[] {
  return texts.filter((t) => /\bkb\b|kilobyte/i.test(t.text) && PAGE_HINT.test(t.text)).map((t) => t.page);
}
