// Run against a local dev server or static export. No external test data required.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import JSZip from 'jszip';
import sharp from 'sharp';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(new URL('/tools/image-converter/', process.env.BASE_URL || 'http://127.0.0.1:4321/').href, { waitUntil: 'networkidle' });
  const button = name => page.getByRole('button', { name, exact: true });
  const download = async locator => {
    const [file] = await Promise.all([page.waitForEvent('download'), locator.click()]);
    return readFile(await file.path());
  };
  const png = await sharp({ create: { width: 1200, height: 600, channels: 4, background: { r: 0, g: 128, b: 0, alpha: 0.5 } } }).png().toBuffer();
  const input = page.getByTestId('file-input');
  const sample = { name: 'duplicate.png', mimeType: 'image/png', buffer: png };
  await input.setInputFiles([{ ...sample, buffer: Buffer.from('invalid') }]);
  await page.getByText(/corrupted image header/).first().waitFor();
  await input.setInputFiles([sample, sample]);
  const archive = await JSZip.loadAsync(await download(page.getByTestId('download-zip-btn')));
  assert.equal(Object.keys(archive.files).length, 2);
  for (const entry of Object.values(archive.files)) {
    const meta = await sharp(await entry.async('nodebuffer')).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height, meta.hasAlpha], ['webp', 1200, 600, true]);
  }
  await page.getByText('Responsive images for a website', { exact: true }).click();
  const pack = await JSZip.loadAsync(await download(button('Download responsive ZIP')));
  const html = await pack.file('images.txt').async('string');
  assert.equal(html.includes('duplicate'), false);
  for (const index of [1, 2]) {
    for (const width of [480, 960, 1200]) {
      const filename = `image-${index}-${width}.webp`;
      const meta = await sharp(await pack.file(filename).async('nodebuffer')).metadata();
      assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [width, width / 2, true]);
      assert.ok(html.includes(`${filename} ${width}w`));
    }
  }
  await page.getByText('Conversion settings & recipes', { exact: true }).click();
  await button('JPG').click();
  await page.getByLabel('Maximum width (px)').fill('240');
  assert.equal(await page.getByTestId('download-single-btn').count(), 0);
  await page.getByLabel(/Batch filename prefix/).fill('shop-product');
  await button('Save recipe locally').click();
  assert.ok(!await page.evaluate(() => localStorage.getItem('squeezo.converter.v1').includes('shop-product')));
  await button('Apply to 2 images').click();
  await page.getByTestId('download-zip-btn').waitFor();
  const renamed = await JSZip.loadAsync(await download(page.getByTestId('download-zip-btn')));
  assert.deepEqual(Object.keys(renamed.files).sort(), ['shop-product-1.jpg', 'shop-product-2.jpg']);
  const result = await download(page.getByTestId('download-single-btn').first());
  const meta = await sharp(result).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.hasAlpha], ['jpeg', 240, 120, false]);
  const rgb = await sharp(result).extract({ width: 1, height: 1, left: 0, top: 0 }).raw().toBuffer();
  assert.ok(rgb[0] > 110 && rgb[1] > 160 && rgb[2] > 110);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('Conversion settings & recipes', { exact: true }).click();
  await button('Use saved recipe').click();
  assert.equal(await button('JPG').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('Maximum width (px)').inputValue(), '240');
  await button('Delete recipe').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('squeezo.converter.v1')), null);
  await button('PNG').click();
  await input.setInputFiles('scripts/fixtures/meeting-room.heic');
  const converted = await download(page.getByTestId('download-single-btn'));
  assert.equal((await sharp(converted).metadata()).format, 'png');
  assert.deepEqual(errors, []);
  console.log('Batch image conversion, duplicate filenames, responsive ZIP, recipes, transparency and HEIC passed.');
} finally {
  await browser.close();
}
