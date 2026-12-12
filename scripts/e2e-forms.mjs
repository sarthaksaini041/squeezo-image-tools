import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import JSZip from 'jszip';
import sharp from 'sharp';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ baseURL: process.env.BASE_URL || 'http://127.0.0.1:4321', viewport: { width: 360, height: 780 } });
  page.setDefaultTimeout(30_000);
  const errors = [];
  const requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() === 'POST') requests.push(r.url()); });
  await page.goto('/tools/form-notice-reader/', { waitUntil: 'networkidle', timeout: 90_000 });
  const text = page.locator('#nr-text');
  await text.fill('Signature: 140 x 60 pixels, JPG, 10 KB to 20 KB.');
  const read = page.getByRole('button', { name: 'Find the upload rules' });
  await read.click();
  await page.getByRole('heading', {name: 'What we found'}).waitFor();
  await text.fill('Signature: 140 x 60 pixels, JPG, 10 KB to 20 KB. Thumb impression: 240 x 240 pixels, JPG.');
  assert.equal(await page.getByRole('heading', {name: 'What we found'}).count(), 0);
  await read.click();
  await page.locator('.nr-build-top').click();
  const byId = key => page.getByTestId('kit-' + key);
  await byId('rules').waitFor();
  await byId('next-1').click();
  const sign = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" fill="white"/><path d="M50 90 Q130 175 170 40 T270 80 L340 40" stroke="black" stroke-width="9" fill="none"/></svg>')).png().toBuffer();
  await byId('input-signature').setInputFiles({name:'test.png', mimeType:'image/png', buffer:sign});
  await byId('facts-signature').waitFor();
  const blank = await sharp({create:{width:240,height:240,channels:3,background:'white'}}).png().toBuffer();
  await byId('input-thumb').setInputFiles({name:'blank.png',mimeType:'image/png',buffer:blank});
  await byId('facts-thumb').waitFor();
  await byId('next-2').click();
  const signature = byId('check-signature');
  await signature.getByText('Rename file').click();
  const name = signature.locator('input');
  for (const invalid of ['../photo','thumb','CON']) {
    await name.fill(invalid);
    assert(await byId('zip').isDisabled());
  }
  await name.fill('exam_signature');
  assert(await byId('zip').isEnabled());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const [download] = await Promise.all([page.waitForEvent('download'), byId('zip').click()]);
  const archive = await JSZip.loadAsync(await readFile(await download.path()));
  assert.deepEqual(Object.keys(archive.files), ['exam_signature.jpg']);
  const jpg = await archive.file('exam_signature.jpg').async('nodebuffer');
  const metadata = await sharp(jpg).metadata();
  assert.deepEqual([metadata.width,metadata.height,metadata.format],[140,60,'jpeg']);
  assert(jpg.length >= 10240 && jpg.length <= 20000);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log('Notice handoff, private processing, mobile layout, custom names, failed-file exclusion, ZIP and JPEG properties passed.');
} finally {
  await browser.close();
}
