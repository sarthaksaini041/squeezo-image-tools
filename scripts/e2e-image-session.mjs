// Run against a local Next dev server, or pass a static export origin via BASE_URL.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const base = process.env.BASE_URL || 'http://127.0.0.1:4321';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
const page = await browser.newPage({ viewport: { width: 320, height: 790 } });
const leaks = [];
page.on('request', request => {
  if ([request.url(), request.postData() ?? ''].some(value => value.includes('private-session-fixture'))) leaks.push(request.url());
});
const button = name => page.getByRole('button', { name, exact: true });
const dialog = page.getByRole('dialog');
const ready = async () => {
  await button('Continue').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
};
const send = async name => {
  await ready();
  await button('Continue').click();
  await dialog.getByRole('button', {name, exact: true}).click();
  await button('Image history').waitFor();
};
try {
  const fixture = await sharp({ create: {width: 160, height: 120, channels: 4, background: '#22778880'} }).png().toBuffer();
  await page.goto(base + '/tools/crop-image/', {waitUntil: 'networkidle'});
  await page.getByTestId('file-input').setInputFiles({name:'private-session-fixture.png', mimeType:'image/png', buffer:fixture});
  await button('1:1').click();
  await page.getByLabel('Output width in pixels').fill('72');
  await send('Rotate & flip');
  await page.waitForURL('**/tools/rotate-image/');
  await ready();
  await button('Image history').click();
  const [version] = await Promise.all([page.waitForEvent('download'), button('Download version').click()]);
  const edited = await readFile(await version.path());
  const meta = await sharp(edited).metadata();
  assert.equal(meta.format, 'png');
  assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [72,72,true]);
  await dialog.getByRole('button',{name:'Undo',exact:true}).click();
  await button('Open version').click();
  await ready();
  await button('Image history').click();
  const [raw] = await Promise.all([page.waitForEvent('download'), button('Download version').click()]);
  assert.deepEqual(await readFile(await raw.path()), fixture);
  await dialog.getByRole('button',{name:'Redo',exact:true}).click();
  await button('Open version').click();
  await send('Image Resizer');
  await page.waitForURL('**/tools/image-resizer/');
  await ready();
  await send('Crop Image');
  await page.waitForURL('**/tools/crop-image/');
  await ready();
  await button('Image history').click();
  assert.match(await dialog.innerText(), /4 of 4/);
  await button('Clear history').click();
  assert.equal(await button('Image history').count(),0);
  assert.equal(await page.getByTestId('crop-box').count(),1);
  await send('Image Resizer');
  await page.waitForURL('**/tools/image-resizer/');
  await ready();
  assert.equal(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]).includes('private-session-fixture')),false);
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await button('Image history').count(),0);
  assert.equal(await page.getByTestId('batch-item').count(),0);
  assert.deepEqual(leaks,[]);
  console.log('Image session mobile crop → rotate → resize → crop, downloads, undo, redo, clear and reload passed.');
} catch (error) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(0,900));
  throw error;
} finally {
  await browser.close();
}
