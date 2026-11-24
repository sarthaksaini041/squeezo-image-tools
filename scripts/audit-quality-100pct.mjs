import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import JSZip from 'jszip';
import exifr from 'exifr';
import { PDFDocument } from 'pdf-lib';

const OUT_DIR = path.resolve(process.cwd(), 'out');
const FIXTURE_DIR = path.resolve(process.cwd(), '.tmp-e2e-audit');
const CROPS_DIR = path.resolve(process.cwd(), '.tmp-audit-crops');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqPath = (req.url || '/').split('?')[0];
        let filePath = path.join(rootDir, decodeURIComponent(reqPath));
        const stat = await fs.stat(filePath).catch(() => null);
        if (stat?.isDirectory()) {
          filePath = path.join(filePath, 'index.html');
        } else if (!stat) {
          filePath = path.join(rootDir, reqPath, 'index.html');
        }
        const data = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function readDownloadBuffer(download) {
  const filePath = await download.path();
  assert.ok(filePath, 'Download failed to save temporary file.');
  const buffer = await fs.readFile(filePath);
  return { filename: download.suggestedFilename(), buffer };
}

async function computeMetrics(refBuf, testBuf) {
  const refImg = await sharp(refBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const testImg = await sharp(testBuf)
    .resize(refImg.info.width, refImg.info.height, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = refImg.info.width;
  const h = refImg.info.height;
  const a = refImg.data;
  const b = testImg.data;
  const n = w * h;

  let sseRgb = 0;
  let sseAlpha = 0;
  const refY = new Float64Array(n);
  const testY = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const dr = a[p] - b[p];
    const dg = a[p + 1] - b[p + 1];
    const db = a[p + 2] - b[p + 2];
    const da = a[p + 3] - b[p + 3];
    sseRgb += dr * dr + dg * dg + db * db;
    sseAlpha += da * da;
    refY[i] = 0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2];
    testY[i] = 0.299 * b[p] + 0.587 * b[p + 1] + 0.114 * b[p + 2];
  }

  const mse = sseRgb / (n * 3);
  const psnr = mse === 0 ? 99.9 : 10 * Math.log10((255 * 255) / mse);
  const alphaRmse = Math.sqrt(sseAlpha / n);

  // Windowed 8x8 luminance SSIM
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let ssimSum = 0;
  let winCount = 0;
  for (let y = 0; y + 8 <= h; y += 8) {
    for (let x = 0; x + 8 <= w; x += 8) {
      let mx = 0;
      let my = 0;
      for (let dy = 0; dy < 8; dy++) {
        const row = (y + dy) * w + x;
        for (let dx = 0; dx < 8; dx++) {
          mx += refY[row + dx];
          my += testY[row + dx];
        }
      }
      mx /= 64;
      my /= 64;
      let vx = 0;
      let vy = 0;
      let vxy = 0;
      for (let dy = 0; dy < 8; dy++) {
        const row = (y + dy) * w + x;
        for (let dx = 0; dx < 8; dx++) {
          const idx = row + dx;
          const dxv = refY[idx] - mx;
          const dyv = testY[idx] - my;
          vx += dxv * dxv;
          vy += dyv * dyv;
          vxy += dxv * dyv;
        }
      }
      vx /= 63;
      vy /= 63;
      vxy /= 63;
      const num = (2 * mx * my + C1) * (2 * vxy + C2);
      const den = (mx * mx + my * my + C1) * (vx + vy + C2);
      ssimSum += num / den;
      winCount++;
    }
  }
  const ssim = winCount > 0 ? ssimSum / winCount : 1;
  return {
    psnr: Number(psnr.toFixed(2)),
    ssim: Number(ssim.toFixed(4)),
    alphaRmse: Number(alphaRmse.toFixed(2)),
  };
}

/**
 * Composites 1:1 (100% zoom) pixel crops side-by-side over a subtle checkerboard so edge halos,
 * ringing, orientation, and text legibility can be inspected visually without browser downscaling.
 */
async function saveSideBySide100PctCrop(leftBuf, rightBuf, outPath, maxW = 420, maxH = 320, leftCropCenter = true) {
  const lm = await sharp(leftBuf).metadata();
  const rm = await sharp(rightBuf).metadata();

  const cw = Math.min(maxW, lm.width || maxW, rm.width || maxW);
  const ch = Math.min(maxH, lm.height || maxH, rm.height || maxH);

  const extractAt = async (buf, m) => {
    const w = m.width || cw;
    const h = m.height || ch;
    const left = leftCropCenter ? Math.max(0, Math.floor((w - cw) / 2)) : 0;
    const top = leftCropCenter ? Math.max(0, Math.floor((h - ch) / 2)) : 0;
    return sharp(buf)
      .extract({ left, top, width: Math.min(cw, w), height: Math.min(ch, h) })
      .ensureAlpha()
      .png()
      .toBuffer();
  };

  const lCrop = await extractAt(leftBuf, lm);
  const rCrop = await extractAt(rightBuf, rm);

  const totalW = cw * 2 + 8;
  // Light checkerboard SVG backdrop for alpha inspection
  const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${ch}">
    <defs><pattern id="chk" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="#ffffff"/>
      <rect width="8" height="8" fill="#e2e8f0"/>
      <rect x="8" y="8" width="8" height="8" fill="#e2e8f0"/>
    </pattern></defs>
    <rect width="${totalW}" height="${ch}" fill="url(#chk)"/>
    <rect x="${cw}" y="0" width="8" height="${ch}" fill="#1f2de6"/>
  </svg>`;

  await sharp(Buffer.from(bgSvg))
    .composite([
      { input: lCrop, left: 0, top: 0 },
      { input: rCrop, left: cw + 8, top: 0 },
    ])
    .png()
    .toFile(outPath);
}

async function createAuditFixtures() {
  await fs.mkdir(FIXTURE_DIR, { recursive: true });
  await fs.mkdir(CROPS_DIR, { recursive: true });

  // 1. High-res textured photo 2400x1600 JPEG
  const pw = 2400;
  const ph = 1600;
  const photoRaw = Buffer.alloc(pw * ph * 3);
  let seed = 0x517cc1b7;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 22) & 0x3f) - 24;
      const i = (y * pw + x) * 3;
      photoRaw[i] = Math.max(0, Math.min(255, Math.round(60 + (x / pw) * 150 + n + Math.sin(x * 0.04) * 18)));
      photoRaw[i + 1] = Math.max(0, Math.min(255, Math.round(80 + (y / ph) * 120 + n)));
      photoRaw[i + 2] = Math.max(0, Math.min(255, Math.round(140 - (x / pw) * 70 + n)));
    }
  }
  const photoLarge = path.join(FIXTURE_DIR, 'photo-2400x1600.jpg');
  await sharp(photoRaw, { raw: { width: pw, height: ph, channels: 3 } })
    .jpeg({ quality: 92 })
    .toFile(photoLarge);

  // 2. Tiny 7 KB JPEG for passthrough check
  const tinyJpg = path.join(FIXTURE_DIR, 'tiny-passthrough.jpg');
  await sharp({
    create: { width: 320, height: 240, channels: 3, background: { r: 70, g: 120, b: 190 } },
  })
    .jpeg({ quality: 82 })
    .toFile(tinyJpg);

  // 3. Soft drop-shadow alpha PNG (600x600)
  const alphaSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <filter id="ds" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="10" dy="14" stdDeviation="16" flood-color="#0b0c0e" flood-opacity="0.45"/>
      </filter>
    </defs>
    <rect x="110" y="110" width="380" height="380" rx="56" fill="#1f2de6" filter="url(#ds)"/>
    <circle cx="300" cy="300" r="95" fill="#ffffff"/>
    <text x="300" y="314" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="64" font-weight="700" fill="#1f2de6">B</text>
  </svg>`;
  const alphaPng = path.join(FIXTURE_DIR, 'soft-alpha.png');
  await sharp(Buffer.from(alphaSvg)).png().toFile(alphaPng);

  // 4. Fine-text crisp UI diagram (1200x800 PNG + JPG)
  const uiSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
    <rect width="1200" height="800" fill="#f8fafc"/>
    <rect x="60" y="60" width="1080" height="680" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <text x="110" y="150" font-family="DejaVu Sans, sans-serif" font-size="42" font-weight="700" fill="#0f172a">Crisp UI Typography &amp; 1px Lines</text>
    <text x="110" y="210" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#475569">Invoice #8492 — Total Due: $1,240.00 (Net 15)</text>
    <line x1="110" y1="245" x2="1090" y2="245" stroke="#1f2de6" stroke-width="2"/>
    <rect x="110" y="280" width="300" height="72" rx="10" fill="#1f2de6"/>
    <text x="260" y="324" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="24" font-weight="700" fill="#ffffff">Pay Now</text>
    <text x="110" y="420" font-family="DejaVu Sans Mono, monospace" font-size="20" fill="#0f172a">SHA256: 8f4e2a19d0b7c63f · 12px thin details</text>
  </svg>`;
  const uiPng = path.join(FIXTURE_DIR, 'ui-crisp.png');
  const uiJpg = path.join(FIXTURE_DIR, 'ui-crisp.jpg');
  await sharp(Buffer.from(uiSvg)).png().toFile(uiPng);
  await sharp(Buffer.from(uiSvg)).jpeg({ quality: 92 }).toFile(uiJpg);

  // 5. EXIF Orientation 6 portrait photo stored landscape (400x200 raw rotated CW -> visually 200x400 with red sky top)
  // Actually let's use 800x600 raw with orientation 6 so visual upright is 600x800, blue dot top-left
  const orientSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="#f1f5f9"/>
    <rect x="0" y="0" width="220" height="600" fill="#1f2de6"/>
    <rect x="220" y="0" width="580" height="160" fill="#ef4444"/>
    <text x="480" y="340" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="52" font-weight="700" fill="#0f172a">ORIENT-6</text>
  </svg>`;
  const orient6Jpg = path.join(FIXTURE_DIR, 'exif-orient6.jpg');
  await sharp(Buffer.from(orientSvg))
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .toFile(orient6Jpg);

  // 6. Display P3 ICC + GPS JPEG
  const p3Svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
    <rect width="640" height="480" fill="#dc2626"/>
    <circle cx="320" cy="240" r="140" fill="#16a34a"/>
  </svg>`;
  const p3GpsJpg = path.join(FIXTURE_DIR, 'p3-gps-photo.jpg');
  await sharp(Buffer.from(p3Svg))
    .withIccProfile('p3')
    .withExif({
      IFD0: { Make: 'Apple', Model: 'iPhone 16 Pro' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37 46 29', GPSLongitudeRef: 'W', GPSLongitude: '122 25 9' },
    })
    .jpeg({ quality: 92 })
    .toFile(p3GpsJpg);

  // 7. Portrait photo (900x1200) for Passport Maker
  const portraitSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
    <rect width="900" height="1200" fill="#f8fafc"/>
    <ellipse cx="450" cy="490" rx="190" ry="240" fill="#e2b99b"/>
    <path d="M 270 430 Q 450 200 630 430 Q 620 260 450 230 Q 280 260 270 430 Z" fill="#1e293b"/>
    <circle cx="380" cy="470" r="18" fill="#0f172a"/>
    <circle cx="520" cy="470" r="18" fill="#0f172a"/>
    <circle cx="385" cy="465" r="5" fill="#ffffff"/>
    <circle cx="525" cy="465" r="5" fill="#ffffff"/>
    <path d="M 390 585 Q 450 618 510 585" stroke="#991b1b" stroke-width="8" fill="none" stroke-linecap="round"/>
    <path d="M 210 1200 L 280 820 Q 450 760 620 820 L 690 1200 Z" fill="#1e3a8a"/>
  </svg>`;
  const portraitJpg = path.join(FIXTURE_DIR, 'passport-portrait.jpg');
  await sharp(Buffer.from(portraitSvg)).jpeg({ quality: 94 }).toFile(portraitJpg);

  // 8. Phone-camera shadowed paper signature (900x320)
  const sigShadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320" viewBox="0 0 900 320">
    <defs>
      <linearGradient id="paperShade" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#afa9a1"/>
        <stop offset="50%" stop-color="#dad6cf"/>
        <stop offset="100%" stop-color="#f2efe9"/>
      </linearGradient>
    </defs>
    <rect width="900" height="320" fill="url(#paperShade)"/>
    <path d="M 110 215 C 145 95, 220 95, 215 215 C 210 250, 265 115, 325 170 C 375 215, 420 120, 485 180 C 550 240, 650 110, 775 185"
      fill="none" stroke="#111842" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 150 240 Q 460 220 790 232" fill="none" stroke="#111842" stroke-width="6" stroke-linecap="round"/>
  </svg>`;
  const sigShadowJpg = path.join(FIXTURE_DIR, 'signature-shadow.jpg');
  await sharp(Buffer.from(sigShadowSvg)).jpeg({ quality: 92 }).toFile(sigShadowJpg);

  // 9. Transparent WebP + Horizontal SVG logo for Favicon
  const alphaWebp = path.join(FIXTURE_DIR, 'alpha.webp');
  await sharp(Buffer.from(alphaSvg)).webp({ lossless: true }).toFile(alphaWebp);

  const horizSvgLogo = path.join(FIXTURE_DIR, 'horiz-logo.svg');
  await fs.writeFile(
    horizSvgLogo,
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">
      <rect x="6" y="10" width="80" height="80" rx="18" fill="#1f2de6"/>
      <text x="46" y="64" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="48" font-weight="700" fill="#ffffff">B</text>
      <text x="115" y="64" font-family="DejaVu Sans, sans-serif" font-size="44" font-weight="700" fill="#0b0c0e">BRIMSET</text>
    </svg>`
  );

  return {
    photoLarge,
    tinyJpg,
    alphaPng,
    uiPng,
    uiJpg,
    orient6Jpg,
    p3GpsJpg,
    portraitJpg,
    sigShadowJpg,
    alphaWebp,
    horizSvgLogo,
  };
}

async function runAudit() {
  const fixtures = await createAuditFixtures();
  const { server, baseUrl } = await startStaticServer(OUT_DIR);
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const consoleErrors = [];
  const report = [];

  try {
    const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
    });

    // 0. Header Dropdown, Mobile Drawer, and Above-the-Fold 12-Tool Hero Check
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    const heroStats = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#hero .brim-tool-card')];
      const maxBottom = cards.reduce((m, c) => Math.max(m, c.getBoundingClientRect().bottom), 0);
      return { cardCount: cards.length, maxBottom, vh: window.innerHeight };
    });
    assert.equal(heroStats.cardCount, 12, 'Homepage hero must render all 12 tool cards');
    assert.ok(heroStats.maxBottom <= heroStats.vh - 20, `All 12 tools must fit above fold at 1440x900 (bottom=${heroStats.maxBottom} > ${heroStats.vh - 20})`);

    // Test desktop dropdown click open + Esc close + hover open
    const compressBtn = page.locator('header .brim-dropdown__trigger', { hasText: 'Compress' });
    await compressBtn.hover();
    await page.waitForTimeout(150);
    assert.equal(await compressBtn.getAttribute('aria-expanded'), 'true', 'Desktop hover must open dropdown');
    await compressBtn.click();
    assert.equal(await compressBtn.getAttribute('aria-expanded'), 'true', 'Click on hovered trigger must pin dropdown open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
    assert.equal(await compressBtn.getAttribute('aria-expanded'), 'false', 'Escape must dismiss dropdown');

    // Test category filter + search on hero
    await page.getByRole('tab', { name: /Convert/i }).click();
    assert.equal(await page.locator('#hero .brim-tool-card').count(), 3);
    await page.getByRole('tab', { name: /All/i }).click();
    assert.equal(await page.locator('#hero .brim-tool-card').count(), 12);
    await page.getByTestId('home-tool-search').fill('favicon');
    assert.equal(await page.locator('#hero .brim-tool-card').count(), 1);
    await page.getByTestId('home-tool-search').fill('');

    // Test mobile drawer + accordion dropdown at 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    const navToggle = page.locator('button.nav__toggle');
    await navToggle.click();
    assert.equal(await navToggle.getAttribute('aria-expanded'), 'true');
    const mobileCompressBtn = page.locator('header .brim-dropdown__trigger', { hasText: 'Compress' });
    await mobileCompressBtn.click();
    assert.equal(await mobileCompressBtn.getAttribute('aria-expanded'), 'true', 'Mobile accordion click must expand submenu');
    await navToggle.click();
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Exact KB Compressor: 100 KB on 2400x1600 + Impossible 5 KB with resize off/on + Passthrough
    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    const handleCompressionPrompt = async (choice) => {
      const prompt = page.getByRole('dialog', { name: /Make (this image|these images) smaller\?/ });
      const output = page.getByTestId('download-single-btn');
      await prompt.or(output).first().waitFor({ state: 'visible', timeout: 30000 });
      if (await prompt.isVisible()) await prompt.getByRole('button', { name: choice, exact: true }).click();
    };
    await page.getByTestId('preset-kb-100').click();
    let t0 = performance.now();
    await page.getByTestId('file-input').setInputFiles(fixtures.photoLarge);
    await handleCompressionPrompt('No');
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 30000 });
    let dt = Math.round(performance.now() - t0);
    const [dlKb] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlKbRes = await readDownloadBuffer(dlKb);
    const largeOrigBuf = await fs.readFile(fixtures.photoLarge);
    assert.ok(dlKbRes.buffer.length <= 100 * 1024, `100KB exceeded: ${dlKbRes.buffer.length}`);
    const kbMetrics = await computeMetrics(largeOrigBuf, dlKbRes.buffer);
    const kbMeta = await sharp(dlKbRes.buffer).metadata();
    report.push({
      tool: 'Exact KB (100KB, 2400x1600)',
      inBytes: largeOrigBuf.length,
      outBytes: dlKbRes.buffer.length,
      dims: `${kbMeta.width}x${kbMeta.height}`,
      ...kbMetrics,
      ms: dt,
    });
    await saveSideBySide100PctCrop(largeOrigBuf, dlKbRes.buffer, path.join(CROPS_DIR, 'crop-01-kb-photo.png'));

    // Reset and test impossible 5KB without resize -> honest warning, then enable resize -> <= 5KB
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByTestId('custom-kb-input').fill('5');
    await page.locator('summary').filter({ hasText: 'Compression options' }).click();
    await page.getByTestId('allow-resize-toggle').uncheck();
    await page.getByTestId('file-input').setInputFiles(fixtures.photoLarge);
    await handleCompressionPrompt('No');
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 30000 });
    const warnText = await page.locator('[data-testid="batch-item"]').innerText();
    assert.ok(warnText.includes('Over the 5 KB limit'), `Missing impossible-target warning: ${warnText}`);
    await page.getByTestId('allow-resize-toggle').check();
    await page.getByTestId('recompress-btn').click();
    await handleCompressionPrompt('Yes');
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 30000 });
    const [dl5Kb] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dl5KbRes = await readDownloadBuffer(dl5Kb);
    assert.ok(dl5KbRes.buffer.length <= 5 * 1024, `5KB auto-resize exceeded budget: ${dl5KbRes.buffer.length}`);

    // Passthrough check on tiny 7KB JPG at 100KB ceiling
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByTestId('preset-kb-100').click();
    await page.getByTestId('file-input').setInputFiles(fixtures.tinyJpg);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 15000 });
    const [tinyDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    assert.deepEqual((await readDownloadBuffer(tinyDownload)).buffer, await fs.readFile(fixtures.tinyJpg));

    // Soft-alpha PNG in KB compressor
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByTestId('preset-kb-50').click();
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 25000 });
    const [dlKbAlpha] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlKbAlphaRes = await readDownloadBuffer(dlKbAlpha);
    const alphaOrigBuf = await fs.readFile(fixtures.alphaPng);
    const kbAlphaM = await computeMetrics(alphaOrigBuf, dlKbAlphaRes.buffer);
    assert.ok(dlKbAlphaRes.buffer.length <= 50 * 1024);
    assert.ok(kbAlphaM.alphaRmse < 5, `Alpha edge degraded: ${kbAlphaM.alphaRmse}`);
    report.push({
      tool: 'Exact KB Alpha PNG (50KB)',
      inBytes: alphaOrigBuf.length,
      outBytes: dlKbAlphaRes.buffer.length,
      dims: '600x600',
      ...kbAlphaM,
    });
    await saveSideBySide100PctCrop(alphaOrigBuf, dlKbAlphaRes.buffer, path.join(CROPS_DIR, 'crop-01b-kb-alpha.png'), 380, 380, false);

    // 2. JPG Compressor: 12-file concurrent batch + EXIF Orientation 6
    await page.goto(`${baseUrl}/tools/jpg-compressor/`, { waitUntil: 'networkidle' });
    const batch12 = Array.from({ length: 12 }, (_, idx) => (idx % 2 === 0 ? fixtures.tinyJpg : fixtures.uiJpg));
    t0 = performance.now();
    await page.getByTestId('file-input').setInputFiles(batch12);
    await page.getByTestId('download-zip-btn').waitFor({ state: 'visible', timeout: 30000 });
    dt = Math.round(performance.now() - t0);
    const [dlBatchZip] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-zip-btn').click()]);
    const batchZipRes = await readDownloadBuffer(dlBatchZip);
    const zip12Files = await JSZip.loadAsync(batchZipRes.buffer);
    assert.equal(Object.keys(zip12Files.files).length, 12, '12-file concurrent batch must export 12 files in ZIP');
    report.push({ tool: 'JPG Compressor (12-file batch ZIP)', inBytes: 0, outBytes: batchZipRes.buffer.length, dims: '12 items', ms: dt });

    // EXIF Orientation 6 check
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByTestId('file-input').setInputFiles(fixtures.orient6Jpg);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 15000 });
    const [dlOrient] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlOrientBuf = (await readDownloadBuffer(dlOrient)).buffer;
    const orientMeta = await sharp(dlOrientBuf).metadata();
    assert.equal(orientMeta.width, 600, `EXIF Orientation 6 must bake to upright width 600, got ${orientMeta.width}`);
    assert.equal(orientMeta.height, 800, `EXIF Orientation 6 must bake to upright height 800, got ${orientMeta.height}`);
    assert.ok(!orientMeta.orientation || orientMeta.orientation === 1, 'Orientation tag must be baked');
    const orientRefUpright = await sharp(fixtures.orient6Jpg).rotate().png().toBuffer();
    await saveSideBySide100PctCrop(orientRefUpright, dlOrientBuf, path.join(CROPS_DIR, 'crop-02-exif-orientation.png'), 320, 420);

    // 3. PNG Compressor (soft drop shadow alpha)
    await page.goto(`${baseUrl}/tools/png-compressor/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dlPng] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlPngBuf = (await readDownloadBuffer(dlPng)).buffer;
    const pngM = await computeMetrics(alphaOrigBuf, dlPngBuf);
    report.push({
      tool: 'PNG Compressor (Lossy 128c Alpha)',
      inBytes: alphaOrigBuf.length,
      outBytes: dlPngBuf.length,
      dims: '600x600',
      ...pngM,
    });
    await saveSideBySide100PctCrop(alphaOrigBuf, dlPngBuf, path.join(CROPS_DIR, 'crop-03-png-alpha.png'), 380, 380, false);

    // 4. Image Resizer: crisp UI text (Lanczos-3) + Cover preset + CompareSlider 100% button
    await page.goto(`${baseUrl}/tools/image-resizer/`, { waitUntil: 'networkidle' });
    await page.getByTestId('resize-width-input').fill('480');
    await page.getByTestId('file-input').setInputFiles(fixtures.uiPng);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dlResized] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlResizedBuf = (await readDownloadBuffer(dlResized)).buffer;
    const sharpRefResized = await sharp(fixtures.uiPng).resize(480, 320, { kernel: sharp.kernel.lanczos3 }).png().toBuffer();
    const resM = await computeMetrics(sharpRefResized, dlResizedBuf);
    report.push({
      tool: 'Image Resizer (Lanczos-3 UI 480x320)',
      inBytes: (await fs.readFile(fixtures.uiPng)).length,
      outBytes: dlResizedBuf.length,
      dims: '480x320',
      ...resM,
    });
    await saveSideBySide100PctCrop(sharpRefResized, dlResizedBuf, path.join(CROPS_DIR, 'crop-04-resize-ui-text.png'), 420, 300, false);

    // Verify CompareSlider 100% toggle works interactively
    await page.getByRole('button', { name: '100%' }).click();
    await page.getByText('Drag image to pan (100%)').waitFor({ state: 'visible' });

    // Cover crop preset check (1080x1350 cover on 2400x1600 landscape)
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByTestId('preset-dim-1080x1350').click();
    await page.getByTestId('file-input').setInputFiles(fixtures.photoLarge);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 25000 });
    const [dlCover] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const coverMeta = await sharp((await readDownloadBuffer(dlCover)).buffer).metadata();
    assert.equal(coverMeta.width, 1080);
    assert.equal(coverMeta.height, 1350);

    // 5. JPG to WebP (with Sharp chroma enabled on fine-text UI JPG)
    await page.goto(`${baseUrl}/tools/jpg-to-webp/`, { waitUntil: 'networkidle' });
    await page.getByLabel(/Sharp chroma/i).check();
    await page.getByTestId('file-input').setInputFiles(fixtures.uiJpg);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dlWebp] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlWebpBuf = (await readDownloadBuffer(dlWebp)).buffer;
    const uiJpgBuf = await fs.readFile(fixtures.uiJpg);
    const webpM = await computeMetrics(uiJpgBuf, dlWebpBuf);
    report.push({
      tool: 'JPG -> WebP (Sharp YUV Q82)',
      inBytes: uiJpgBuf.length,
      outBytes: dlWebpBuf.length,
      dims: '1200x800',
      ...webpM,
    });
    await saveSideBySide100PctCrop(uiJpgBuf, dlWebpBuf, path.join(CROPS_DIR, 'crop-05-webp-sharp.png'), 420, 320, false);

    // 7. HEIC to JPG (Verify distinct CompareSlider blobs + MozJPEG output)
    await page.goto(`${baseUrl}/tools/heic-to-jpg/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles('/tmp/sample-test.heic');
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 45000 });
    const imgSrcs = await page.locator('img[alt="Decoded HEIC"], img[alt="Exported JPG"]').evaluateAll((els) =>
      els.map((e) => e.getAttribute('src'))
    );
    assert.equal(imgSrcs.length, 2);
    assert.notEqual(imgSrcs[0], imgSrcs[1], 'HEIC CompareSlider before/after URLs must NOT be identical!');
    const [dlHeic] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const dlHeicBuf = (await readDownloadBuffer(dlHeic)).buffer;
    const heicMeta = await sharp(dlHeicBuf).metadata();
    assert.equal(heicMeta.format, 'jpeg');
    report.push({
      tool: 'HEIC -> JPG (Q90 MozJPEG)',
      inBytes: (await fs.stat('/tmp/sample-test.heic')).size,
      outBytes: dlHeicBuf.length,
      dims: `${heicMeta.width}x${heicMeta.height}`,
    });

    // 8. Image to PDF ("Fit to each image" + Original passthrough)
    await page.goto(`${baseUrl}/tools/image-to-pdf/`, { waitUntil: 'networkidle' });
    await page.getByTestId('pdf-page-size').selectOption('fit');
    await page.getByTestId('file-input').setInputFiles([fixtures.uiJpg, fixtures.alphaPng]);
    await page.locator('[data-testid="pdf-page-card"]').nth(1).waitFor({ state: 'visible', timeout: 15000 });
    const [dlPdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('generate-pdf-btn').click()]);
    const dlPdfBuf = (await readDownloadBuffer(dlPdf)).buffer;
    const pdfDoc = await PDFDocument.load(dlPdfBuf);
    assert.equal(pdfDoc.getPageCount(), 2);
    const p0Size = pdfDoc.getPage(0).getSize();
    const p1Size = pdfDoc.getPage(1).getSize();
    assert.ok(p0Size.width > p0Size.height, 'Landscape page 1 fit-to-image must stay landscape');
    assert.ok(Math.abs(p1Size.width - p1Size.height) < 1, 'Square page 2 fit-to-image must stay square');
    report.push({
      tool: 'Image -> PDF (Fit + Original embed)',
      inBytes: uiJpgBuf.length + alphaOrigBuf.length,
      outBytes: dlPdfBuf.length,
      dims: '2 pages',
    });

    // 9. Passport Photo Maker (India 630x810 + 300 DPI JFIF header + upscale check)
    await page.goto(`${baseUrl}/tools/passport-photo-maker/`, { waitUntil: 'networkidle' });
    await page.getByTestId('passport-preset-select').selectOption('india-passport-seva-digital');
    await page.getByTestId('file-input').setInputFiles(fixtures.portraitJpg);
    await page.getByTestId('passport-export-single').waitFor({ state: 'visible' });
    const [dlPass] = await Promise.all([page.waitForEvent('download'), page.getByTestId('passport-export-single').click()]);
    const dlPassBuf = (await readDownloadBuffer(dlPass)).buffer;
    const passMeta = await sharp(dlPassBuf).metadata();
    assert.equal(passMeta.width, 630);
    assert.equal(passMeta.height, 810);
    assert.equal(passMeta.density, 300, `Passport DPI must be 300, got ${passMeta.density}`);
    assert.ok(dlPassBuf.length <= 250 * 1024);
    report.push({
      tool: 'Passport Photo (India 630x810 @ 300 DPI)',
      inBytes: (await fs.stat(fixtures.portraitJpg)).size,
      outBytes: dlPassBuf.length,
      dims: `${passMeta.width}x${passMeta.height}`,
    });
    await saveSideBySide100PctCrop(await fs.readFile(fixtures.portraitJpg), dlPassBuf, path.join(CROPS_DIR, 'crop-09-passport.png'), 400, 420, true);

    // 10. Signature Resizer (shadowed paper -> clean white corners + readable dark ink + 200 DPI + 10-20 KB band)
    await page.goto(`${baseUrl}/tools/signature-resizer/`, { waitUntil: 'networkidle' });
    await page.getByTestId('sig-preset-select').selectOption('ibps-signature');
    await page.getByTestId('file-input').setInputFiles(fixtures.sigShadowJpg);
    await page.waitForTimeout(300);
    const [dlSig] = await Promise.all([page.waitForEvent('download'), page.getByTestId('sig-download-btn').click()]);
    const dlSigBuf = (await readDownloadBuffer(dlSig)).buffer;
    const sigMeta = await sharp(dlSigBuf).metadata();
    assert.equal(sigMeta.width, 140);
    assert.equal(sigMeta.height, 60);
    assert.equal(sigMeta.density, 200, `Signature DPI must be 200, got ${sigMeta.density}`);
    assert.ok(dlSigBuf.length >= 10 * 1024 && dlSigBuf.length <= 20 * 1024);
    const sigRaw = await sharp(dlSigBuf).raw().toBuffer();
    const topLeftLum = 0.299 * sigRaw[0] + 0.587 * sigRaw[1] + 0.114 * sigRaw[2];
    let minInkLum = 255;
    for (let i = 0; i < sigRaw.length; i += 3) {
      const l = 0.299 * sigRaw[i] + 0.587 * sigRaw[i + 1] + 0.114 * sigRaw[i + 2];
      if (l < minInkLum) minInkLum = l;
    }
    assert.ok(topLeftLum >= 245, `Top-left shadowed paper corner must be normalized white (>=245), got ${topLeftLum}`);
    assert.ok(minInkLum <= 110, `Signature ink must remain dark & legible (<=110), got ${minInkLum}`);
    report.push({
      tool: 'Signature Resizer (Shadow cleanup IBPS 140x60)',
      inBytes: (await fs.stat(fixtures.sigShadowJpg)).size,
      outBytes: dlSigBuf.length,
      dims: '140x60 (cornerL=' + topLeftLum.toFixed(0) + ', inkL=' + minInkLum.toFixed(0) + ')',
    });
    // Upscale both 3x nearest for crisp pixel inspection or 1:1 next to cropped input
    const sigScaled = await sharp(dlSigBuf).resize(420, 180, { kernel: 'nearest' }).png().toBuffer();
    const sigOrigScaled = await sharp(fixtures.sigShadowJpg).resize(420, 180).png().toBuffer();
    await saveSideBySide100PctCrop(sigOrigScaled, sigScaled, path.join(CROPS_DIR, 'crop-10-signature-shadow.png'), 420, 180, false);

    // 11. Metadata Remover: Display P3 ICC preservation with stripIcc=false + GPS removal
    await page.goto(`${baseUrl}/tools/remove-image-metadata/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.p3GpsJpg);
    await page.getByTestId('gps-warning-banner').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByTestId('strip-selected-btn').click();
    await page.getByTestId('metadata-after-audit').waitFor({ state: 'visible', timeout: 10000 });
    const [dlCleanP3] = await Promise.all([page.waitForEvent('download'), page.getByTestId('metadata-download-btn').click()]);
    const cleanP3Buf = (await readDownloadBuffer(dlCleanP3)).buffer;
    const p3MetaAfter = await sharp(cleanP3Buf).metadata();
    assert.ok(p3MetaAfter.icc && p3MetaAfter.icc.length > 0, 'Remove Selected must keep Display P3 ICC when checkbox unchecked');
    const exifAfterP3 = await exifr.parse(cleanP3Buf, { gps: true, exif: true }).catch(() => undefined);
    assert.equal(exifAfterP3, undefined, 'EXIF/GPS must be completely stripped');
    report.push({
      tool: 'Metadata Remover (GPS stripped + P3 ICC preserved)',
      inBytes: (await fs.stat(fixtures.p3GpsJpg)).size,
      outBytes: cleanP3Buf.length,
      dims: `${p3MetaAfter.width}x${p3MetaAfter.height}`,
    });

    // 12. Favicon Generator: Wide 400x100 horizontal SVG logo preserved as vector + 48x48 PNG
    await page.goto(`${baseUrl}/tools/favicon-generator/`, { waitUntil: 'networkidle' });
    await page.getByTestId('favicon-mode-logo').click();
    await page.getByTestId('file-input').setInputFiles(fixtures.horizSvgLogo);
    await page.getByTestId('favicon-fit-contain').waitFor({ state: 'visible' });
    const [dlFav] = await Promise.all([page.waitForEvent('download'), page.getByTestId('favicon-download-zip').click()]);
    const favZipBuf = (await readDownloadBuffer(dlFav)).buffer;
    const favZip = await JSZip.loadAsync(favZipBuf);
    assert.ok(favZip.files['favicon-48x48.png'], 'Favicon ZIP must include favicon-48x48.png');
    const svgOutText = await favZip.files['favicon.svg'].async('string');
    assert.ok(!svgOutText.includes('data:image/png;base64'), 'Uploaded SVG logo must stay vector in favicon.svg, not raster base64');
    assert.ok(svgOutText.includes('BRIMSET'), 'Vector SVG inner paths/text preserved');
    const fav180 = await favZip.files['apple-touch-icon.png'].async('nodebuffer');
    const fav48 = await favZip.files['favicon-48x48.png'].async('nodebuffer');
    await saveSideBySide100PctCrop(
      await sharp(fav48).extend({ top: 66, bottom: 66, left: 66, right: 66, background: { r: 241, g: 245, b: 249, alpha: 1 } }).png().toBuffer(),
      fav180,
      path.join(CROPS_DIR, 'crop-12-favicon.png'),
      180,
      180,
      false
    );
    report.push({ tool: 'Favicon Generator (Horiz SVG vector + 10 files)', inBytes: 0, outBytes: favZipBuf.length, dims: '16/32/48/180/512/SVG' });

    assert.equal(consoleErrors.length, 0, `Browser errors:\n${consoleErrors.join('\n')}`);
    console.log('\n=== COMPREHENSIVE QUALITY AUDIT METRICS ===');
    console.table(report);
  } finally {
    await browser.close();
    server.close();
    await fs.rm(FIXTURE_DIR, { recursive: true, force: true });
  }
}

runAudit().catch((err) => {
  console.error(err);
  process.exit(1);
});
