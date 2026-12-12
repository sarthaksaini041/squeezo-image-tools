// Run with node_modules/.bin/tsx scripts/test-pdf-organizer.mjs
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import { runPdfJob } from '../src/lib/pdf/organize.ts';

async function fixture(widths, prepare = () => {}) {
  const doc = await PDFDocument.create();
  widths.forEach((width, i) => {
    const page = doc.addPage([width, 300]);
    page.drawText('Example ' + i, { x: 10, y: 20 });
    page.setRotation(degrees(i * 90));
  });
  prepare(doc);
  return new File([await doc.save()], 'document.pdf', { type: 'application/pdf' });
}

const files = [await fixture([100, 200, 300]), await fixture([400])];
const pages = [{ source: 0, index: 1, turn: 90 }, { source: 1, index: 0, turn: 0 }, { source: 0, index: 0, turn: 270 }];
assert.deepEqual((await runPdfJob({ action: 'inspect', files })).counts, [3,1]);
const combined = await runPdfJob({ action: 'join', files, pages });
const pdf = await PDFDocument.load(await combined.result.arrayBuffer());
assert.equal(pdf.getPageCount(), 3);
assert.deepEqual(pdf.getPages().map(p => [p.getWidth(), p.getRotation().angle]), [[200,180],[400,0],[100,270]]);
assert.ok(pdf.getPages().every(p => p.node.Contents()));
const split = await runPdfJob({ action: 'split', files, pages });
const zip = await JSZip.loadAsync(await split.result.arrayBuffer());
for (const [i, page] of pdf.getPages().entries()) {
  const data = await zip.file('page-' + (i+1) + '.pdf').async('uint8array');
  const single = await PDFDocument.load(data);
  assert.equal(single.getPageCount(), 1);
  assert.equal(single.getPage(0).getWidth(), page.getWidth());
  assert.equal(single.getPage(0).getRotation().angle, page.getRotation().angle);
}
for (const invalid of [[], [{ source: 0, index: 12, turn: 0 }], [{ source: 0, index: 0, turn: 45 }]]) {
  await assert.rejects(runPdfJob({ action:'join', files, pages: invalid }), /selection/);
}
const sig = await fixture([100], doc => doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0,10,20,30] })));
const field = await fixture([100], doc => doc.getForm().createTextField('example'));
const layer = await fixture([100], doc => doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({})));
for (const [file, pattern] of [[sig,/digital signature/],[field,/form fields/],[layer,/Layered/],[new File(['bad'], 'damaged.pdf'), /Cannot read/]]) {
  await assert.rejects(runPdfJob({ action:'inspect', files:[file] }), pattern);
}
console.log('PDF organizer tests passed for merge, extract, split, rotation, selection and document protection.');
