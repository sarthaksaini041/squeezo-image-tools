// Run against a local static export, with a fresh browser context for every route.
import { chromium } from 'playwright-core';
import { readdir, mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4321/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const dest = process.env.AUDIT_DIR || 'test-results/audit';
await mkdir(dest, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
const records = [];
try {
  const paths = await readdir(process.env.OUT_DIR || 'out', {recursive: true});
  for (const path of paths.filter(p => p.endsWith('index.html'))) {
    const route = '/' + path.slice(0, -10);
    const page = await browser.newPage({ viewport: {width:390, height:844} });
    await page.addInitScript(() => {
      window.shifts = 0;
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.shifts += e.value;
      }).observe({type:'layout-shift',buffered:true});
      new PerformanceObserver(list => {
        window.lcp = list.getEntries().at(-1).startTime;
      }).observe({type:'largest-contentful-paint', buffered:true});
    });
    const record = {route, js:0, css:0, errors:[], overflow:[], models:[]};
    const pending = [];
    page.on('pageerror', error => record.errors.push(error.message));
    page.on('response', response => {
      const ext = new URL(response.url()).pathname.split('.').pop();
      if (['js','css'].includes(ext)) pending.push(response.body().then(body => record[ext] += gzipSync(body).length));
      if (['wasm','onnx'].includes(ext)) record.models.push(response.url());
    });
    const response = await page.goto(new URL(route, base).href,{waitUntil:'networkidle'});
    assert.equal(response.status(), 200, route);
    await Promise.all(pending);
    Object.assign(record, await page.evaluate(() => ({
      lcp:window.lcp, cls:window.shifts, heap:performance.memory.usedJSHeapSize,
      h1:document.querySelectorAll('h1').length, title:document.title,
      canonical:document.querySelector('link[rel=canonical]')?.href,
    })));
    for (const width of [390,320,360,375,430,768,1024,1440,1920]) {
      await page.setViewportSize({width,height:844});
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) record.overflow.push(width);
      if ([390,1440].includes(width)) {
        const name = route.slice(1).replaceAll('/','-') || 'home-';
        await page.screenshot({path:dest + '/' + name + width + '.png'});
      }
    }
    records.push(record);
    await page.close();
  }
  await writeFile(dest + '/pages.json',JSON.stringify(records,null,2));
  assert.ok(records.length);
  assert.deepEqual(records.filter(r => r.errors.length || r.overflow.length || r.h1 !== 1), []);
  assert.deepEqual(records.find(r => r.route === '/').models, []);
  console.log(records.length, 'routes passed at nine widths');
} finally {
  await browser.close();
}
