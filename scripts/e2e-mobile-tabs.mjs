// Run against the production export. Next.js disables prefetch in development.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
try {
  const page = await browser.newPage({
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:4321',
    viewport: { width: 390, height: 812 }, isMobile: true, hasTouch: true,
  });
  page.setDefaultTimeout(8000);
  const nav = page.locator('.mobile-tabbar');
  const tab = name => nav.getByRole('link', { name, exact: true });
  const current = async name => {
    await tab(name).and(page.locator('[aria-current="page"]')).waitFor();
    assert.equal(await nav.locator('.is-active').count(), 1);
  };
  const requested = new Set();
  page.on('request', request => requested.add(new URL(request.url()).pathname));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/tools/images/index.txt*', async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'load' });
  await current('Home');
  await page.waitForTimeout(1200);
  assert.ok(requested.has('/tools/images/index.txt'), 'Images should preload before the first tap');
  await tab('Images').tap();
  await tab('Images').locator('[data-pending]').waitFor({timeout:1000});
  assert.equal(await tab('Images').locator('svg').evaluate(el => getComputedStyle(el.parentElement).backgroundColor), 'rgb(245, 197, 24)');
  release();
  await current('Images');
  await page.getByRole('heading', {level:1, name:'Image tools',exact:true}).waitFor();
  assert.equal(await page.locator('.tool-card[href*="pdf"]').count(), 0);
  await page.locator('.tool-card[href="/tools/image-converter/"]').tap();
  await page.waitForURL('**/tools/image-converter/');
  await current('Images');
  await page.goBack();
  await current('Images');
  await page.reload({waitUntil:'networkidle'});
  await current('Images');
  for (const name of ['All tools','Images','Compress','Forms','Home']) {
    const start = Date.now();
    await tab(name).tap();
    await current(name);
    console.log(name, Date.now() - start, 'ms including Playwright tap');
  }
  for (const width of [320,360,390,430]) {
    await page.setViewportSize({width,height:800});
    assert.ok(await nav.evaluate(el=>el.scrollWidth <= innerWidth));
  }
  console.log('Mobile tab preloading, pending feedback, active state, history and size checks passed');
} finally { await browser.close(); }
