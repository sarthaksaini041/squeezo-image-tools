// Run against a locally served production export. JSON lines on stdout, failure if output is wrong.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4310/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname), 'Use a local build for this benchmark');
const folder = await fs.mkdtemp(join(tmpdir(), 'squeezo-benchmark-'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
const browserSession = await browser.newBrowserCDPSession();
const log = value => console.log(JSON.stringify(value));

// Linux proportional set size includes decoded image buffers outside the JS heap.
// This measures all processes in this browser, excluding the server and the harness.
async function memoryMiB() {
  if (process.platform !== 'linux') return null;
  const { processInfo } = await browserSession.send('SystemInfo.getProcessInfo');
  const samples = await Promise.all(processInfo.map(async ({ id }) => {
    const raw = await fs.readFile('/proc/' + id + '/smaps_rollup', 'utf8').catch(() => '');
    return Number(raw.match(/^Pss:\s+(\d+)/m)?.[1] || 0);
  }));
  return Math.round(samples.reduce((sum, n) => sum + n, 0) / 1024) || null;
}

async function psnr(input, output) {
  const rgb = file => sharp(file).removeAlpha().raw().toBuffer();
  const [a, b] = await Promise.all([rgb(input), rgb(output)]);
  assert.equal(a.length, b.length);
  let error = 0;
  for (let i = 0; i < a.length; i++) error += (a[i] - b[i]) ** 2;
  return +(10 * Math.log10(255 ** 2 * a.length / error)).toFixed(2);
}

async function run(width, height, count) {
  const input = await sharp('scripts/fixtures/meeting-room.jpg').resize(width, height, {fit: 'fill'}).jpeg({quality: 91}).toBuffer();
  const files = [];
  for (let i = 0; i < count; i++) {
    const filename = join(folder, 'photo-' + i + '.jpg');
    await fs.writeFile(filename, input);
    files.push(filename);
  }
  const page = await browser.newPage();
  const external = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (['https:', 'http:'].includes(url.protocol) && (url.origin !== base.origin || request.method() !== 'GET')) external.push(url.origin);
  });
  await page.goto(new URL('/tools/jpg-to-webp/', base).href, {waitUntil: 'networkidle'});
  const pageSession = await page.context().newCDPSession(page);
  await pageSession.send('Emulation.setCPUThrottlingRate', {rate: Number(process.env.CPU_RATE || 1)});
  await page.evaluate(() => {
    window.tasks = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.tasks.push(entry.duration);
    }).observe({type: 'longtask'});
  });
  for (const pass of ['cold','warm']) {
    if (pass === 'warm') {
      await page.getByRole('button',{name:'Reset',exact:true}).click();
      await page.getByTestId('batch-item').first().waitFor({state:'detached'});
    }
    const initial = await memoryMiB();
    let peak = initial;
    let sampling = false;
    const poll = setInterval(async () => {
      if (sampling) return;
      sampling = true;
      const current = await memoryMiB().catch(() => null);
      if (current) peak = Math.max(peak || 0,current);
      sampling = false;
    }, 150);
    let elapsed;
    try {
      await page.evaluate(() => {window.tasks.length = 0;});
      const start = performance.now();
      await page.getByTestId('file-input').setInputFiles(files);
      await page.waitForFunction(n => document.querySelectorAll('[data-testid="download-single-btn"]').length === n, count, {timeout:120000});
      elapsed = performance.now() - start;
    } finally {
      clearInterval(poll);
    }
    const tasks = await page.evaluate(() => window.tasks);
    const [download] = await Promise.all([page.waitForEvent('download'),page.getByTestId('download-single-btn').first().click()]);
    const output = await fs.readFile(await download.path());
    const meta = await sharp(output).metadata();
    assert.deepEqual([meta.width, meta.height,meta.format], [width,height,'webp']);
    assert.deepEqual(external,[]);
    log({width,height,count,pass,ms:Math.round(elapsed),imagesPerSecond:+(count*1000/elapsed).toFixed(2),
      initialMiB:initial,peakMiB:peak,longTasks:tasks.length, longestMs:Math.max(0,...tasks),
      inputBytes:input.length,outputBytes:output.length,psnrDb:await psnr(input,output)});
  }
  if (count === 10) {
    await page.getByRole('button',{name:'Reset',exact:true}).click();
    await page.getByTestId('file-input').setInputFiles(files);
    const cancel = page.getByRole('button',{name:'Cancel',exact:true});
    await cancel.waitFor();
    const start = performance.now();
    await cancel.click();
    await page.getByText('Cancelled',{exact:true}).first().waitFor();
    assert.equal(await page.getByText(/Processing\.\.\.|^Queued$/).count(),0);
    log({cancelUiMs:Math.round(performance.now()-start)});
  }
  await page.close();
}

try {
  log({browser:browser.version(),cpuRate:Number(process.env.CPU_RATE || 1)});
  for (const args of [[1200, 834, 1],[2700, 1852, 1],[4000, 3000, 1],[8000, 6000, 1],[1200, 834, 10],[1200, 834, 50]]) {
    await run(...args);
  }
} finally {
  await browser.close();
  await fs.rm(folder, {recursive:true,force:true});
}
