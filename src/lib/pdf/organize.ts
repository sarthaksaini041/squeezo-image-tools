import { degrees, PDFDict, PDFDocument, PDFName, type PDFPage } from 'pdf-lib';

export type PageChoice = { source: number; index: number; turn: number };
export type PdfJob =
  | { files: File[]; action: 'inspect' }
  | { files: File[]; action: 'join' | 'split'; pages: PageChoice[] };

export type PdfReply = { counts: number[] } | { result: Blob } | { error: string };

export class OrganizerError extends Error {}

const name = PDFName.of;

async function readDocument(file: File): Promise<PDFDocument> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
  } catch (error) {
    if (error instanceof Error && /encrypt/i.test(error.message)) {
      throw new OrganizerError('This PDF is password protected. Choose an unprotected copy.');
    }
    throw new OrganizerError('Cannot read this file. Choose a valid, undamaged PDF.');
  }
  if (doc.catalog.has(name('Perms')) || doc.catalog.has(name('AcroForm'))) {
    throw new OrganizerError('This document has form fields or signature settings. Keep the original and choose a plain PDF.');
  }
  if (doc.catalog.has(name('OCProperties')) || doc.catalog.has(name('Collection'))) {
    throw new OrganizerError('Layered PDFs and portfolios may change appearance. Choose a plain PDF.');
  }
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.has(name('ByteRange')) || object.get(name('Type')) === name('Sig') || object.get(name('FT')) === name('Sig')) {
      throw new OrganizerError('Possible digital signature detected. Use the original file to preserve the signature.');
    }
  }
  if (!doc.getPageCount()) throw new OrganizerError('This document has no pages.');
  for (const page of doc.getPages()) {
    // An annotation can reference a destination page outside the selection.
    // Drop links explicitly and refuse forms, comments and other visible markup.
    const annotations = page.node.Annots();
    if (annotations) {
      for (let i = 0; i < annotations.size(); i++) {
        const annotation = annotations.lookup(i, PDFDict);
        if (annotation.get(name('Subtype')) !== name('Link')) {
          throw new OrganizerError('This PDF contains annotations or interactive fields that could be lost. Choose a plain PDF.');
        }
      }
    }
    page.node.delete(name('Annots'));
    page.node.delete(name('AA'));
  }
  return doc;
}

function checkSelection(doc: PDFDocument, index: number) {
  if (index >= doc.getPageCount()) throw new OrganizerError('Check your selection and choose a valid page.');
}

async function copyPages(doc: PDFDocument, output: PDFDocument, picks: PageChoice[]) {
  for (const { index } of picks) checkSelection(doc, index);
  const copies = await output.copyPages(doc, picks.map(p => p.index));
  for (const [i, page] of copies.entries()) {
    const { turn } = picks[i];
    if (turn) page.setRotation(degrees((page.getRotation().angle + turn) % 360));
  }
  return copies;
}

export async function runPdfJob(job: PdfJob): Promise<PdfReply> {
  if (job.action === 'inspect') {
    const counts: number[] = [];
    for (const file of job.files) counts.push((await readDocument(file)).getPageCount());
    return { counts };
  }

  const { pages, files } = job;
  if (!pages.length || pages.some(p => !Number.isInteger(p.index) || !Number.isInteger(p.source) || !files[p.source] ||
    p.index < 0 || ![0,90,180,270].includes(p.turn))) {
    throw new OrganizerError('Check your selection and choose at least one valid page.');
  }

  // Keep only one parsed source at a time and avoid opening deselected files.
  const groups = new Map<number, number[]>();
  pages.forEach(({ source }, position) => {
    if (!groups.has(source)) groups.set(source, []);
    groups.get(source)!.push(position);
  });
  if (job.action === 'join') {
    const output = await PDFDocument.create({ updateMetadata: false });
    const ordered = new Array<PDFPage>(pages.length);
    for (const [source, positions] of groups) {
      // Copy once per source to reuse shared fonts and images across its pages.
      const doc = await readDocument(files[source]);
      const copies = await copyPages(doc, output, positions.map(i => pages[i]));
      positions.forEach((position, i) => { ordered[position] = copies[i]; });
    }
    for (const page of ordered) output.addPage(page);
    const bytes = await output.save({ addDefaultPage: false });
    return { result: new Blob([bytes as BlobPart], { type: 'application/pdf' }) };
  }

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const parts = new Array<Uint8Array>(pages.length);
  let total = 0;
  for (const [source, positions] of groups) {
    const doc = await readDocument(files[source]);
    for (const position of positions) {
      const output = await PDFDocument.create({ updateMetadata: false });
      const [page] = await copyPages(doc, output, [pages[position]]);
      output.addPage(page);
      parts[position] = await output.save({ addDefaultPage: false });
      // Splitting can duplicate a large shared embedded resource in every file.
      total += parts[position].length;
      if (total > 100 * 1024 * 1024) throw new OrganizerError('Separate PDFs exceed 100 MiB. Select fewer pages or combine them in one PDF.');
    }
  }
  parts.forEach((bytes, position) => {
    zip.file('page-' + String(position + 1).padStart(String(pages.length).length, '0') + '.pdf', bytes);
  });
  return { result: await zip.generateAsync({ type: 'blob', compression: 'STORE' }) };
}
