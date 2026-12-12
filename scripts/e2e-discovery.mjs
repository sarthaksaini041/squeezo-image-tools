import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:4321';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 } });
  await page.goto('/tools/', { waitUntil: 'networkidle' });
  const routes = () => page.locator('.tool-card').evaluateAll(links => links.map(link => link.pathname).sort());
  const directory = await routes();
  assert.equal(new Set(directory).size, directory.length);
  assert.ok(directory.length >= 32);
  await page.goto('/', { waitUntil: 'networkidle' });
  assert.deepEqual(await routes(), directory);
  const input = page.getByRole('searchbox', {name:'Search tools'});
  for (const [query, slug] of [
    ['Make my photo less than 50 KB','compress-image-to-kb'],
    ['Resize a signature for an exam','signature-resizer'],
    ['Convert my iPhone photo to JPG','heic-to-jpg'],
    ['Make a passport photo','passport-photo-maker'],
    ['Reduce a PDF to 200 KB','compress-pdf-to-kb'],
    ['Remove the white background','remove-image-background'],
    ['Create a transparent logo','remove-image-background'],
    ['compresor','jpg-compressor'],
  ]) {
    await input.fill(query);
    await page.waitForFunction(slug => document.querySelector('.tool-card')?.pathname === '/tools/' + slug + '/', slug);
  }
  await input.fill('');
  await page.getByRole('button', {name:'Favorite Crop Image',exact:true}).click();
  await page.reload({waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Favorites',exact:true}).click();
  await page.waitForFunction(() => document.querySelectorAll('.tool-card').length === 1);
  assert.deepEqual(await routes(), ['/tools/crop-image/']);
  console.log('Directory parity, search and favorites passed');
  await page.getByText('Offline tools',{exact:true}).click();
  await page.getByRole('button',{name:'Save offline pack'}).click();
  await page.getByRole('button',{name:'Remove offline pack'}).waitFor();
  await page.context().setOffline(true);
  await page.goto('/tools/jpg-to-webp/', {waitUntil:'networkidle'});
  await page.getByTestId('file-input').setInputFiles('scripts/fixtures/meeting-room.jpg');
  const [download] = await Promise.all([page.waitForEvent('download'),page.getByTestId('download-single-btn').click()]);
  assert.equal((await sharp(await download.path()).metadata()).format,'webp');
  const urls = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(key => key.startsWith('squeezo-offline-')));
    return (await cache.keys()).map(req => req.url);
  });
  assert.ok(urls.length && urls.every(url => url.startsWith(locationOrigin()) && !/meeting-room|\?|\.onnx/.test(url)));
  function locationOrigin() { return new URL(baseURL).origin + '/'; }
  await page.getByText('Offline tools',{exact:true}).click();
  await page.getByRole('button',{name:'Remove offline pack'}).click();
  await page.getByRole('button',{name:'Save offline pack'}).waitFor();
  console.log('Offline WebP download, cache privacy and removal passed');
} finally {
  await browser.close();
}
