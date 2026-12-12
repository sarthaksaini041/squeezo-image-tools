// Start the app locally, then run node scripts/e2e-pdf-organizer.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', headless: true });
try {
  const page = await browser.newPage({ viewport:{ width:320, height:780 } });
  page.on('pageerror', e => console.error(e.message));
  await page.goto((process.env.SITE_ORIGIN || process.env.BASE_URL || 'http://127.0.0.1:4321') + '/tools/organize-pdf/', { waitUntil: 'networkidle' });
  const input = page.getByTestId('file-input');
  const button = name => page.getByRole('button', { name, exact: true });
  const file = buffer => ({ name: 'example.pdf', mimeType:'application/pdf', buffer:Buffer.from(buffer) });
  await input.setInputFiles(file('damaged'));
  await page.getByText(/Cannot read this file/).waitFor();
  const doc = await PDFDocument.create();
  doc.addPage([300, 600]).drawText('Keep this page', { x: 10, y: 20 });
  doc.addPage([450, 600]);
  const doc2 = await PDFDocument.create();
  doc2.addPage([510, 600]);
  await input.setInputFiles([file(await doc.save()), file(await doc2.save())]);
  await button('Preview File 1 · Page 1').click();
  await page.getByRole('img', {name:'Preview of page 1'}).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await button('Rotate File 1 · Page 1').click();
  await button('Move File 1 · Page 1 later').click();
  await page.getByRole('checkbox', { name:'File 2 · Page 1' }).uncheck();
  const download = async name => {
    const [event] = await Promise.all([page.waitForEvent('download'), button('Download ' + name).click()]);
    return fs.readFile(await event.path());
  };
  await button('Create PDF').click();
  const joined = await PDFDocument.load(await download('PDF'));
  assert.deepEqual(joined.getPages().map(p => [p.getWidth(),p.getRotation().angle]), [[450,0],[300,90]]);
  await button('Separate PDFs (ZIP)').click();
  await button('Create ZIP').click();
  assert.equal(Object.keys((await JSZip.loadAsync(await download('ZIP'))).files).length, 2);
  await button('Reset').click();
  await button('Choose PDFs').waitFor();
  console.log('PDF organizer mobile browser checks passed.');
} finally {
  await browser.close();
}
