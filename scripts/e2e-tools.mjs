import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { inflateSync } from 'node:zlib';
import JSZip from 'jszip';
import exifr from 'exifr';
import { PDFDocument, PDFRawStream } from 'pdf-lib';

const phoneWidth = Number(process.env.E2E_PHONE_WIDTH) || 0;
const OUT_DIR = path.resolve(process.env.OUT_DIR || 'out');
const FIXTURE_DIR = path.resolve(process.cwd(), '.tmp-e2e');
const vercelConfig = JSON.parse(await fs.readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const siteHeaders = Object.fromEntries(
  vercelConfig.headers.find(({ source }) => source === '/(.*)').headers.map(({ key, value }) => [key, value])
);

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
        res.writeHead(200, { ...siteHeaders, 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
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

async function createFixtures() {
  await fs.mkdir(FIXTURE_DIR, { recursive: true });

  // 1. Noisy 1600x1200 JPEG (~800KB-1.2MB) that genuinely stresses exact KB compression
  const w = 1600;
  const h = 1200;
  const noiseBuf = Buffer.alloc(w * h * 3);
  let seed = 0x9e3779b9;
  for (let i = 0; i < noiseBuf.length; i += 3) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = (seed >>> 20) & 0xff;
    noiseBuf[i] = Math.min(255, ((i / 3) % 256) ^ (n & 63));
    noiseBuf[i + 1] = Math.min(255, n);
    noiseBuf[i + 2] = Math.min(255, 180 - (n >> 2));
  }
  const largeJpg = path.join(FIXTURE_DIR, 'large-photo.jpg');
  await sharp(noiseBuf, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 92 })
    .toFile(largeJpg);

  // 2. Small 100x100 JPEG for upscaling guard test
  const smallJpg = path.join(FIXTURE_DIR, 'small-100x100.jpg');
  await sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 40, g: 120, b: 200 } },
  })
    .jpeg({ quality: 90 })
    .toFile(smallJpg);

  // 3. Transparent RGBA PNG (400x400 circle-like square with transparent border)
  const pw = 400;
  const ph = 400;
  const pngRaw = Buffer.alloc(pw * ph * 4);
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const idx = (y * pw + x) * 4;
      const inBox = x > 60 && x < 340 && y > 60 && y < 340;
      pngRaw[idx] = inBox ? Math.round((x / pw) * 240) : 0;
      pngRaw[idx + 1] = inBox ? Math.round((y / ph) * 200) : 0;
      pngRaw[idx + 2] = inBox ? 110 : 0;
      pngRaw[idx + 3] = inBox ? 255 : 0;
    }
  }
  const alphaPng = path.join(FIXTURE_DIR, 'alpha-logo.png');
  await sharp(pngRaw, { raw: { width: pw, height: ph, channels: 4 } }).png().toFile(alphaPng);

  // 4. Transparent WebP
  const alphaWebp = path.join(FIXTURE_DIR, 'alpha-sticker.webp');
  await sharp(pngRaw, { raw: { width: pw, height: ph, channels: 4 } }).webp({ quality: 90 }).toFile(alphaWebp);

  // 5. GPS + EXIF tagged JPEG
  const gpsJpg = path.join(FIXTURE_DIR, 'gps-exif.jpg');
  await sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 70, g: 130, b: 180 } },
  })
    .jpeg({ quality: 90 })
    .withExif({
      IFD0: { Make: 'Nikon', Model: 'Z6 II', Software: 'TestCamera 1.0' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28 36 50', GPSLongitudeRef: 'E', GPSLongitude: '77 12 32' },
    })
    .toFile(gpsJpg);

  // 6. Portrait JPEG (800x1000) for Passport Maker
  const portraitJpg = path.join(FIXTURE_DIR, 'portrait.jpg');
  await sharp({
    create: { width: 800, height: 1000, channels: 3, background: { r: 235, g: 225, b: 215 } },
  })
    .jpeg({ quality: 92 })
    .toFile(portraitJpg);

  // 7. Signature photo on off-white paper with dark ink band
  const sw = 600;
  const sh = 240;
  const sigRaw = Buffer.alloc(sw * sh * 3);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = (y * sw + x) * 3;
      const isInk =
        y > 85 &&
        y < 155 &&
        x > 120 &&
        x < 480 &&
        (Math.abs(y - (120 + Math.sin(x * 0.08) * 26)) < 4 || Math.abs(y - (125 - Math.cos(x * 0.05) * 20)) < 3);
      sigRaw[idx] = isInk ? 22 : 228;
      sigRaw[idx + 1] = isInk ? 24 : 226;
      sigRaw[idx + 2] = isInk ? 28 : 220;
    }
  }
  const sigJpg = path.join(FIXTURE_DIR, 'signature.jpg');
  await sharp(sigRaw, { raw: { width: sw, height: sh, channels: 3 } }).jpeg({ quality: 90 }).toFile(sigJpg);

  // 8. Corrupt file disguised as JPG
  const corruptJpg = path.join(FIXTURE_DIR, 'corrupt.jpg');
  await fs.writeFile(corruptJpg, Buffer.from('THIS_IS_NOT_A_VALID_JPEG_FILE_PAYLOAD'));

  const photoSource = 'scripts/fixtures/meeting-room.jpg';
  const realPhoto = path.join(FIXTURE_DIR, 'meeting-room.jpg');
  const rotatedPhoto = path.join(FIXTURE_DIR, 'camera-rotation.jpg');
  const avifPhoto = path.join(FIXTURE_DIR, 'meeting-room.avif');
  const gifPhoto = path.join(FIXTURE_DIR, 'meeting-room.gif');
  const bmpPhoto = path.join(FIXTURE_DIR, 'meeting-room.bmp');
  const heicPhoto = path.resolve('scripts/fixtures/meeting-room.heic');
  const heifPhoto = path.join(FIXTURE_DIR, 'meeting-room.heif');

  await Promise.all([
    sharp(photoSource).resize(1280).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toFile(realPhoto),
    sharp(photoSource).resize(480).jpeg().withMetadata({ orientation: 6 }).toFile(rotatedPhoto),
    sharp(photoSource).resize(384).avif({ quality: 63 }).toFile(avifPhoto),
    sharp(photoSource).resize(384).gif().toFile(gifPhoto),
  ]);
  // HEIF with a generic brand still carries the same real HEVC payload.
  const heif = await fs.readFile(heicPhoto);
  const boxSize = heif.readUInt32BE(0);
  for (let i = 8; i + 4 <= boxSize; i += 4) {
    if (i !== 12 && ['heic', 'heix', 'hevc', 'hevx'].includes(heif.toString('ascii', i, i + 4))) {
      heif.write('mif1', i, 'ascii');
    }
  }
  await fs.writeFile(heifPhoto, heif);

  const { data: rgb, info } = await sharp(photoSource).resize(384).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const stride = Math.ceil(info.width * 3 / 4) * 4;
  const bmp = Buffer.alloc(54 + stride * info.height);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(info.width, 18);
  bmp.writeInt32LE(info.height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const inPixel = (y * info.width + x) * 3;
      const outPixel = 54 + (info.height - y - 1) * stride + x * 3;
      bmp[outPixel] = rgb[inPixel + 2];
      bmp[outPixel + 1] = rgb[inPixel + 1];
      bmp[outPixel + 2] = rgb[inPixel];
    }
  }
  await fs.writeFile(bmpPhoto, bmp);

  return {
    largeJpg, smallJpg, alphaPng, alphaWebp, gpsJpg, portraitJpg, sigJpg, corruptJpg,
    realPhoto, rotatedPhoto, avifPhoto, gifPhoto, bmpPhoto, heicPhoto, heifPhoto,
  };
}

async function readDownloadBuffer(download) {
  const tmpPath = await download.path();
  assert.ok(tmpPath, 'Download path must exist');
  const buf = await fs.readFile(tmpPath);
  return { filename: download.suggestedFilename(), buffer: buf };
}

async function run() {
  const fixtures = await createFixtures();
  const { server, baseUrl } = await startStaticServer(OUT_DIR);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/usr/bin/chromium'),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 1440, height: 900 },
      ...(phoneWidth ? { isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
    });

    console.log('=== A. ROUTE, SEO & RESPONSIVE SMOKE TESTS ===');
    const routes = [
      '/',
      '/about/',
      '/contact/',
      '/privacy/',
      '/terms/',
      '/guides/compress-images-for-online-forms/',
      '/tools/compress-image-to-kb/',
      '/tools/compress-image-to-kb/20-kb/',
      '/tools/compress-image-to-kb/50-kb/',
      '/tools/compress-image-to-kb/jpg-to-100-kb/',
      '/tools/jpg-compressor/',
      '/tools/png-compressor/',
      '/tools/image-resizer/',
      '/tools/jpg-to-webp/',
      '/tools/webp-to-jpg/',
      '/tools/heic-to-jpg/',
      '/tools/image-to-pdf/',
      '/tools/passport-photo-maker/',
      '/tools/signature-resizer/',
      '/tools/remove-image-metadata/',
      '/tools/remove-image-background/',
      '/tools/favicon-generator/',
      '/tools/',
      '/tools/crop-image/',
      '/tools/increase-image-size-in-kb/',
      '/tools/change-image-dpi/',
      '/tools/photo-signature-joiner/',
      '/tools/png-to-jpg/',
      '/tools/jpg-to-png/',
    ];

    const seenTitles = new Set();
    for (const r of routes) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const resp = await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
      assert.equal(resp?.status(), 200, `Route ${r} returned status ${resp?.status()}`);

      const seo = await page.evaluate(() => ({
        title: document.title.trim(),
        desc: document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
        h1Count: document.querySelectorAll('h1').length,
        overflowDesktop: document.documentElement.scrollWidth > window.innerWidth,
      }));
      assert.ok(seo.title.length > 5, `${r} missing title`);
      assert.ok(!seenTitles.has(seo.title), `Duplicate title on ${r}: ${seo.title}`);
      seenTitles.add(seo.title);
      assert.ok(seo.desc.length > 20, `${r} missing description`);
      assert.ok(seo.canonical.length > 0, `${r} missing canonical`);
      assert.equal(seo.h1Count, 1, `${r} must have exactly 1 H1`);
      assert.equal(seo.overflowDesktop, false, `${r} horizontal overflow at 1440px`);

      for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const layout = await page.evaluate(() => {
          const left = (selector) => document.querySelector(selector)?.getBoundingClientRect().left;
          const heading = left('h1');
          const steps = document.querySelector('.tool-article ol, .prose ol');
          const article = document.querySelector('.tool-article');
          const sections = article ? [...article.querySelectorAll('.tool-section__body')] : [];
          const bodyStarts = sections.map((section) => section.getBoundingClientRect().left);
          const visibleControls = [...document.querySelectorAll('.tool-select')].filter((el) => el.getClientRects().length);
          const misalignedSelect = visibleControls.some((el) => {
            const style = getComputedStyle(el);
            return el.offsetHeight < 44 || (style.appearance === 'base-select' && style.alignItems !== 'center');
          });
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            leftEdges: [left('header.site-header .wrap'), heading, left('.site-footer .wrap')],
            leadLeft: left('.tool-header__lead, .hero__lead'),
            listStyle: steps && getComputedStyle(steps).listStyleType,
            bodyStarts,
            misalignedSelect,
          };
        });
        assert.equal(layout.overflow, false, `${r} horizontal overflow at ${width}px`);
        const [left, heading, footer] = layout.leftEdges;
        assert.ok(Math.abs(left - heading) <= 1 && Math.abs(left - footer) <= 1, `${r} inconsistent page edges at ${width}px`);
        assert.ok(layout.leadLeft == null || Math.abs(layout.leadLeft - heading) <= 1, `${r} intro misaligned at ${width}px`);
        if (layout.listStyle !== null) assert.equal(layout.listStyle, 'decimal', `${r} missing step markers`);
        assert.equal(layout.misalignedSelect, false, `${r} misaligned dropdown at ${width}px`);
        if (layout.bodyStarts.length) {
          const [first] = layout.bodyStarts;
          assert.ok(layout.bodyStarts.every((x) => Math.abs(x - first) <= 1), `${r} article bodies start on different columns`);
          const matched = Math.abs(first - heading) <= 1;
          assert.ok(matched, `${r} incorrect article column layout at ${width}px`);
        }
      }
    }
    console.log(`Checked page edges, text alignment, lists, and controls across all ${routes.length} routes at five widths.`);

    const crawler = await browser.newPage({ javaScriptEnabled: false });
    try {
      const backgroundRoute = '/tools/remove-image-background/';
      for (const source of ['/', '/tools/png-compressor/', '/tools/image-resizer/']) {
        await crawler.goto(`${baseUrl}${source}`);
        assert.ok(await crawler.locator(`a[href="${backgroundRoute}"]`).count(), `${source} must link to the background remover`);
      }
      await crawler.goto(`${baseUrl}${backgroundRoute}`);
      await crawler.getByRole('heading', { name: 'How to remove a photo background' }).waitFor();
      const canonical = new URL(await crawler.locator('link[rel="canonical"]').getAttribute('href'));
      assert.equal(canonical.pathname, backgroundRoute);
      const preview = await crawler.locator('meta[property="og:image"]').getAttribute('content');
      assert.equal(preview, new URL('/examples/background-cutout.webp', canonical).href);
      const schema = JSON.parse(await crawler.locator('script[type="application/ld+json"]').textContent())['@graph'];
      assert.equal(schema.find((node) => node['@type'] === 'WebPage').primaryImageOfPage.contentUrl, preview);
      assert.equal(schema.find((node) => node['@type'] === 'WebApplication').image, preview);

      const sitemap = await (await crawler.request.get(`${baseUrl}/sitemap.xml`)).text();
      const images = await crawler.evaluate(({ sitemap, url }) => {
        const xml = new DOMParser().parseFromString(sitemap, 'application/xml');
        const page = [...xml.getElementsByTagName('url')].find((entry) => entry.firstElementChild?.textContent === url);
        const entries = page?.getElementsByTagNameNS('http://www.google.com/schemas/sitemap-image/1.1', 'loc') ?? [];
        return [...entries].map((image) => image.textContent);
      }, { sitemap, url: canonical.href });
      assert.deepEqual(images, [preview, new URL('/examples/background-original.webp', canonical).href]);
      for (const image of images) {
        const path = new URL(image).pathname;
        assert.equal((await crawler.request.get(`${baseUrl}${path}`)).status(), 200);
      }
    } finally {
      await crawler.close();
    }
    console.log('Background remover crawlable HTML, internal links, preview metadata, schema, and image sitemap: OK');

    await page.setViewportSize({ width: 1440, height: 900 });
    // RFC 4648 padded output and RFC 2397 header count, independent of any upload.
    await page.goto(`${baseUrl}/tools/image-to-base64/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Try a 3 × 3 PNG sample' }).click();
    const rawText = await page.getByRole('textbox', { name: 'Base64 only', exact: true }).inputValue();
    const [textFile] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download Base64 text' }).click()]);
    const txt = await readDownloadBuffer(textFile);
    assert.equal(txt.filename, 'sample-blue-cross-base64.txt');
    assert.deepEqual(txt.buffer, Buffer.from(rawText, 'ascii'));
    assert.equal(Buffer.from(rawText, 'base64').length, 107);
    assert.equal(txt.buffer.length, 144);
    await page.getByText('Plan a Base64 size budget', { exact: true }).click();
    const budget = page.locator('details').filter({ has: page.getByText('Plan a Base64 size budget', { exact: true }) }).getByRole('status');
    assert.match(await budget.innerText(), /768 bytes/);
    await page.getByLabel('Count as').selectOption('image/png');
    for (const [cap, wanted] of [['26', /3 bytes/], ['25', /0 bytes/], ['21', /prefix alone exceeds/], ['1,000', /Enter a whole/]]) {
      await page.getByRole('textbox',{ name:'Character limit', exact:true }).fill(cap);
      assert.match(await budget.innerText(), wanted);
    }
    await page.getByLabel('Calculate', { exact: true }).selectOption('bytes');
    for (const n of [0, 1, 2, 3, 4, 100]) {
      await page.getByRole('textbox',{ name:'Original file bytes', exact:true }).fill(String(n));
      const len = 'data:image/png;base64,'.length + Buffer.alloc(n).toString('base64').length;
      assert.match(await budget.innerText(), new RegExp(`Encoded length: ${len} characters`));
    }

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByRole('searchbox', { name: 'Search tools' }).fill('compress image to 50 kb');
    await page.getByRole('link', { name: /Compress to KB Compress images/ }).click();
    await page.getByRole('link', { name: 'How to prepare photos for online forms' }).click();
    await page.getByRole('heading', { name: 'How to compress a photo for an online form' }).waitFor();
    console.log('Natural-language tool search and the form-image guide path: OK');
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Compress to 20 KB', exact: true }).filter({ hasText: 'Compress to 20 KB' }).click();
    await page.getByRole('button', { name: '20 KB', pressed: true }).waitFor();
    await page.getByRole('button', { name: /Upload images.*AVIF.*HEIC/ }).waitFor();
    await page.getByText('Form limit: 20,000 bytes', { exact: true }).waitFor();
    await page.locator('summary').filter({ hasText: 'Compression options' }).click();
    assert.equal(await page.getByRole('checkbox', { name: 'Use strict form limit' }).isChecked(), true);

    // A valid JPEG between 20,000 and 20,480 bytes exercises the previously ambiguous case.
    const photo = await fs.readFile(fixtures.smallJpg);
    const size = 20_200;
    const comment = Buffer.alloc(size - photo.length);
    assert.ok(comment.length > 4);
    comment[0] = 0xff;
    comment[1] = 0xfe;
    comment.writeUInt16BE(comment.length - 2, 2);
    const borderCase = Buffer.concat([photo.subarray(0, 2), comment, photo.subarray(2)]);
    assert.equal(borderCase.length, size);
    await page.getByTestId('file-input').setInputFiles({ name: 'form-photo.jpg', mimeType: 'image/jpeg', buffer: borderCase });
    const strictPrompt = page.getByRole('dialog', { name: 'Make this image smaller?' });
    const strictDownloadButton = page.getByTestId('download-single-btn');
    await Promise.race([strictPrompt.waitFor(), strictDownloadButton.waitFor()]);
    if (await strictPrompt.isVisible()) await strictPrompt.getByRole('button', { name: 'Yes', exact: true }).click();
    await strictDownloadButton.waitFor();
    const [strictDownload] = await Promise.all([page.waitForEvent('download'), strictDownloadButton.click()]);
    const { buffer: strictBytes } = await readDownloadBuffer(strictDownload);
    assert.ok(strictBytes.length <= 20_000, 'Form download must fit the exact decimal byte ceiling');
    assert.equal(await page.getByTestId('output-exact-bytes').textContent(), `${strictBytes.length.toLocaleString('en-US')} bytes`);
    await page.getByRole('checkbox', { name: 'Use strict form limit' }).uncheck();
    assert.equal(await strictDownloadButton.count(), 0, 'Changing size units invalidates prior downloads');
    console.log('Homepage preset, exact form limit, and file picker: OK');
    await page.getByText('Check a photo for your form', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Output format' }).selectOption('jpeg');
    await page.getByRole('checkbox', { name: 'Use strict form limit' }).check();
    await page.getByLabel('Exact width in px (optional)').fill('100');
    await page.getByLabel('Exact height in px (optional)').fill('100');
    await page.getByTestId('photo-check-file').setInputFiles({ name: 'form-photo.jpg', mimeType: 'image/jpeg', buffer: borderCase });
    await page.getByText('JPG · 20,200 bytes · 100 × 100 px', { exact: true }).waitFor();
    await page.getByText('Above the maximum of 20,000 bytes.', { exact: true }).waitFor();
    await page.getByRole('checkbox', { name: 'Use strict form limit' }).uncheck();
    await page.getByText('Matches the settings you entered.', { exact: true }).waitFor();
    await page.getByTestId('photo-check-file').setInputFiles({
      name: 'not-a-jpg.jpg', mimeType: 'image/jpeg', buffer: await sharp(photo).png().toBuffer(),
    });
    await page.getByText('The form needs JPG, but this file is PNG.', { exact: true }).waitFor();
    await page.getByLabel('Exact height in px (optional)').fill('125');
    await page.getByText('Height must be 125 px.', { exact: true }).waitFor();
    const rotatedPreflight = await sharp(photo).resize(100, 120).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    await page.getByTestId('photo-check-file').setInputFiles({
      name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: rotatedPreflight,
    });
    await page.getByText(`JPG · ${rotatedPreflight.length.toLocaleString('en-US')} bytes · 100 × 120 px`, { exact: true }).waitFor();
    await page.getByTestId('photo-check-file').setInputFiles({
      name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
    });
    await page.getByText(/This image could not be read|decoded/).waitFor();
    assert.equal(await page.getByTestId('photo-check-result').count(), 0);
    await page.goto(`${baseUrl}/guides/compress-images-for-online-forms/`, { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'check the format, exact bytes and pixel dimensions', exact: true }).click();
    await page.waitForURL((url) => url.hash === '#form-photo-check' && url.pathname.replace(/\/$/, '') === '/tools/compress-image-to-kb');
    await page.getByText('Choose a photo to check', { exact: true }).waitFor();
    console.log('Read-only photo preflight, genuine format, exact limits, rotated dimensions, guide accessibility, and corrupt-file feedback: OK');


    const dpiJpgFixture = await sharp(fixtures.smallJpg).jpeg().withMetadata({ density: 300 }).toBuffer();
    const noDpiJpgFixture = await sharp(fixtures.smallJpg).jpeg().toBuffer();
    const dpiPngFixture = await sharp(fixtures.smallJpg).png().withMetadata({ density: 300 }).toBuffer();
    const physAt = dpiPngFixture.indexOf('pHYs');
    assert.ok(physAt > 4 && dpiPngFixture.readUInt32BE(physAt - 4) === 9);
    const noDpiPngFixture = Buffer.concat([dpiPngFixture.subarray(0, physAt - 4), dpiPngFixture.subarray(physAt + 17)]);
    const webpDpiFixture = await sharp(fixtures.smallJpg).webp().toBuffer();
    await page.setViewportSize({ width: 320, height: 820 });
    for (const route of ['/tools/compress-image-to-kb/', '/tools/compress-image-to-kb/20-kb/', '/tools/compress-image-to-kb/50-kb/', '/tools/compress-image-to-kb/jpg-to-100-kb/']) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      await page.getByText('Check a photo for your form', { exact: true }).click();
      await page.getByRole('combobox', { name: 'Output format' }).selectOption('auto');
      const expectedDpi = page.getByLabel('Expected DPI (JPG/PNG, optional)');
      const dpiFile = page.getByTestId('photo-check-file');
      await expectedDpi.fill('300');
      for (const [name, mimeType, buffer, shouldMatch] of [
        ['300dpi.jpg', 'image/jpeg', dpiJpgFixture, true],
        ['no-dpi.jpg', 'image/jpeg', noDpiJpgFixture, false],
        ['300dpi.png', 'image/png', dpiPngFixture, true],
        ['no-dpi.png', 'image/png', noDpiPngFixture, false],
      ]) {
        await dpiFile.setInputFiles({ name, mimeType, buffer });
        await page.getByText(name, { exact: true }).waitFor();
        if (shouldMatch) {
          await page.getByText('Stored resolution: 300 DPI.', { exact: true }).waitFor();
          await page.getByText('Matches the settings you entered.', { exact: true }).waitFor();
          await expectedDpi.fill('200');
          await page.getByText('Expected 200 DPI, found 300 DPI.', { exact: true }).waitFor();
          assert.equal(await page.getByText('Matches the settings you entered.', { exact: true }).count(), 0);
          await expectedDpi.fill('300');
        } else {
          await page.getByText('No stored DPI could be verified in this file.', { exact: true }).waitFor();
          assert.equal(await page.getByTestId('photo-check-dpi-result').count(), 0, 'Never assume fallback 72 or 96 DPI');
          await expectedDpi.fill('72');
          await page.getByText('No stored DPI could be verified in this file.', { exact: true }).waitFor();
          await expectedDpi.fill('96');
          await page.getByText('No stored DPI could be verified in this file.', { exact: true }).waitFor();
          await expectedDpi.fill('300');
        }
      }
      await dpiFile.setInputFiles({ name: 'webp-only.webp', mimeType: 'image/webp', buffer: webpDpiFixture });
      await page.getByText('Stored DPI can only be checked for JPG and PNG.', { exact: true }).waitFor();
      await expectedDpi.fill('');
      await page.getByText('Matches the settings you entered.', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      console.log(`Physical DPI verified independently on ${route}: JPG/PNG match, mismatch and missing; WebP unsupported only when requested.`);
    }
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    });
    const mobilePage = await mobile.newPage();
    await mobilePage.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    const mobileSelect = mobilePage.getByRole('combobox', { name: 'Output format' });
    assert.ok((await mobileSelect.boundingBox()).height >= 44);
    await mobileSelect.tap();
    await mobilePage.getByRole('option', { name: 'WebP', exact: true }).tap();
    assert.equal(await mobileSelect.inputValue(), 'webp');
    await mobilePage.locator('summary').filter({ hasText: 'Compression options' }).tap();
    await mobilePage.getByText('Allow aggressive compression', { exact: true }).tap();
    assert.equal(await mobilePage.getByRole('checkbox', { name: 'Allow aggressive compression' }).isChecked(), true);
    assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await mobilePage.setViewportSize({ width: 320, height: 780 });
    await mobilePage.getByTestId('file-input').setInputFiles(fixtures.smallJpg);
    const mobileResult = mobilePage.getByTestId('batch-item');
    await mobileResult.getByTestId('download-single-btn').waitFor();
    const row = await mobileResult.boundingBox();
    for (const action of await mobileResult.getByRole('button').all()) {
      const box = await action.boundingBox();
      assert.ok(box.x >= row.x && box.x + box.width <= row.x + row.width, 'Result action overflowed its mobile row');
    }
    await mobile.close();
    console.log('Shared dropdown and checkbox touch controls, and narrow result actions: OK');

    // Every tool uses shared upload validation, including Favicon's optional logo mode.
    await page.setViewportSize({ width: 320, height: 850 });
    const longJpgName = `longfilename`.repeat(16) + '.jpg';
    for (const route of routes.filter((route) => route.startsWith('/tools/') && route !== '/tools/')) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      if (route === '/tools/favicon-generator/') await page.getByTestId('favicon-mode-logo').click();
      await page.getByTestId('file-input').first().setInputFiles({
        name: longJpgName, mimeType: 'image/jpeg', buffer: Buffer.from('invalid-image'),
      });
      const uploadAlert = page.getByRole('alert').filter({ hasText: longJpgName });
      await uploadAlert.waitFor();
      assert.ok(await uploadAlert.locator('li').evaluate((item) => item.scrollWidth <= item.clientWidth), `${route} clips filenames`);
      await uploadAlert.getByRole('button', { name: 'Dismiss error message' }).click();
      assert.equal(await uploadAlert.count(), 0);
    }

    await page.setViewportSize({ width: phoneWidth || 1440, height: phoneWidth ? 780 : 900 });
    console.log(`=== B. INTERACTIVE TOOL E2E VERIFICATION (ALL 19 TOOLS${phoneWidth ? ` AT ${phoneWidth}PX` : ''}) ===`);

    // TOOL 1: Exact KB Image Compressor
    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    const primaryFields = await page.locator('.tool-workspace .tool-grid').first().locator(':scope > div').all();
    const [settings, options] = await Promise.all(primaryFields.map((el) => el.boundingBox()));
    assert.ok(phoneWidth ? options.y > settings.y : Math.abs(settings.y - options.y) <= 1 && options.x > settings.x,
      'Compressor settings should stack on phones and sit side by side on desktop');
    const keyboardSelect = page.getByRole('combobox', { name: 'Output format' });
    await keyboardSelect.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.equal(await keyboardSelect.inputValue(), 'png');
    await keyboardSelect.selectOption('auto');
    await page.getByTestId('preset-kb-50').click();
    const aggressive = page.getByLabel('Allow aggressive compression');
    assert.equal(await aggressive.isChecked(), false);
    await page.getByTestId('file-input').setInputFiles(fixtures.largeJpg);
    const aggressivePrompt = page.getByRole('dialog', { name: /Make (this image|these images) smaller\?/ });
    await aggressivePrompt.getByRole('heading', { name: 'Make this image smaller?' }).waitFor();
    await page.getByTestId('batch-item').getByText('Checking target…', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await page.getByTestId('download-single-btn').count(), 0, 'Compression should wait for permission');
    await aggressivePrompt.getByRole('button', { name: 'No', exact: true }).click();
    await page.getByText('Over the 50 KB limit', { exact: true }).waitFor({ timeout: 45000 });
    const readFirstKbResult = async () => {
      const button = page.getByTestId('download-single-btn').first();
      const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
      return readDownloadBuffer(download);
    };
    const preview = page.getByRole('dialog', { name: 'Compare images' });
    assert.equal(await preview.count(), 0);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await preview.getByRole('img', { name: 'Original' }).waitFor();
    await preview.getByRole('button', { name: 'Close' }).click();
    await preview.waitFor({ state: 'hidden' });
    const protectedResult = await readFirstKbResult();
    assert.ok(protectedResult.buffer.length > 50 * 1024);
    assert.ok(protectedResult.filename.endsWith('-compressed.jpg'));
    const protectedMeta = await sharp(protectedResult.buffer).metadata();
    assert.deepEqual([protectedMeta.width, protectedMeta.height], [1600, 1200]);

    assert.equal(await aggressive.isVisible(), false);
    await page.locator('summary').filter({ hasText: 'Compression options' }).click();
    await aggressive.focus();
    await page.keyboard.press('Space');
    assert.equal(await aggressive.isChecked(), true);
    assert.equal(await page.getByTestId('download-single-btn').count(), 0);
    await page.getByTestId('recompress-btn').click();
    const res1 = await readFirstKbResult();
    assert.ok(res1.buffer.length <= 50 * 1024, `Tool 1 output ${res1.buffer.length} exceeded 50KB`);
    const meta1 = await sharp(res1.buffer).metadata();
    assert.equal(meta1.format, 'jpeg');
    assert.ok(Math.abs(meta1.width - meta1.height * 4 / 3) <= 2);
    console.log(`Tool 1 (protected fallback and aggressive JPG 50 KB): OK (${res1.buffer.length} bytes, ${meta1.width}x${meta1.height})`);

    // Strict-form ZIPs never package a file that missed the maximum.
    const formZipPage = await context.newPage();
    await formZipPage.goto(`${baseUrl}/tools/compress-image-to-kb/50-kb/`, { waitUntil: 'networkidle' });
    const fittingBytes = await fs.readFile(fixtures.smallJpg);
    await formZipPage.getByTestId('file-input').setInputFiles([
      { name: 'small-a.jpg', mimeType: 'image/jpeg', buffer: fittingBytes },
      { name: 'small-b.jpg', mimeType: 'image/jpeg', buffer: fittingBytes },
      { name: 'large-test.jpg', mimeType: 'image/jpeg', buffer: await fs.readFile(fixtures.largeJpg) },
    ]);
    await formZipPage.getByRole('dialog', { name: 'Make these images smaller?' }).getByRole('button', { name: 'No', exact: true }).click();
    const safeZip = formZipPage.getByRole('button', { name: 'Download ZIP (2 within limit)', exact: true });
    const [safeZipDownload] = await Promise.all([formZipPage.waitForEvent('download'), safeZip.click({ timeout: 45000 })]);
    const safeZipEntries = Object.values((await JSZip.loadAsync((await readDownloadBuffer(safeZipDownload)).buffer)).files);
    assert.equal(safeZipEntries.length, 2);
    assert.ok(safeZipEntries.every((entry) => entry.name.startsWith('small-')));
    for (const entry of safeZipEntries) assert.ok((await entry.async('nodebuffer')).length <= 50_000);
    assert.equal(await formZipPage.getByTestId('download-single-btn').count(), 3, 'Over-limit files stay available individually');
    await formZipPage.close();

    // Tool 1 transparency preservation test
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    await page.waitForSelector('[data-testid="batch-item"]:nth-child(2) [data-testid="download-single-btn"]', { timeout: 25000 });
    const [dl1Alpha] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid="batch-item"]').nth(1).getByTestId('download-single-btn').click(),
    ]);
    const res1Alpha = await readDownloadBuffer(dl1Alpha);
    const meta1Alpha = await sharp(res1Alpha.buffer).metadata();
    assert.equal(meta1Alpha.format, 'png');
    assert.equal(meta1Alpha.hasAlpha, true, 'Tool 1 must preserve PNG alpha channel');

    // Tool 1 corrupt file rejection test
    await page.getByTestId('file-input').setInputFiles(fixtures.corruptJpg);
    await page.locator('[role="alert"]:not(#__next-route-announcer__)').waitFor({ state: 'visible', timeout: 5000 });
    console.log('Tool 1 (PNG transparency + corrupt file rejection): OK');

    await page.getByTestId('preset-kb-20').click();
    assert.equal(await page.getByTestId('download-single-btn').count(), 0, 'Stale individual downloads must be hidden');
    assert.equal(await page.getByTestId('download-zip-btn').count(), 0, 'Stale ZIP download must be hidden');
    assert.equal(await page.getByText('Re-compress to download', { exact: true }).count(), 2);
    await page.getByTestId('recompress-btn').click();
    const refreshedJpg = page.getByTestId('batch-item').filter({ hasText: 'large-photo.jpg' }).getByTestId('download-single-btn');
    const [refreshedDownload] = await Promise.all([page.waitForEvent('download'), refreshedJpg.click()]);
    const refreshedFile = await readDownloadBuffer(refreshedDownload);
    assert.ok(refreshedFile.buffer.length <= 20 * 1024, 'Re-compressed output must meet the new target');
    assert.ok(refreshedFile.filename.endsWith('-20kb.jpg'));
    console.log('Tool 1 (old outputs hidden, new target downloaded): OK');

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    await page.getByTestId('custom-kb-input').fill('220');
    await page.getByTestId('file-input').setInputFiles([fixtures.realPhoto, fixtures.smallJpg]);
    const realPhotoItem = page.getByTestId('batch-item').filter({ hasText: 'meeting-room.jpg' });
    const [photoDownload] = await Promise.all([
      page.waitForEvent('download'), realPhotoItem.getByTestId('download-single-btn').click(),
    ]);
    const photoResult = await readDownloadBuffer(photoDownload);
    const rawPhoto = await sharp(fixtures.realPhoto).raw().toBuffer({ resolveWithObject: true });
    const rawResult = await sharp(photoResult.buffer).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([rawResult.info.width, rawResult.info.height], [rawPhoto.info.width, rawPhoto.info.height]);
    assert.ok(photoResult.buffer.length <= 220 * 1024 && photoResult.buffer.length < (await fs.stat(fixtures.realPhoto)).size);
    let delta = 0;
    for (let i = 0; i < rawPhoto.data.length; i++) delta += Math.abs(rawPhoto.data[i] - rawResult.data[i]);
    assert.ok(delta / rawPhoto.data.length < 4, 'Protected real photo should retain color and detail');

    const alreadySmall = page.getByTestId('batch-item').filter({ hasText: 'small-100x100.jpg' });
    const [originalDownload] = await Promise.all([
      page.waitForEvent('download'), alreadySmall.getByTestId('download-single-btn').click(),
    ]);
    assert.deepEqual((await readDownloadBuffer(originalDownload)).buffer, await fs.readFile(fixtures.smallJpg));
    console.log(`Tool 1 (real photo fidelity and original bytes): OK (${photoResult.buffer.length} bytes)`);

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    await page.getByTestId('custom-kb-input').fill('200');
    await page.getByTestId('kb-format-select').selectOption('webp');
    await page.getByTestId('file-input').setInputFiles([
      fixtures.rotatedPhoto, fixtures.avifPhoto, fixtures.heicPhoto, fixtures.heifPhoto, fixtures.gifPhoto, fixtures.bmpPhoto,
    ]);
    for (const fixture of [fixtures.rotatedPhoto, fixtures.avifPhoto, fixtures.heicPhoto, fixtures.heifPhoto, fixtures.gifPhoto, fixtures.bmpPhoto]) {
      const row = page.getByTestId('batch-item').filter({ hasText: path.basename(fixture) });
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 45000 }), row.getByTestId('download-single-btn').click({ timeout: 45000 }),
      ]);
      const result = await readDownloadBuffer(download);
      const metadata = await sharp(result.buffer).metadata();
      assert.equal(metadata.format, 'webp', fixture);
      assert.ok(result.buffer.length <= 200 * 1024, fixture);
      assert.deepEqual([metadata.width, metadata.height], fixture === fixtures.rotatedPhoto ? [320, 480] : [384, 256], fixture);
    }
    await page.getByText(/Saved as a still image/).waitFor();
    await page.getByTestId('batch-item').filter({ hasText: 'meeting-room.heic' }).getByRole('button', { name: 'Preview' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('img[alt="Original"]')].some((image) => image.complete && image.naturalWidth > 0));
    console.log('Tool 1 (AVIF, HEIC, HEIF, GIF, BMP, WebP output, and EXIF orientation): OK');

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    await page.getByTestId('kb-format-select').selectOption('webp');
    await page.locator('summary').filter({ hasText: 'Compression options' }).click();
    await page.getByTestId('allow-resize-toggle').uncheck();
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    const transparent = await readFirstKbResult();
    assert.ok(transparent.buffer.length <= 50 * 1024);
    const originalAlpha = await sharp(fixtures.alphaPng).extractChannel(3).raw().toBuffer();
    const compressedAlpha = await sharp(transparent.buffer).extractChannel(3).raw().toBuffer();
    assert.deepEqual(compressedAlpha, originalAlpha, 'WebP must retain every alpha value at full dimensions');

    await page.getByTestId('kb-format-select').selectOption('jpeg');
    await page.locator('#kb-flatten-bg').fill('#336699');
    await page.getByTestId('recompress-btn').click();
    const flattened = await readFirstKbResult();
    const corner = await sharp(flattened.buffer).extract({ top: 0, left: 0, width: 1, height: 1 }).raw().toBuffer();
    for (const [i, channel] of [51, 102, 153].entries()) assert.ok(Math.abs(corner[i] - channel) <= 2);
    console.log('Tool 1 (pixel-exact WebP alpha and JPEG background fill): OK');

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    await page.getByTestId('custom-kb-input').fill('1');
    await page.getByTestId('file-input').setInputFiles(fixtures.largeJpg);
    await aggressivePrompt.getByRole('button', { name: 'Yes', exact: true }).click();
    assert.equal(await page.getByLabel('Allow aggressive compression').isChecked(), false);
    const extreme = await readFirstKbResult();
    assert.ok(extreme.buffer.length <= 1024, 'Aggressive extreme request should reach 1 KB');
    const tiny = await sharp(extreme.buffer).metadata();
    assert.ok(Math.abs(tiny.width - tiny.height * 4 / 3) <= 2);
    console.log(`Tool 1 (1 KB extreme target): OK (${extreme.buffer.length} bytes, ${tiny.width}x${tiny.height})`);

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles([fixtures.largeJpg, fixtures.realPhoto]);
    await aggressivePrompt.getByRole('heading', { name: 'Make these images smaller?' }).waitFor();
    await aggressivePrompt.getByRole('button', { name: 'No', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.getByText('Cancelled', { exact: true }).count(), 2);
    assert.equal(await page.getByTestId('download-single-btn').count(), 0);
    await page.getByTestId('custom-kb-input').fill('2048');
    await page.getByTestId('recompress-btn').click();
    await page.getByTestId('download-single-btn').nth(1).waitFor();
    console.log('Tool 1 (batch cancellation and retry): OK');

    // TOOL 2: JPG Compressor (batch + ZIP)
    await page.goto(`${baseUrl}/tools/jpg-compressor/`, { waitUntil: 'networkidle' });
    const chooseJpg = await page.getByRole('button', { name: /Upload images/ }).boundingBox();
    const customQuality = page.getByRole('button', { name: 'Custom quality' });
    const qualityControl = await customQuality.boundingBox();
    assert.ok(chooseJpg.y < qualityControl.y, 'Show the upload entry point before JPEG quality controls');
    await customQuality.click();
    assert.equal(await customQuality.getAttribute('aria-pressed'), 'true');
    await page.getByTestId('file-input').setInputFiles([fixtures.largeJpg, fixtures.portraitJpg, fixtures.smallJpg]);
    await page.getByText('Compressed at 82% quality.', { exact: true }).first().waitFor();
    await page.getByTestId('download-zip-btn').waitFor({ state: 'visible', timeout: 25000 });
    await page.getByTestId('download-single-btn').nth(2).waitFor({ timeout: 25000 });
    const [dl2Zip] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-zip-btn').click(),
    ]);
    const res2Zip = await readDownloadBuffer(dl2Zip);
    const zip2 = await JSZip.loadAsync(res2Zip.buffer);
    assert.equal(Object.keys(zip2.files).length, 3, 'Tool 2 ZIP must contain 3 JPGs');
    if (phoneWidth) {
      await page.getByTestId('batch-item').last().getByRole('button', { name: 'Preview', exact: true }).tap();
      await page.waitForFunction(() => {
        const rect = document.getElementById('tool-comparison')?.getBoundingClientRect();
        return rect && rect.y >= 0 && rect.y < 300;
      });
      const fit = await page.getByRole('button', { name: 'Fit', exact: true }).boundingBox();
      assert.ok(fit.height >= 44 && fit.width >= 44, 'Comparison zoom must have a usable touch target');
    }
    await page.getByRole('button', { name: 'Apply to all' }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.getByText(/Processing\.\.\.|^Queued$/).count(), 0);
    assert.ok(await page.getByText('Cancelled', { exact: true }).count() > 0);
    console.log('Tool 2 (JPG batch ZIP and cancellation): OK');

    await page.goto(`${baseUrl}/tools/jpg-compressor/`, { waitUntil: 'networkidle' });
    const dpiOnly = page.getByRole('checkbox', { name: 'Keep stored DPI only', exact: true });
    assert.equal(await dpiOnly.isChecked(), false);
    const defaultPrivateJpeg = await sharp(fixtures.largeJpg).jpeg({ quality: 4 }).withExifMerge({
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28 36 50', GPSLongitudeRef: 'E', GPSLongitude: '77 12 32' },
    }).toBuffer();
    await page.getByTestId('file-input').setInputFiles([
      { name: 'default-gps-a.jpg', mimeType: 'image/jpeg', buffer: defaultPrivateJpeg },
      { name: 'default-gps-b.jpg', mimeType: 'image/jpeg', buffer: defaultPrivateJpeg },
    ]);
    const firstDefault = page.getByTestId('batch-item').filter({ hasText: 'default-gps-a.jpg' });
    await firstDefault.getByText(/embedded metadata such as EXIF or GPS were kept/).waitFor({ timeout: 30000 });
    await page.getByTestId('download-single-btn').nth(1).waitFor({ timeout: 30000 });
    const [defaultDpiDownload] = await Promise.all([page.waitForEvent('download'), firstDefault.getByTestId('download-single-btn').click()]);
    assert.ok((await readDownloadBuffer(defaultDpiDownload)).buffer.equals(defaultPrivateJpeg));
    assert.ok(await exifr.gps(defaultPrivateJpeg));
    assert.equal(await page.getByTestId('download-zip-btn').count(), 1);
    await dpiOnly.check();
    assert.equal(await page.getByTestId('download-single-btn').count(), 0);
    assert.equal(await page.getByTestId('download-zip-btn').count(), 0);
    assert.equal(await page.getByText('Re-compress to download', { exact: true }).count(), 2);
    await page.getByRole('button', { name: 'Apply to all', exact: true }).click();
    await page.getByTestId('download-single-btn').nth(1).waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    const taggedDpi = await sharp(fixtures.largeJpg).jpeg().withMetadata({ density: 300 }).withExifMerge({
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28 36 50', GPSLongitudeRef: 'E', GPSLongitude: '77 12 32' },
    }).toBuffer();
    assert.equal((await sharp(taggedDpi).metadata()).density, 300);
    assert.ok(await exifr.gps(taggedDpi));
    const untaggedDensity = await sharp(fixtures.smallJpg).jpeg().toBuffer();
    const jfifDpi = (buffer) => {
      const payload = buffer.indexOf(Buffer.from([74, 70, 73, 70, 0]));
      return payload < 0 || buffer[payload + 7] !== 1 ? null
        : [buffer.readUInt16BE(payload + 8), buffer.readUInt16BE(payload + 10)];
    };
    assert.equal(jfifDpi(untaggedDensity), null);
    const asymmetric = Buffer.concat([
      untaggedDensity.subarray(0, 2),
      Buffer.from([0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 1, 44, 0, 200, 0, 0]),
      untaggedDensity.subarray(2),
    ]);
    const rawRotated = await sharp(fixtures.smallJpg).resize(100, 65).jpeg().toBuffer();
    const exifOrientationOnly = Buffer.from([
      0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0,
      0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const rotatedDensity = Buffer.concat([rawRotated.subarray(0, 2), asymmetric.subarray(2, 20), exifOrientationOnly, rawRotated.subarray(2)]);
    const conflictingJfif = Buffer.from(asymmetric.subarray(2, 20));
    conflictingJfif.writeUInt16BE(96, 12);
    conflictingJfif.writeUInt16BE(96, 14);
    const conflictingDensity = Buffer.concat([taggedDpi.subarray(0, 2), conflictingJfif, taggedDpi.subarray(2)]);
    await page.getByTestId('file-input').setInputFiles([
      { name: 'private-tagged-dpi.jpg', mimeType: 'image/jpeg', buffer: taggedDpi },
      { name: 'untagged-dpi.jpg', mimeType: 'image/jpeg', buffer: untaggedDensity },
      { name: 'asymmetric-dpi.jpg', mimeType: 'image/jpeg', buffer: asymmetric },
      { name: 'rotated-dpi.jpg', mimeType: 'image/jpeg', buffer: rotatedDensity },
      { name: 'conflicting-dpi.jpg', mimeType: 'image/jpeg', buffer: conflictingDensity },
    ]);
    const expectedZippedDpi = new Map();
    for (const [name, expected, note] of [
      ['private-tagged-dpi.jpg', [300, 300], 'Stored DPI kept: 300.'],
      ['untagged-dpi.jpg', null, 'No unambiguous stored DPI found; none was added.'],
      ['asymmetric-dpi.jpg', [300, 200], 'Stored DPI kept: 300 × 200.'],
      ['rotated-dpi.jpg', [200, 300], 'Stored DPI kept: 200 × 300.'],
      ['conflicting-dpi.jpg', null, 'No unambiguous stored DPI found; none was added.'],
    ]) {
      const row = page.getByTestId('batch-item').filter({ hasText: name });
      await row.getByText(note, { exact: false }).waitFor({ timeout: 30000 });
      const [densityDl] = await Promise.all([page.waitForEvent('download'), row.getByTestId('download-single-btn').click()]);
      const densityOut = (await readDownloadBuffer(densityDl)).buffer;
      assert.deepEqual(jfifDpi(densityOut), expected);
      expectedZippedDpi.set(name.replace('.jpg', '-compressed.jpg'), expected);
      const prepared = await sharp(densityOut).metadata();
      assert.equal(prepared.exif, undefined, 'EXIF including GPS must not be copied');
      if (name === 'rotated-dpi.jpg') assert.deepEqual([prepared.width, prepared.height], [65, 100]);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const [privateZip] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-zip-btn').click()]);
    const zipDpi = await JSZip.loadAsync((await readDownloadBuffer(privateZip)).buffer);
    assert.equal(Object.keys(zipDpi.files).length, expectedZippedDpi.size);
    for (const [name, density] of expectedZippedDpi) {
      const jpgInZip = await zipDpi.file(name).async('nodebuffer');
      assert.deepEqual(jfifDpi(jpgInZip), density);
      assert.equal((await sharp(jpgInZip).metadata()).exif, undefined, 'Opt-in ZIP must not restore original EXIF');
    }
    console.log('Optional JPG density: 300×300 and 300×200 retained, missing remains missing, EXIF/GPS not returned.');

    // TOOL 3: PNG Compressor (alpha preserved)
    await page.goto(`${baseUrl}/tools/png-compressor/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 25000 });
    const [dl3] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-single-btn').click(),
    ]);
    const res3 = await readDownloadBuffer(dl3);
    const meta3 = await sharp(res3.buffer).metadata();
    assert.equal(meta3.format, 'png');
    assert.equal(meta3.hasAlpha, true);
    console.log(`Tool 3 (PNG quantized alpha): OK (${(res3.buffer.length / 1024).toFixed(1)} KB)`);

    const samples = Buffer.alloc(256 * 128 * 4);
    for (let i = 0; i < samples.length; i += 4) {
      samples[i] = 119; samples[i + 1] = 207; samples[i + 2] = 37;
      samples[i + 3] = [0, 1, 127, 255][(i >>> 2) % 4];
    }
    const sourceRgba = () => sharp(samples, { raw: { width: 256, height: 128, channels: 4 } });
    const insertPrivateChunk = (input, type) => {
      const kind = Buffer.from(type, 'ascii');
      const payload = Buffer.from('preserve me');
      const chunk = Buffer.alloc(12 + payload.length);
      chunk.writeUInt32BE(payload.length, 0);
      kind.copy(chunk, 4);
      payload.copy(chunk, 8);
      let crc = 0xffffffff;
      for (const byte of chunk.subarray(4, chunk.length - 4)) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
      chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4);
      return Buffer.concat([input.subarray(0, 33), chunk, input.subarray(33)]);
    };
    const originalDpiPng = await sourceRgba().png({ compressionLevel: 0 }).withMetadata({ density: 300 }).toBuffer();
    const dpiPng = insertPrivateChunk(originalDpiPng, 'vpAg');
    const unsafePng = insertPrivateChunk(originalDpiPng, 'vpAG');
    const interlacedPng = await sourceRgba().png({ progressive: true }).withMetadata({ density: 300 }).toBuffer();
    assert.equal(interlacedPng[28], 1);
    const readPngChunks = (input) => {
      const parts = [];
      for (let at = 8; at + 12 <= input.length;) {
        const end = at + 12 + input.readUInt32BE(at);
        parts.push({ kind: input.toString('ascii', at + 4, at + 8), raw: input.subarray(at, end), payload: input.subarray(at + 8, end - 4) });
        at = end;
      }
      return parts;
    };
    await page.goto(`${baseUrl}/tools/png-compressor/`, { waitUntil: 'networkidle' });
    await page.getByTestId('png-mode-lossless').click();
    const strictPngInput = page.getByTestId('file-input');
    await strictPngInput.setInputFiles([
      { name: 'strict-partial-alpha.png', mimeType: 'image/png', buffer: dpiPng },
      { name: 'strict-interlaced.png', mimeType: 'image/png', buffer: interlacedPng },
      { name: 'strict-unsafe-chunk.png', mimeType: 'image/png', buffer: unsafePng },
    ]);
    const strictRow = page.getByTestId('batch-item').filter({ hasText: 'strict-partial-alpha.png' });
    const [strictPngDownload] = await Promise.all([page.waitForEvent('download'), strictRow.getByTestId('download-single-btn').click()]);
    const optimizedPng = (await readDownloadBuffer(strictPngDownload)).buffer;
    assert.ok(optimizedPng.length < dpiPng.length, 'Strict must still shrink an intentionally under-compressed PNG');
    const beforeChunks = readPngChunks(dpiPng), afterChunks = readPngChunks(optimizedPng);
    assert.deepEqual(afterChunks.filter((c) => c.kind !== 'IDAT').map((c) => c.raw), beforeChunks.filter((c) => c.kind !== 'IDAT').map((c) => c.raw));
    const inflatePng = (parts) => inflateSync(Buffer.concat(parts.filter((c) => c.kind === 'IDAT').map((c) => c.payload)));
    assert.ok(inflatePng(beforeChunks).equals(inflatePng(afterChunks)), 'Filtered PNG samples must be identical including hidden RGB');
    assert.ok((await sharp(dpiPng).raw().toBuffer()).equals(await sharp(optimizedPng).raw().toBuffer()));
    assert.equal((await sharp(optimizedPng).metadata()).density, 300);
    const keptRow = page.getByTestId('batch-item').filter({ hasText: 'strict-interlaced.png' });
    await keptRow.getByText(/kept byte-for-byte/).waitFor();
    await keptRow.getByText('(unchanged size)', { exact: true }).waitFor();
    const [keptPngDownload] = await Promise.all([page.waitForEvent('download'), keptRow.getByTestId('download-single-btn').click()]);
    assert.ok((await readDownloadBuffer(keptPngDownload)).buffer.equals(interlacedPng));
    const unsafeRow = page.getByTestId('batch-item').filter({ hasText: 'strict-unsafe-chunk.png' });
    await unsafeRow.getByText(/kept byte-for-byte/).waitFor();
    const [unsafeDownload] = await Promise.all([page.waitForEvent('download'), unsafeRow.getByTestId('download-single-btn').click()]);
    assert.ok((await readDownloadBuffer(unsafeDownload)).buffer.equals(unsafePng), 'Unknown unsafe ancillary chunk forces a byte-exact original');
    assert.ok(afterChunks.some((c) => c.kind === 'vpAg'), 'Unknown safe ancillary chunk survived recompression');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log(`Strict PNG: ${dpiPng.length} → ${optimizedPng.length} bytes with unchanged samples, density and metadata; interlaced fallback exact`);

    // TOOL 4: Image Resizer (exact 512x512 + upscale guard)
    await page.goto(`${baseUrl}/tools/image-resizer/`, { waitUntil: 'networkidle' });
    const preset = page.getByTestId('preset-dim-512x512');
    assert.equal(await page.getByRole('button', { name: 'Exact pixels', pressed: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Contain', pressed: true, exact: true }).count(), 1);
    assert.equal(await preset.getAttribute('aria-pressed'), 'false');
    await preset.focus();
    await preset.press('Enter');
    assert.equal(await page.getByRole('button', { name: 'Cover (crop)', pressed: true }).count(), 1);
    assert.equal(await preset.getAttribute('aria-pressed'), 'true');
    await page.getByTestId('fit-mode-stretch').press('Space');
    assert.equal(await page.getByRole('button', { name: 'Stretch', pressed: true, exact: true }).count(), 1);
    assert.equal(await preset.getAttribute('aria-pressed'), 'false');
    assert.ok(!(await preset.getAttribute('class')).split(/\s+/).includes('is-active'));
    await page.getByRole('button', { name: 'By percentage' }).press('Enter');
    assert.equal(await page.getByRole('button', { name: 'By percentage', pressed: true }).count(), 1);
    await preset.click();
    for (const input of ['', '0', '2.5', '16385']) {
      await page.getByTestId('resize-width-input').fill(input);
      assert.equal(await page.getByTestId('file-input').isDisabled(), true);
    }
    await page.getByRole('button', { name: 'By percentage' }).click();
    assert.equal(await page.getByTestId('file-input').isEnabled(), true);
    await page.getByTestId('preset-dim-512x512').click();
    await page.getByText('Compare resize results before adding a photo', { exact: true }).click();
    await page.getByText('See the Cover crop window', { exact: true }).click();
    const cropNote = page.getByTestId('cover-crop-margins');
    assert.match(await cropNote.innerText(), /200 source pixels from each side/);
    await page.getByLabel('Original width (px)').fill('800');
    await page.getByLabel('Original height (px)').fill('1200');
    assert.match(await cropNote.innerText(), /200 source pixels from both the top and bottom/);
    await page.getByLabel('Original height (px)').fill('800');
    assert.match(await cropNote.innerText(), /no edges are cropped/);
    await page.getByText('Compare resize results before adding a photo', { exact: true }).click();
    await page.getByTestId('preset-dim-512x512').click();
    await page.getByTestId('file-input').setInputFiles(fixtures.largeJpg);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dl4] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-single-btn').click(),
    ]);
    const res4 = await readDownloadBuffer(dl4);
    const meta4 = await sharp(res4.buffer).metadata();
    assert.equal(meta4.width, 512);
    // Large is 1600x1200 (4:3), with aspect lock height is 384; verify upscale guard on 100x100:
    await page.getByTestId('file-input').setInputFiles(fixtures.smallJpg);
    await page.locator('[data-testid="batch-item"]').nth(1).getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dl4Small] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid="batch-item"]').nth(1).getByTestId('download-single-btn').click(),
    ]);
    const meta4Small = await sharp((await readDownloadBuffer(dl4Small)).buffer).metadata();
    assert.equal(meta4Small.width, 100, 'Prevent enlargement must keep small image at 100px');
    console.log(`Tool 4 (Image Resizer + upscale guard): OK (${meta4.width}x${meta4.height}, guarded=${meta4Small.width}x${meta4Small.height})`);

    // TOOL 5: JPG to WebP
    await page.goto(`${baseUrl}/tools/jpg-to-webp/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.largeJpg);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dl5] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-single-btn').click(),
    ]);
    const res5 = await readDownloadBuffer(dl5);
    const meta5 = await sharp(res5.buffer).metadata();
    assert.equal(meta5.format, 'webp');
    console.log(`Tool 5 (JPG to WebP): OK (${(res5.buffer.length / 1024).toFixed(1)} KB)`);

    // TOOL 6: WebP to JPG
    await page.goto(`${baseUrl}/tools/webp-to-jpg/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaWebp);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 20000 });
    const [dl6] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-single-btn').click(),
    ]);
    const res6 = await readDownloadBuffer(dl6);
    const meta6 = await sharp(res6.buffer).metadata();
    assert.equal(meta6.format, 'jpeg');
    console.log('Tool 6 (WebP to JPG with bg fill): OK');

    // TOOL 7: HEIC to JPG (Verify route + magic-byte rejection + real libheif WASM HEIC -> JPG decode)
    await page.goto(`${baseUrl}/tools/heic-to-jpg/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.corruptJpg);
    await page.locator('[role="alert"]:not(#__next-route-announcer__)').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByTestId('file-input').setInputFiles(fixtures.heicPhoto);
    await page.getByTestId('download-single-btn').waitFor({ state: 'visible', timeout: 45000 });
    const [dl7] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-single-btn').click(),
    ]);
    const res7 = await readDownloadBuffer(dl7);
    const meta7 = await sharp(res7.buffer).metadata();
    assert.equal(meta7.format, 'jpeg', 'Decoded HEIC export must be valid JPEG');
    assert.ok(meta7.width > 100 && meta7.height > 100);
    console.log(`Tool 7 (HEIC to JPG real WASM decode): OK (${meta7.width}x${meta7.height}, ${(res7.buffer.length / 1024).toFixed(1)} KB)`);

    // TOOL 8: Image to PDF
    await page.goto(`${baseUrl}/tools/image-to-pdf/`, { waitUntil: 'networkidle' });
    const brokenJpeg = { name: 'broken-image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) };
    const pdfFiles = await Promise.all([fixtures.portraitJpg, fixtures.alphaPng].map(async (file) => ({
      name: path.basename(file),
      mimeType: file.endsWith('.png') ? 'image/png' : 'image/jpeg',
      buffer: await fs.readFile(file),
    })));
    await page.getByTestId('file-input').setInputFiles([pdfFiles[0], brokenJpeg, pdfFiles[1]]);
    const pdfCards = page.getByTestId('pdf-page-card');
    await pdfCards.nth(1).waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(/Could not open broken-image\.jpg/).waitFor();
    await pdfCards.nth(1).getByRole('button', { name: /Move .* earlier/ }).click();
    await pdfCards.first().getByRole('img', { name: 'Page 1: alpha-logo.png', exact: true }).waitFor();
    const [dl8] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('generate-pdf-btn').click(),
    ]);
    const res8 = await readDownloadBuffer(dl8);
    assert.equal(res8.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    const pdfDoc = await PDFDocument.load(res8.buffer);
    assert.equal(pdfDoc.getPageCount(), 2, 'Generated PDF must contain 2 pages');
    const settings8 = page.getByTestId('pdf-page-size');
    const createPdf8 = page.getByTestId('generate-pdf-btn');
    const pdfBanner8 = page.getByTestId('pdf-result-banner');
    const saveAgain8 = page.getByRole('button', { name: 'Save again', exact: true });
    const [copy8] = await Promise.all([page.waitForEvent('download'), saveAgain8.click()]);
    assert.ok((await readDownloadBuffer(copy8)).buffer.equals(res8.buffer), 'Save again must download the identical PDF');
    await settings8.selectOption('fit');
    assert.equal(await pdfBanner8.count(), 0, 'Page settings must clear the previous download banner');
    await page.getByLabel('Margins', { exact: true }).selectOption('0');
    await page.getByLabel('Fit resolution (pixels per inch)').fill('300');
    await pdfCards.first().getByText('PDF page: 33.87 × 33.87 mm', { exact: true }).waitFor();
    const [fit8] = await Promise.all([page.waitForEvent('download'), createPdf8.click()]);
    const fitDoc8 = await PDFDocument.load((await readDownloadBuffer(fit8)).buffer);
    assert.deepEqual(fitDoc8.getPages().map((p) => p.getSize()), [
      { width: 96, height: 96 },
      { width: 192, height: 240 },
    ], 'Page dimensions must preserve 300 pixels per inch and the selected image order');
    await pdfCards.first().getByRole('button', { name: /Move .* later/ }).click();
    await pdfCards.first().getByRole('img', { name: 'Page 1: portrait.jpg', exact: true }).waitFor();
    assert.equal(await pdfBanner8.count(), 0);
    await settings8.selectOption('custom');
    await page.getByLabel('Custom width (mm)').fill('35');
    await page.getByLabel('Custom height (mm)').fill('40');
    await pdfCards.first().getByText('PDF page: 35 × 40 mm', { exact: true }).waitFor();
    await page.getByLabel('Margins', { exact: true }).selectOption('20');
    await page.getByText('Margins leave no room for the image. Choose a smaller margin or a larger page.', { exact: true }).waitFor();
    assert.ok(await createPdf8.isDisabled());
    await page.getByLabel('Margins', { exact: true }).selectOption('0');
    const [custom8] = await Promise.all([page.waitForEvent('download'), createPdf8.click()]);
    const customDoc8 = await PDFDocument.load((await readDownloadBuffer(custom8)).buffer);
    const customSize8 = customDoc8.getPage(0).getSize();
    assert.ok(Math.abs(customSize8.width * 25.4 / 72 - 35) < 0.001);
    assert.ok(Math.abs(customSize8.height * 25.4 / 72 - 40) < 0.001);
    await settings8.selectOption('fit');
    await page.getByTestId('file-input').setInputFiles({
      name: 'small-receipt.jpg', mimeType: 'image/jpeg', buffer: await sharp(fixtures.portraitJpg).resize(150, 50).jpeg().toBuffer(),
    });
    await pdfCards.nth(2).getByText('PDF page: 12.7 × 4.23 mm', { exact: true }).waitFor();
    const [tiny8] = await Promise.all([page.waitForEvent('download'), createPdf8.click()]);
    const tinyDoc8 = await PDFDocument.load((await readDownloadBuffer(tiny8)).buffer);
    assert.deepEqual(tinyDoc8.getPage(2).getSize(), { width: 36, height: 12 }, 'A tiny scan must not be grown to a one inch page');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const heicStill = await fs.readFile(fixtures.heicPhoto);
    // The checked-in real HEVC sample has four extent/codec/color properties and version-0 iloc.
    // Add an actual HEIF 90-degree irot property and associate it with the primary item.
    const rotatedSeed = Buffer.from(heicStill);
    const metaAt = rotatedSeed.indexOf('meta') - 4;
    const propsAt = rotatedSeed.indexOf('iprp') - 4;
    const propertyContainerAt = rotatedSeed.indexOf('ipco') - 4;
    const associationAt = rotatedSeed.indexOf('ipma') - 4;
    const associationEnd = associationAt + rotatedSeed.readUInt32BE(associationAt);
    const locationAt = rotatedSeed.indexOf('iloc') - 4;
    assert.equal(rotatedSeed.readUInt32BE(propertyContainerAt), 184);
    assert.equal(rotatedSeed[associationEnd - 5], 4);
    for (const [box, offset] of [[metaAt, 10], [propsAt, 10], [propertyContainerAt, 9], [associationAt, 1]]) {
      rotatedSeed.writeUInt32BE(rotatedSeed.readUInt32BE(box) + offset, box);
    }
    rotatedSeed[associationEnd - 5] = 5;
    for (const loc of [locationAt + 20, locationAt + 38]) {
      rotatedSeed.writeUInt32BE(rotatedSeed.readUInt32BE(loc) + 10, loc);
    }
    const rotatedStill = Buffer.concat([
      rotatedSeed.subarray(0, associationAt),
      Buffer.from([0, 0, 0, 9, 0x69, 0x72, 0x6f, 0x74, 1]),
      rotatedSeed.subarray(associationAt, associationEnd), Buffer.from([5]),
      rotatedSeed.subarray(associationEnd),
    ]);
    const typeBoxEnd = rotatedStill.readUInt32BE(0);
    for (let brand = 8; brand + 4 <= typeBoxEnd; brand += 4) {
      if (brand !== 12 && ['heic', 'heix', 'hevc', 'hevx'].includes(rotatedStill.toString('ascii', brand, brand + 4))) {
        rotatedStill.write('mif1', brand, 'ascii');
      }
    }
    const oversizedStill = Buffer.from(heicStill);
    oversizedStill.writeUInt32BE(17000, oversizedStill.indexOf('ispe') + 8);
    const normalizedUploads = [
      pdfFiles[0], pdfFiles[1],
      { name: 'upright.heic', mimeType: 'image/heic', buffer: heicStill },
      { name: 'rotated.heif', mimeType: 'image/heif', buffer: rotatedStill },
      { name: 'small-alpha.webp', mimeType: 'image/webp', buffer: await sharp(fixtures.alphaPng).resize(120, 180).webp().toBuffer() },
      { name: 'bad-pixels.heic', mimeType: 'image/heic', buffer: heicStill.subarray(0, 440) },
      { name: 'too-wide.heic', mimeType: 'image/heic', buffer: oversizedStill },
    ];
    await page.goto(`${baseUrl}/tools/image-to-pdf/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(normalizedUploads);
    await pdfCards.nth(4).waitFor({ timeout: 30000 });
    await page.getByText(/Could not open bad-pixels\.heic/).waitFor();
    await page.getByText(/limit for too-wide\.heic/).waitFor();
    assert.equal(await pdfCards.count(), 5);
    await settings8.selectOption('fit');
    await page.getByLabel('Fit resolution (pixels per inch)').fill('72');
    await page.getByLabel('Margins', { exact: true }).selectOption('0');
    const rotatedCard = pdfCards.filter({ hasText: 'rotated.heif' });
    await rotatedCard.getByRole('button', { name: 'Move rotated.heif earlier' }).click();
    await pdfCards.nth(2).getByRole('img', { name: 'Page 3: rotated.heif' }).waitFor();
    const [mixedPdfDownload] = await Promise.all([page.waitForEvent('download'), createPdf8.click()]);
    const mixedPdf = await PDFDocument.load((await readDownloadBuffer(mixedPdfDownload)).buffer);
    assert.deepEqual(mixedPdf.getPages().map((p) => p.getSize()), [
      { width: 800, height: 1000 }, { width: 400, height: 400 },
      { width: 256, height: 384 }, { width: 384, height: 256 }, { width: 120, height: 180 },
    ]);
    const imageStreams = mixedPdf.getPage(0).node.normalizedEntries().XObject;
    const originalJpeg = mixedPdf.context.lookup(imageStreams.get(imageStreams.keys()[0]), PDFRawStream);
    assert.ok(Buffer.from(originalJpeg.getContents()).equals(pdfFiles[0].buffer), 'Original JPG must stay byte-identical when embedded');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log('Real HEIC and rotated HEIF remained renderable, ordered and correctly sized with PNG/JPG; corrupt and oversized inputs skipped.');

    console.log(`Tool 8 (Image to PDF): OK (2 pages, ${(res8.buffer.length / 1024).toFixed(1)} KB)`);

    // TOOL 9: Passport Photo Maker
    await page.goto(`${baseUrl}/tools/passport-photo-maker/`, { waitUntil: 'networkidle' });
    await page.getByTestId('passport-preset-select').selectOption('india-passport-seva-digital');
    await page.getByTestId('file-input').setInputFiles(fixtures.portraitJpg);
    await page.getByTestId('passport-export-single').waitFor({ state: 'visible' });
    const [dl9Single] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('passport-export-single').click(),
    ]);
    const res9Single = await readDownloadBuffer(dl9Single);
    const meta9Single = await sharp(res9Single.buffer).metadata();
    assert.equal(meta9Single.width, 630);
    assert.equal(meta9Single.height, 810);
    await page.getByText(/Passpor[t] Seva specifies 630×810 pixels and an unaltered color photo/).waitFor();
    const officialPhotoSource = page.getByRole('link', { name: 'Passport Seva photo guidelines (PDF)', exact: true });
    assert.match(await officialPhotoSource.getAttribute('href'), /Guidelines_for_ICAO_Compliant_Photographs_for_Passport_Applications\.pdf$/);
    await page.getByText('Can I change the background to white?', { exact: true }).click();
    await page.getByText(/retake the photo against a plain white background instead of replacing it digitally/).waitFor();
    assert.equal(await page.getByText(/between 10 KB and 250 KB/).count(), 0);

    const [dl9Sheet] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('passport-export-4x6').click(),
    ]);
    const res9Sheet = await readDownloadBuffer(dl9Sheet);
    const meta9Sheet = await sharp(res9Sheet.buffer).metadata();
    assert.equal(meta9Sheet.width, 1800);
    assert.equal(meta9Sheet.height, 1200);
    const info9 = page.getByTestId('passport-output-info');
    await page.getByText(/4X6 print sheet/).waitFor();
    await page.getByTestId('passport-preset-select').selectOption('custom');
    assert.equal(await info9.count(), 0, 'Preset changes must remove the prior print artifact and details');
    assert.equal(await page.getByAltText('Printable passport photo').count(), 0);

    let printDownloads = 0;
    const countPrintDownloads = () => { printDownloads++; };
    page.on('download', countPrintDownloads);
    await page.evaluate(() => {
      window.print = () => {
        const image = document.querySelector('img[alt="Printable passport photo"]');
        document.documentElement.dataset.testPrintSize = `${image?.naturalWidth}×${image?.naturalHeight}`;
      };
    });
    await page.getByRole('button', { name: 'Print at Actual Size', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.testPrintSize === '413×531');
    assert.equal(printDownloads, 0, 'Printing a current photo must not auto-download a second file');
    page.off('download', countPrintDownloads);
    await page.getByTestId('file-input').setInputFiles({
      name: 'invalid-portrait.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
    });
    await page.getByText('This photo could not be read. Try a complete JPG, PNG or WebP file.', { exact: true }).waitFor();
    assert.equal(await info9.count(), 0);
    assert.equal(await page.getByAltText('Printable passport photo').count(), 0);
    assert.ok(await page.getByTestId('passport-export-single').isDisabled());
    assert.ok(await page.getByTestId('passport-export-4x6').isDisabled());
    assert.ok(await page.getByTestId('passport-export-a4').isDisabled());
    assert.ok(await page.getByRole('button', { name: 'Print at Actual Size', exact: true }).isDisabled());

    await page.getByTestId('file-input').setInputFiles(fixtures.portraitJpg);
    const [recoveredPassport] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('passport-export-single').click(),
    ]);
    const recoveredMeta = await sharp((await readDownloadBuffer(recoveredPassport)).buffer).metadata();
    assert.deepEqual([recoveredMeta.width, recoveredMeta.height], [413, 531]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log(`Tool 9 (Passport Digital 630x810 + 4x6 Sheet 1800x1200): OK`);

    // TOOL 10: Signature Resizer
    await page.goto(`${baseUrl}/tools/signature-resizer/`, { waitUntil: 'networkidle' });
    await page.getByTestId('sig-preset-select').selectOption('ibps-signature');
    await page.getByTestId('file-input').setInputFiles(fixtures.sigJpg);
    const [dl10Ibps] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('sig-download-btn').click(),
    ]);
    const res10Ibps = await readDownloadBuffer(dl10Ibps);
    const meta10Ibps = await sharp(res10Ibps.buffer).metadata();
    assert.equal(meta10Ibps.width, 140);
    assert.equal(meta10Ibps.height, 60);
    assert.ok(res10Ibps.buffer.length >= 10_000 && res10Ibps.buffer.length <= 20_000, `IBPS byte size ${res10Ibps.buffer.length} out of 10-20KB band`);

    // Test RRB strict 30-49 KB band
    await page.getByTestId('sig-preset-select').selectOption('rrb-signature');
    const [dl10Rrb] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('sig-download-btn').click(),
    ]);
    const res10Rrb = await readDownloadBuffer(dl10Rrb);
    assert.ok(res10Rrb.buffer.length >= 30_000 && res10Rrb.buffer.length <= 49_000, `RRB byte size ${res10Rrb.buffer.length} out of 30-49KB band`);
    console.log(`Tool 10 (Signature IBPS ${(res10Ibps.buffer.length / 1024).toFixed(1)}KB & RRB ${(res10Rrb.buffer.length / 1024).toFixed(1)}KB): OK`);

    // The original-file view uses the actual bytes, including the portal's decimal boundaries.
    const padJpegFixture = (jpeg, target) => {
      const segments = [];
      let missing = target - jpeg.length;
      assert.ok(missing >= 4);
      while (missing > 0) {
        let size = Math.min(missing, 65_537);
        if (missing > size && missing - size < 4) size -= 4;
        const comment = Buffer.alloc(size);
        comment[0] = 0xff;
        comment[1] = 0xfe;
        comment.writeUInt16BE(size - 2, 2);
        segments.push(comment);
        missing -= size;
      }
      return Buffer.concat([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)]);
    };
    const tinyJpeg = await fs.readFile(fixtures.smallJpg);
    await page.getByTestId('sig-preset-select').selectOption('nta-jee-signature');
    await page.getByText('The export dimensions are an editor default, not an NTA upload rule.', { exact: true }).waitFor();
    await page.locator('summary').filter({ hasText: 'Photo and ink requirements' }).click();
    assert.equal(await page.getByRole('link', { name: /NTA JEE Main 2027 bulletin/ }).getAttribute('href'), 'https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/202610241890224107.pdf#page=9');
    async function checkSignatureBoundary(size, message) {
      const image = padJpegFixture(tinyJpeg, size);
      assert.equal(image.length, size);
      await page.getByTestId('file-input').setInputFiles({ name: `signature-${size}.jpg`, mimeType: 'image/jpeg', buffer: image });
      await page.getByText(`JPG · ${size.toLocaleString('en-US')} bytes · 100 × 100 px`, { exact: true }).waitFor();
      const fileCheck = page.getByTestId('sig-input-check');
      await fileCheck.getByText(message, { exact: true }).waitFor();
    }
    for (const [size, message] of [
      [9_999, 'The file is smaller than the minimum.'],
      [10_000, 'Matches the selected file type and byte range.'],
      [100_000, 'Matches the selected file type and byte range.'],
      [100_001, 'The file is larger than the maximum.'],
    ]) await checkSignatureBoundary(size, message);
    const disguisedPng = await sharp(tinyJpeg).png().toBuffer();
    await page.getByTestId('file-input').setInputFiles({ name: 'not-a-jpeg.jpg', mimeType: 'image/jpeg', buffer: disguisedPng });
    await page.getByText('The file is not a JPG/JPEG.', { exact: true }).waitFor();
    await page.getByTestId('sig-preset-select').selectOption('ssc-signature');
    await checkSignatureBoundary(20_000, 'Matches the selected file type and byte range.');
    await checkSignatureBoundary(20_001, 'The file is larger than the maximum.');

    // Check a genuine mobile download and clear the old result when settings change.
    await page.setViewportSize({ width: 320, height: 780 });
    await page.getByTestId('sig-preset-select').selectOption('nta-jee-signature');
    const [jeeDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('sig-download-btn').click()]);
    const jeeOutput = (await readDownloadBuffer(jeeDownload)).buffer;
    const jeeMetadata = await sharp(jeeOutput).metadata();
    assert.equal(jeeMetadata.format, 'jpeg');
    assert.equal(jeeMetadata.width, 350);
    assert.equal(jeeMetadata.height, 150);
    assert.equal(jeeMetadata.density, 200);
    assert.ok(jeeOutput.length >= 10_000 && jeeOutput.length <= 100_000);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Signature check must fit a 320px phone');
    await page.getByTestId('sig-preset-select').selectOption('custom');
    await page.getByTestId('sig-result-card').waitFor({ state: 'hidden' });
    await page.locator('#sig-w').fill('2000');
    await page.locator('#sig-h').fill('600');
    await page.locator('#sig-minkb').fill('1.001');
    await page.locator('#sig-maxkb').fill('1.001');
    assert.ok(await page.getByTestId('sig-download-btn').isDisabled(), 'A fractional range with no whole byte cannot export');
    await page.locator('#sig-minkb').fill('1');
    await page.locator('#sig-maxkb').fill('1');
    let unexpectedDownload = false;
    page.on('download', () => { unexpectedDownload = true; });
    await page.getByTestId('sig-download-btn').click();
    await page.getByText('Not ready for this upload', { exact: true }).waitFor();
    assert.equal(unexpectedDownload, false, 'A failed check must not automatically download');
    const [manualDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download anyway (not ready for upload)' }).click(),
    ]);
    assert.match(manualDownload.suggestedFilename(), /-unchecked\.jpg$/);
    await page.setViewportSize({ width: phoneWidth || 1440, height: 780 });
    console.log('Signature browser preflight, decimal boundaries, mobile export, and failed-download guard: OK');

    await page.goto(`${baseUrl}/tools/signature-resizer/`, { waitUntil: 'networkidle' });
    const preset10 = page.getByTestId('sig-preset-select');
    const width10 = page.getByLabel('Editor width (px)', { exact: true });
    const height10 = page.getByLabel('Editor height (px)', { exact: true });
    await preset10.selectOption('ssc-signature');
    await page.getByText('709 × 236 px is an editable starting size, not an SSC upload rule.', { exact: true }).waitFor();
    assert.equal(await width10.inputValue(), '709');
    assert.equal(await height10.inputValue(), '236');
    await page.getByText('Photo and ink requirements', { exact: true }).click();
    await page.getByText(/§9\.6 says about 6 × 2 cm, while the Annexure IV walk-through says about 4 × 2 cm/).waitFor();
    assert.match(await page.getByRole('link', { name: /CGL 2026 notice, §9\.6/ }).getAttribute('href'), /Notice_of_adv_cgl_2026\.pdf#page=18$/);
    assert.match(await page.getByRole('link', { name: 'Annexure IV walk-through (page 71)' }).getAttribute('href'), /Notice_of_adv_cgl_2026\.pdf#page=71$/);
    await width10.fill('600');
    await height10.fill('200');
    await page.getByTestId('file-input').setInputFiles(fixtures.sigJpg);
    const [sscEnc] = await Promise.all([page.waitForEvent('download'), page.getByTestId('sig-download-btn').click()]);
    const sscFinal = (await readDownloadBuffer(sscEnc)).buffer;
    const sscMeta = await sharp(sscFinal).metadata();
    assert.deepEqual([sscMeta.format, sscMeta.width, sscMeta.height], ['jpeg', 600, 200]);
    assert.ok(sscFinal.length >= 10_000 && sscFinal.length <= 20_000);
    console.log(`SSC edited-size output: ${sscMeta.width}×${sscMeta.height}, ${sscFinal.length} bytes`);

    await preset10.selectOption('nta-neet-signature');
    assert.equal(await width10.inputValue(), '275');
    assert.equal(await height10.inputValue(), '118');
    await page.getByText('NEET UG 2026 does not specify signature pixel dimensions. These are editable Squeezo defaults.', { exact: true }).waitFor();
    const sourceSig = await sharp(fixtures.sigJpg).resize(240).jpeg({ quality: 60 }).toBuffer();
    const withSignatureBytes = (bytes) => {
      let remaining = bytes - sourceSig.length;
      const parts = [sourceSig.subarray(0, 2)];
      while (remaining > 0) {
        const length = remaining > 65537 ? 60_000 : remaining;
        assert.ok(length >= 4);
        const padding = Buffer.alloc(length);
        padding.set([255, 254]);
        padding.writeUInt16BE(length - 2, 2);
        parts.push(padding);
        remaining -= length;
      }
      return Buffer.concat([...parts, sourceSig.subarray(2)]);
    };
    const neetDetails = page.locator('details').filter({ hasText: 'Photo and ink requirements' });
    if (!await neetDetails.evaluate((details) => details.open)) await neetDetails.locator('summary').click();
    assert.match(await page.getByRole('link', { name: /NEET UG 2026 Information Bulletin/ }).getAttribute('href'), /202602231394640855\.pdf#page=21$/);
    await page.getByTestId('file-input').setInputFiles({ name: 'neet-too-small.jpg', mimeType: 'image/jpeg', buffer: withSignatureBytes(9_999) });
    await page.getByText(/JPG · 9,999 bytes/).waitFor();
    await page.getByTestId('sig-input-issues').getByText('The file is smaller than the minimum.', { exact: true }).waitFor();
    await page.getByTestId('file-input').setInputFiles({ name: 'neet-50k.jpg', mimeType: 'image/jpeg', buffer: withSignatureBytes(50_000) });
    await page.getByText(/JPG · 50,000 bytes/).waitFor();
    await page.getByText('Matches the selected file type and byte range.', { exact: true }).waitFor();
    await page.getByTestId('file-input').setInputFiles({ name: 'neet-at-limit.jpg', mimeType: 'image/jpeg', buffer: withSignatureBytes(100_000) });
    await page.getByText(/JPG · 100,000 bytes/).waitFor();
    await page.getByText('Matches the selected file type and byte range.', { exact: true }).waitFor();
    await page.getByTestId('file-input').setInputFiles({ name: 'neet-above-limit.jpg', mimeType: 'image/jpeg', buffer: withSignatureBytes(100_001) });
    await page.getByText(/JPG · 100,001 bytes/).waitFor();
    await page.getByTestId('sig-input-issues').getByText('The file is larger than the maximum.', { exact: true }).waitFor();
    await width10.fill('300');
    await height10.fill('130');
    const [neetEnc] = await Promise.all([page.waitForEvent('download'), page.getByTestId('sig-download-btn').click()]);
    const neetFinal = (await readDownloadBuffer(neetEnc)).buffer;
    const neetMeta = await sharp(neetFinal).metadata();
    assert.deepEqual([neetMeta.format, neetMeta.width, neetMeta.height], ['jpeg', 300, 130]);
    assert.ok(neetFinal.length >= 10_000 && neetFinal.length <= 100_000);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log(`NEET UG 2026: real 50,000-byte input passed, 9,999 failed; ${neetMeta.width}×${neetMeta.height} JPG ${neetFinal.length} bytes`);

    // TOOL 11: Metadata Remover (EXIF + GPS verification)
    await page.goto(`${baseUrl}/tools/remove-image-metadata/`, { waitUntil: 'networkidle' });
    // Observe actual revocation without fetching a revoked URL, which Chromium
    // reports as a failed resource even when the fetch rejection is caught.
    await page.evaluate(() => {
      const revoke = URL.revokeObjectURL.bind(URL);
      window.revokedPreviewUrls = new Set();
      URL.revokeObjectURL = url => {
        revoke(url);
        window.revokedPreviewUrls.add(url);
      };
    });
    await page.getByRole('button', { name: 'Try a sample image' }).click();
    const metaPreview = page.locator('img[src^="blob:"]');
    await metaPreview.waitFor({ state: 'visible' });
    const beforeNav = await metaPreview.getAttribute('src');
    assert.ok(await page.evaluate(async url => (await fetch(url)).ok, beforeNav));
    await page.locator('header a.site-brand').click();
    await page.waitForURL(baseUrl + '/');
    await page.waitForFunction(url => window.revokedPreviewUrls.has(url), beforeNav);
    await page.goBack();
    await page.getByRole('button', { name: 'Try a sample image' }).click();
    await metaPreview.waitFor({ state: 'visible' });
    const beforeClear = await metaPreview.getAttribute('src');
    assert.notEqual(beforeClear, beforeNav);
    await page.getByRole('button', { name: 'Clear image', exact: true }).click();
    await page.waitForFunction(url => window.revokedPreviewUrls.has(url), beforeClear);
    await page.getByTestId('file-input').setInputFiles(fixtures.gpsJpg);
    await page.getByTestId('gps-warning-banner').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('View detected tags', { exact: true }).click();
    assert.ok(await page.locator('.metadata-tag-table').evaluate((table) => (
      table.scrollWidth <= table.parentElement.clientWidth + 1
    )), 'Metadata values must fit within the table');
    await page.getByTestId('strip-all-btn').click();
    await page.getByTestId('metadata-after-audit').waitFor({ state: 'visible', timeout: 10000 });
    const afterCount = await page.getByTestId('after-tag-count').innerText();
    assert.equal(afterCount.trim(), '0');
    const [dl11] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('metadata-download-btn').click(),
    ]);
    const res11 = await readDownloadBuffer(dl11);
    const parsedClean = await exifr.parse(res11.buffer, { gps: true, exif: true }).catch(() => undefined);
    assert.equal(parsedClean, undefined, 'Downloaded cleaned JPG must have 0 EXIF/GPS tags');
    console.log('Tool 11 (Metadata Remover GPS & EXIF verified stripped): OK');

    // TOOL 12: Favicon Generator
    await page.goto(`${baseUrl}/tools/favicon-generator/`, { waitUntil: 'networkidle' });
    await page.getByTestId('favicon-monogram-input').fill('BS');
    const [dl12] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('favicon-download-zip').click(),
    ]);
    const res12 = await readDownloadBuffer(dl12);
    const zip12 = await JSZip.loadAsync(res12.buffer);
    const expectedFiles = [
      'favicon.ico',
      'favicon-16x16.png',
      'favicon-32x32.png',
      'favicon.svg',
      'apple-touch-icon.png',
      'android-chrome-192x192.png',
      'android-chrome-512x512.png',
      'android-chrome-maskable-512x512.png',
      'site.webmanifest',
    ];
    for (const f of expectedFiles) {
      assert.ok(zip12.files[f], `Favicon ZIP missing ${f}`);
    }
    const icoBuf = await zip12.files['favicon.ico'].async('nodebuffer');
    assert.equal(icoBuf[0], 0);
    assert.equal(icoBuf[2], 1);
    assert.equal(icoBuf[4], 3);
    const manifestJson = JSON.parse(await zip12.files['site.webmanifest'].async('string'));
    assert.equal(manifestJson.icons.length, 3);
    console.log('Tool 12 (Favicon Generator 9-file ZIP + binary ICO + manifest): OK');

    // TOOL 13: Background removal with locally served real model and exported alpha.
    const modelRequests = [];
    const trackModelRequest = (request) => {
      if (/\/models\//.test(request.url())) modelRequests.push(request.url());
    };
    page.on('request', trackModelRequest);
    await page.goto(`${baseUrl}/tools/remove-image-background/`, { waitUntil: 'networkidle' });
    await page.locator('.cutout-example-photos img').last().waitFor();
    const examples = await page.locator('.cutout-example-photos img').evaluateAll((images) =>
      images.map((image) => image.complete && image.naturalWidth > 0)
    );
    assert.deepEqual(examples, [true, true], 'Both before and after examples must render on arrival');
    const sampleImages = await page.locator('.cutout-example-photos img').evaluateAll(images => images.map(i => ({
      src: i.getAttribute('src'), srcset: i.getAttribute('srcset'), selected: i.currentSrc,
    })));
    assert.equal(sampleImages[0].src, '/examples/background-original.webp');
    assert.equal(sampleImages[0].srcset, null, 'The original must prime the actual sample input');
    assert.equal(sampleImages[1].src, '/examples/background-cutout.webp');
    assert.match(sampleImages[1].srcset, /background-cutout-176\.webp 176w/);

    assert.equal(modelRequests.length, 0, 'The model must stay off the initial request path');
    const hasF16 = await page.evaluate(async () => Boolean((await navigator.gpu?.requestAdapter())?.features.has('shader-f16')));
    assert.equal(await page.locator('.cutout-quality').count(), hasF16 ? 1 : 0, 'Edge detail choice only appears on capable GPUs');
    await page.getByRole('button', { name: 'Try a sample' }).click();
    const saveCutout = () => Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download image' }).click({ timeout: 45000 }),
    ]).then(([download]) => readDownloadBuffer(download));
    const primaryExport = page.getByRole('button', { name: 'Download image', exact: true });
    await primaryExport.waitFor({ timeout: 45000 });
    await primaryExport.focus();
    const [firstKeyboardExport] = await Promise.all([page.waitForEvent('download'), primaryExport.press('Enter')]);
    const cutout = await readDownloadBuffer(firstKeyboardExport);
    assert.ok(await primaryExport.evaluate(el => el === document.activeElement), 'A keyboard download must keep focus on its button');
    assert.ok(modelRequests.every((url) => new URL(url).origin === baseUrl));
    assert.ok(modelRequests.some((url) => url.endsWith('/models/u2netp.onnx')));
    const cutoutPixels = await sharp(cutout.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x, y) => cutoutPixels.data[(y * cutoutPixels.info.width + x) * 4 + 3];
    assert.equal(cutoutPixels.info.width, 432);
    assert.equal(cutoutPixels.info.height, 400);
    await page.getByText('Trim transparent margins', { exact: true }).click();
    const cropped = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download trimmed PNG', exact: true }).click(),
    ]).then(([download]) => readDownloadBuffer(download));
    assert.equal(cropped.filename, 'coffee-beans-trimmed-cutout.png');
    let left = cutoutPixels.info.width, right = -1, top = cutoutPixels.info.height, bottom = -1;
    for (let y = 0; y < cutoutPixels.info.height; y++) for (let x = 0; x < cutoutPixels.info.width; x++) {
      if (alphaAt(x, y) === 0) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const cropRect = { left, top, width: right - left + 1, height: bottom - top + 1 };
    const expectedCrop = await sharp(cutout.buffer).extract(cropRect).ensureAlpha().raw().toBuffer();
    const actualCrop = await sharp(cropped.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([actualCrop.info.width, actualCrop.info.height], [cropRect.width, cropRect.height]);
    assert.ok(actualCrop.data.equals(expectedCrop), 'Trim must keep every nonzero alpha and interior RGBA value');
    await page.getByText('Frame the subject on a white square', { exact: true }).click();
    const framed = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download square PNG' }).click()]).then(([download]) => readDownloadBuffer(download));
    assert.equal(framed.filename, 'coffee-beans-square-cutout.png');
    const framePx = await sharp(framed.buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const long = Math.max(cropRect.width, cropRect.height);
    const side = long + 2 * Math.ceil(long / 8); // sample stays at natural size
    assert.deepEqual([framePx.info.width, framePx.info.height], [side, side]);
    const offX = Math.floor((side - cropRect.width) / 2), offY = Math.floor((side - cropRect.height) / 2);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const i = (y*side+x)*4;
      assert.equal(framePx.data[i+3],255);
      const sx = x-offX, sy = y-offY;
      if(sx < 0 || sx >= cropRect.width || sy < 0 || sy >= cropRect.height) { assert.equal(framePx.data.readUInt32BE(i),0xffffffff); continue; }
      const j = (sy*cropRect.width+sx)*4;
      for(let c=0;c<3;c++) assert.ok(Math.abs(framePx.data[i+c] - (255 + (expectedCrop[j+c]-255)*expectedCrop[j+3]/255)) <= 2);
    }
    const bean = { x: 233, y: 191 };
    assert.ok(alphaAt(12, 12) < 15 && alphaAt(bean.x, bean.y) > 180, 'Model must remove the background and keep the beans');
    const display = page.getByRole('combobox', { name: 'Preview display' });
    await display.selectOption('mask');
    await page.getByText('Export a black-and-white stencil', { exact: true }).click();
    const cutoff = page.getByRole('slider', { name: /Opacity cutoff/ });
    const stencilStage = page.locator('.cutout-stage--stencil canvas');
    await stencilStage.waitFor();
    for (const [key, threshold] of [[null, 128], ['Home', 1], ['End', 255]]) {
      if (key) await cutoff.press(key);
      assert.equal(await cutoff.inputValue(), String(threshold));
      const stencil = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download stencil PNG', exact: true }).click(),
      ]).then(([download]) => readDownloadBuffer(download));
      assert.equal(stencil.filename, `coffee-beans-stencil-${threshold}.png`);
      const pixels = await sharp(stencil.buffer).ensureAlpha().raw().toBuffer();
      assert.equal(pixels.length, cutoutPixels.data.length);
      // A native-sized rendered preview must match the PNG. The locator screenshot
      // rounds fractional CSS bounds outwards, so it may include one border pixel.
      await stencilStage.scrollIntoViewIfNeeded();
      const box = await stencilStage.boundingBox();
      if (box?.width === cutoutPixels.info.width && box.height === cutoutPixels.info.height) {
        const shot = await stencilStage.screenshot({ scale: 'css' });
        const size = await sharp(shot).metadata();
        const rgb = await sharp(stencil.buffer).removeAlpha().raw().toBuffer();
        let matches = false;
        for (let top = 0; top <= Math.min(1, size.height - box.height); top++) {
          for (let left = 0; left <= Math.min(1, size.width - box.width); left++) {
            const visible = await sharp(shot).extract({ left, top, width: box.width, height: box.height }).removeAlpha().raw().toBuffer();
            matches ||= visible.equals(rgb);
          }
        }
        assert.ok(matches, `Live stencil must match export at cutoff ${threshold}`);
      }
      for (let i = 0; i < pixels.length; i += 4) {
        const v = cutoutPixels.data[i + 3] >= threshold ? 255 : 0;
        assert.ok(pixels[i] === v && pixels[i + 1] === v && pixels[i + 2] === v && pixels[i + 3] === 255);
      }
    }
    // Reject only the window decoder; successful worker inference remains a prerequisite.
    await page.evaluate(() => {
      window.__savedBitmap = window.createImageBitmap;
      window.createImageBitmap = async () => { throw new Error('Simulated unsupported window overload'); };
    });
    try {
      const fallbackFull = await saveCutout();
      const fallbackTrim = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download trimmed PNG', exact: true }).click(),
      ]).then(([dl]) => readDownloadBuffer(dl));
      assert.ok(fallbackFull.buffer.equals(cutout.buffer));
      assert.ok(fallbackTrim.buffer.equals(cropped.buffer));
    } finally { await page.evaluate(() => { window.createImageBitmap = window.__savedBitmap; delete window.__savedBitmap; }); }
    await display.selectOption('inverse');
    const inverse = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download background mask PNG', exact: true }).click(),
    ]).then(([download]) => readDownloadBuffer(download));
    assert.equal(inverse.filename, 'coffee-beans-background-mask.png');
    const bgMask = await sharp(inverse.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(bgMask.info.width, cutoutPixels.info.width);
    assert.equal(bgMask.info.height, cutoutPixels.info.height);
    for (let i = 0; i < bgMask.data.length; i += 4) {
      const expected = 255 - cutoutPixels.data[i + 3];
      assert.ok(bgMask.data[i] === expected && bgMask.data[i + 1] === expected &&
        bgMask.data[i + 2] === expected && bgMask.data[i + 3] === 255, 'Background mask must complement final cutout opacity');
    }
    await display.selectOption('checkerboard');
    const copy = page.getByRole('button', { name: 'Copy PNG', exact: true });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
    async function copyCutout() {
      await copy.click();
      await page.getByText('PNG copied. Paste it into another app.', { exact: true }).waitFor();
      const bytes = await page.evaluate(async () => {
        const items = await navigator.clipboard.read();
        const item = items.find((value) => value.types.includes('image/png'));
        if (!item) throw new Error('Missing image/png clipboard item');
        return Array.from(new Uint8Array(await (await item.getType('image/png')).arrayBuffer()));
      });
      return sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    }
    const copied = await copyCutout();
    assert.deepEqual([copied.info.width, copied.info.height], [432, 400]);
    assert.ok(copied.data[12 * (432 + 1) * 4 + 3] < 15, 'Copy must preserve transparent pixels');
    assert.ok(copied.data[(191 * 432 + 233) * 4 + 3] > 180, 'Copy must preserve the subject');
    assert.equal(await page.getByTestId('cutout-output-size').textContent(), 'Export size: 432 × 400 px');
    await page.getByRole('button', { name: 'Original', exact: true }).click();
    await page.getByRole('img', { name: 'Original image' }).waitFor();

    await page.getByText('Refine edges', { exact: true }).click();
    await page.getByRole('button', { name: 'Brush on image' }).click();
    const canvas = page.getByRole('img', { name: 'Background removal preview' });
    await canvas.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const frame = await canvas.boundingBox();
    const brushX = frame.x + frame.width * bean.x / cutoutPixels.info.width;
    const brushY = frame.y + frame.height * bean.y / cutoutPixels.info.height;
    if (phoneWidth) {
      const touch = await page.context().newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: brushX, y: brushY }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: brushX + 6, y: brushY }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    } else {
      await page.mouse.move(brushX, brushY);
      await page.mouse.down();
      await page.mouse.move(brushX + 6, brushY, { steps: 3 });
      await page.mouse.up();
    }
    const undo = page.getByRole('button', { name: 'Undo brush stroke' });
    assert.ok(await undo.isEnabled());
    const refined = await saveCutout();
    const refinedPixels = await sharp(refined.buffer).ensureAlpha().raw().toBuffer();
    assert.ok(refinedPixels[(bean.y * cutoutPixels.info.width + bean.x) * 4 + 3] < 30);
    const refinedCopy = await copyCutout();
    assert.ok(refinedCopy.data[(bean.y * cutoutPixels.info.width + bean.x) * 4 + 3] < 30, 'Copy must include brush edits');
    const redoStroke = page.getByRole('button', { name: 'Redo brush stroke' });
    await undo.focus();
    await page.keyboard.press('Enter');
    assert.ok(await redoStroke.evaluate((node) => document.activeElement === node));
    await page.keyboard.press('Space');
    assert.ok(await undo.evaluate((node) => document.activeElement === node));
    await page.keyboard.press('Enter');
    assert.ok(await redoStroke.isEnabled());

    const modelPhoto = path.join(process.cwd(), 'scripts/fixtures/photo-beans-hand.jpg');
    await page.getByTestId('file-input').setInputFiles(modelPhoto);
    await page.getByRole('button', { name: 'Download ZIP' }).waitFor({ timeout: 45000 });
    assert.equal(modelRequests.filter((url) => url.endsWith('/models/u2netp.onnx')).length, 1, 'Reuse the model during batch edits');
    await page.getByRole('button', { name: 'White', exact: true }).click();
    await page.getByLabel('Download format').selectOption('jpeg');
    const whiteCopy = await copyCutout();
    assert.deepEqual(Array.from(whiteCopy.data.subarray(12 * (432 + 1) * 4, 12 * (432 + 1) * 4 + 4)), [255, 255, 255, 255],
      'Copy still returns a PNG with the selected background, independently of the download format');
    const [cutoutZipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download ZIP' }).click(),
    ]);
    const cutoutZip = await JSZip.loadAsync((await readDownloadBuffer(cutoutZipDownload)).buffer);
    assert.equal(Object.keys(cutoutZip.files).length, 2);
    for (const entry of Object.values(cutoutZip.files)) {
      assert.equal((await sharp(await entry.async('nodebuffer')).metadata()).format, 'jpeg');
    }
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'write', { configurable: true, value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) });
    });
    await copy.click();
    await page.getByText('Could not copy the PNG. Download the image instead.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Download image' }).waitFor();
    const widthBeforeCutoutCheck = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 780 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await copy.boundingBox()).height >= 44);
    if (widthBeforeCutoutCheck) await page.setViewportSize(widthBeforeCutoutCheck);
    console.log('Tool 13 (local model, real PNG clipboard, permission fallback, 320px layout, brush, ZIP): OK');

    // High-detail path: fake a shader-f16 GPU, block the Hugging Face download, and require a clean fallback.
    const hqContext = await browser.newContext({ acceptDownloads: true });
    await hqContext.addInitScript(() => {
      const fake = { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) };
      Object.defineProperty(Navigator.prototype, 'gpu', { get: () => fake, configurable: true });
    });
    const hfRequests = [];
    await hqContext.route(/huggingface\.co|\.hf\.co/, (route) => { hfRequests.push(route.request().url()); return route.abort(); });
    const hqPage = await hqContext.newPage();
    const hqErrors = [];
    hqPage.on('pageerror', (error) => hqErrors.push(error.message));
    await hqPage.goto(`${baseUrl}/tools/remove-image-background/`, { waitUntil: 'networkidle' });
    const quality = hqPage.locator('.cutout-quality');
    await quality.waitFor();
    assert.equal(await quality.getByRole('button', { name: 'High' }).getAttribute('aria-pressed'), 'true', 'High detail is the default on capable GPUs');
    assert.match(await quality.textContent(), /High may download about 115 MB when you process a photo\. A cached model can be reused\./);
    assert.equal(hfRequests.length, 0, 'High detail must not download the model before processing');
    await hqPage.getByRole('button', { name: 'Try a sample' }).click();
    const [hqDownload] = await Promise.all([
      hqPage.waitForEvent('download'),
      hqPage.getByRole('button', { name: 'Download image' }).click({ timeout: 45000 }),
    ]);
    const fallback = await sharp((await readDownloadBuffer(hqDownload)).buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const fallbackAlpha = (x, y) => fallback.data[(y * fallback.info.width + x) * 4 + 3];
    assert.ok(fallbackAlpha(12, 12) < 15 && fallbackAlpha(233, 191) > 180, 'Fallback must still remove the background');
    assert.ok(hfRequests.length > 0, 'High detail must try the pinned model download');
    await hqPage.getByText('High detail could not load for this image, so the standard model was used.', { exact: true }).waitFor();
    assert.deepEqual(hqErrors, []);
    await quality.getByRole('button', { name: 'Standard' }).click();
    assert.equal(await hqPage.evaluate(() => localStorage.getItem('squeezo:cutout-quality')), 'standard');
    await hqContext.close();
    console.log('Tool 13b (high-detail option, blocked download falls back to the standard model): OK');

    // TOOL 14: PNG to JPG fills transparency with white.
    await page.goto(`${baseUrl}/tools/png-to-jpg/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaPng);
    await page.getByTestId('download-single-btn').waitFor({ timeout: 30000 });
    const [dl14] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const res14 = await readDownloadBuffer(dl14);
    assert.equal((await sharp(res14.buffer).metadata()).format, 'jpeg');
    const px14 = await sharp(res14.buffer).raw().toBuffer({ resolveWithObject: true });
    assert.ok(px14.data[0] > 245 && px14.data[1] > 245 && px14.data[2] > 245, 'Transparent corner must become white');
    assert.ok(dl14.suggestedFilename().endsWith('.jpg'));
    console.log('Tool 14 (PNG to JPG with white fill): OK');

    // TOOL 15: JPG to PNG keeps dimensions.
    await page.goto(`${baseUrl}/tools/jpg-to-png/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.portraitJpg);
    await page.getByTestId('download-single-btn').waitFor({ timeout: 30000 });
    const [dl15] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-single-btn').click()]);
    const meta15 = await sharp((await readDownloadBuffer(dl15)).buffer).metadata();
    const src15 = await sharp(fixtures.portraitJpg).metadata();
    assert.equal(meta15.format, 'png');
    assert.deepEqual([meta15.width, meta15.height], [src15.width, src15.height]);
    console.log('Tool 15 (JPG to PNG): OK');

    // TOOL 16: Preserve legacy KB and support decimal form sizes without re-encoding JPEG pixels.
    await page.goto(`${baseUrl}/tools/increase-image-size-in-kb/`, { waitUntil: 'networkidle' });
    const nativeJpg = await fs.readFile(fixtures.smallJpg);
    const originalPixels = await sharp(nativeJpg).raw().toBuffer();
    const originalMeta = await sharp(nativeJpg).metadata();
    assert.equal(await page.getByRole('radio', { name: '1 KB = 1,024 bytes', exact: true }).isChecked(), true);
    await page.getByText('Target: 20,480 bytes. Larger JPGs are left unchanged.').waitFor();
    await page.getByTestId('file-input').setInputFiles(fixtures.smallJpg);
    const increaseDownload = page.getByTestId('download-single-btn');
    const downloadPaddedJpg = async (size) => {
      const [download] = await Promise.all([page.waitForEvent('download'), increaseDownload.click()]);
      const { buffer } = await readDownloadBuffer(download);
      assert.equal(buffer.length, size);
      assert.ok((await sharp(buffer).raw().toBuffer()).equals(originalPixels));
      const { width, height } = await sharp(buffer).metadata();
      assert.deepEqual([width, height], [originalMeta.width, originalMeta.height]);
      return buffer;
    };
    const binary20 = await downloadPaddedJpg(20_480);
    await page.getByRole('radio', { name: '1 KB = 1,000 bytes (decimal)', exact: true }).check();
    await page.getByRole('button', { name: 'Apply 20,000 bytes to all', exact: true }).click();
    await page.getByText('Increased to 20,000 bytes. JPG pixels unchanged.', { exact: true }).waitFor();
    const decimal20 = await downloadPaddedJpg(20_000);
    await page.getByTestId('file-input').setInputFiles({ name: 'larger.jpg', mimeType: 'image/jpeg', buffer: binary20 });
    const largerRow = page.getByTestId('batch-item').filter({ hasText: 'larger.jpg' });
    await largerRow.getByText(/already above the 20,000 bytes target/).waitFor();
    const [kept] = await Promise.all([page.waitForEvent('download'), largerRow.getByTestId('download-single-btn').click()]);
    assert.ok((await readDownloadBuffer(kept)).buffer.equals(binary20));

    await page.goto(`${baseUrl}/guides/compress-images-for-online-forms/`, { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'increase a JPG using decimal KB', exact: true }).click();
    await page.waitForURL((url) => url.hash === '#decimal-kb' && url.pathname.replace(/\/$/, '') === '/tools/increase-image-size-in-kb');
    await page.getByText('Target: 20,000 bytes. Larger JPGs are left unchanged.').waitFor();
    assert.equal(await page.getByRole('radio', { name: '1 KB = 1,000 bytes (decimal)', exact: true }).isChecked(), true);

    await page.goto(`${baseUrl}/tools/compress-image-to-kb/20-kb/`, { waitUntil: 'networkidle' });
    await page.getByText('Check a photo for your form', { exact: true }).click();
    await page.getByLabel('Minimum KB (optional)').fill('10');
    const strictCheck = page.getByTestId('photo-check-file');
    const asExactJpg = (size) => {
      const comment = Buffer.alloc(size - nativeJpg.length);
      comment.set([0xff, 0xfe]);
      comment.writeUInt16BE(comment.length - 2, 2);
      return Buffer.concat([nativeJpg.subarray(0, 2), comment, nativeJpg.subarray(2)]);
    };
    for (const [buffer, message] of [
      [asExactJpg(9_999), 'Below the minimum of 10,000 bytes.'],
      [asExactJpg(10_000), 'Matches the settings you entered.'],
      [decimal20, 'Matches the settings you entered.'],
      [binary20, 'Above the maximum of 20,000 bytes.'],
    ]) {
      await strictCheck.setInputFiles({ name: 'compare-form-bytes.jpg', mimeType: 'image/jpeg', buffer });
      await page.getByText(`JPG · ${buffer.length.toLocaleString('en-US')} bytes`, { exact: false }).waitFor();
      await page.getByText(message, { exact: true }).waitFor();
    }
    console.log('Tool 16 (both exact KB units, original pixels, guide mode and strict form boundaries): OK');

    // TOOL 17: DPI changer writes JPEG and PNG density without touching pixels.
    await page.goto(`${baseUrl}/tools/change-image-dpi/`, { waitUntil: 'networkidle' });
    const dpiField = page.getByRole('spinbutton', { name: 'DPI', exact: true });
    await dpiField.fill('299.5');
    assert.equal(await dpiField.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.getByTestId('file-input').isDisabled(), true);
    await page.getByRole('button', { name: '200', exact: true }).click();
    const dpiCheck = page.getByLabel('Choose image to check DPI');
    await page.getByText('Check an image’s current DPI').click();
    await dpiCheck.setInputFiles({
      name: 'original-240-dpi.jpg',
      mimeType: 'image/jpeg',
      buffer: await sharp(fixtures.gpsJpg).resize(480, 240).withMetadata({ density: 240 }).jpeg().toBuffer(),
    });
    await page.getByText('Stored DPI: 240', { exact: true }).waitFor();
    await page.getByText('Approximate print size: 2.00 × 1.00 in', { exact: true }).waitFor();
    const untaggedDpiJpg = await sharp(fixtures.alphaPng).flatten({ background: 'white' }).jpeg().toBuffer();
    await dpiCheck.setInputFiles({
      name: 'untagged.jpg',
      mimeType: 'image/jpeg',
      buffer: untaggedDpiJpg,
    });
    await page.getByText('No DPI is stored. Print size depends on your print settings.', { exact: true }).waitFor();
    await dpiCheck.setInputFiles(fixtures.corruptJpg);
    await page.getByText('Choose a valid JPG or PNG within the 100 MB limit.', { exact: true }).waitFor();
    assert.equal(await page.getByText('Stored dimensions:', { exact: false }).count(), 0);
    assert.equal(await page.getByTestId('download-single-btn').count(), 0, 'Inspection must not create an export');

    await page.getByTestId('file-input').setInputFiles([fixtures.gpsJpg, fixtures.alphaPng]);
    await page.getByTestId('download-single-btn').nth(1).waitFor({ timeout: 30000 });
    for (const [index, fixture] of [fixtures.gpsJpg, fixtures.alphaPng].entries()) {
      const row = page.getByTestId('batch-item').filter({ hasText: path.basename(fixture) });
      const [dl] = await Promise.all([page.waitForEvent('download'), row.getByTestId('download-single-btn').click()]);
      const out = await readDownloadBuffer(dl);
      const meta = await sharp(out.buffer).metadata();
      assert.equal(meta.density, 200, `${fixture} must report 200 DPI`);
      const [a, b] = await Promise.all([sharp(out.buffer).raw().toBuffer(), sharp(fixture).raw().toBuffer()]);
      assert.ok(a.equals(b), `${fixture} pixels must be unchanged`);
      assert.ok(index === 0 ? meta.format === 'jpeg' : meta.format === 'png');
    }
    await page.getByText(/Print size: .* cm/).first().waitFor();
    await page.getByTestId('file-input').setInputFiles(fixtures.alphaWebp);
    await page.getByText(/Converted to JPG\. Verified 200 DPI\./).waitFor({ timeout: 30000 });
    const convertedRow = page.getByTestId('batch-item').filter({ hasText: path.basename(fixtures.alphaWebp) });
    const [convertedDownload] = await Promise.all([page.waitForEvent('download'), convertedRow.getByTestId('download-single-btn').click()]);
    const convertedFile = await readDownloadBuffer(convertedDownload);
    const convertedMeta = await sharp(convertedFile.buffer).metadata();
    assert.equal(convertedMeta.format, 'jpeg');
    assert.equal(convertedMeta.density, 200);
    console.log('Tool 17 (DPI changer JPEG + PNG at 200 DPI, pixels unchanged): OK');

    // TOOL 18: Crop to 1:1, rotate, and exact output size.
    await page.goto(`${baseUrl}/tools/crop-image/`, { waitUntil: 'networkidle' });
    await page.getByTestId('file-input').setInputFiles(fixtures.realPhoto);
    await page.getByTestId('crop-box').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: '1:1', exact: true }).click();
    const [dl18] = await Promise.all([page.waitForEvent('download'), page.getByTestId('crop-download').click()]);
    const meta18 = await sharp((await readDownloadBuffer(dl18)).buffer).metadata();
    assert.equal(meta18.width, meta18.height, 'Square crop must be square');
    assert.equal(meta18.format, 'jpeg');
    const box = await page.getByTestId('crop-box').boundingBox();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height - 1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    const shrunk = await page.getByTestId('crop-box').boundingBox();
    assert.ok(shrunk.width < box.width * 0.75 && Math.abs(shrunk.width - shrunk.height) < 2, 'Corner drag must shrink while keeping 1:1');
    await page.getByRole('button', { name: 'Free', exact: true }).click();
    await page.getByRole('button', { name: 'Rotate right' }).click();
    await page.getByLabel('Output width in pixels').fill('200');
    await page.getByLabel('Output height in pixels').fill('300');
    await page.getByLabel('Format').selectOption('png');
    const [dl18b] = await Promise.all([page.waitForEvent('download'), page.getByTestId('crop-download').click()]);
    const meta18b = await sharp((await readDownloadBuffer(dl18b)).buffer).metadata();
    assert.deepEqual([meta18b.format, meta18b.width, meta18b.height], ['png', 200, 300]);
    console.log('Tool 18 (Crop 1:1, ratio-locked drag, rotate, exact PNG size): OK');

    // TOOL 19: Photo + signature joiner meets width and KB limit.
    await page.goto(`${baseUrl}/tools/photo-signature-joiner/`, { waitUntil: 'networkidle' });
    await page.getByTestId('joiner-photo').getByTestId('file-input').setInputFiles(fixtures.portraitJpg);
    await page.getByTestId('joiner-signature').getByTestId('file-input').setInputFiles(fixtures.sigJpg);
    await page.getByLabel('Width (px)').fill('300');
    await page.getByLabel('Max size (KB)').fill('30');
    await page.getByText(/^300 × \d+ px/).waitFor({ timeout: 30000 });
    const [dl19] = await Promise.all([page.waitForEvent('download'), page.getByTestId('joiner-download').click()]);
    const res19 = await readDownloadBuffer(dl19);
    const meta19 = await sharp(res19.buffer).metadata();
    assert.equal(meta19.format, 'jpeg');
    assert.equal(meta19.width, 300);
    assert.equal(meta19.height, 503, 'Stacked output must include both images and the gap');
    assert.ok(res19.buffer.length <= 30 * 1024, 'Joined image must fit the KB limit');

    await page.getByText('Exact form limits', { exact: true }).click();
    await page.getByLabel('Use decimal KB (1,000 bytes)').check();
    await page.getByLabel('Min size (KB, optional)').fill('20');
    await page.getByText('Range: 20,000–30,000 bytes', { exact: true }).waitFor();
    const joinDownload = page.getByRole('button', { name: 'Download JPG', exact: true });
    await joinDownload.waitFor({ timeout: 30000 });
    const [decimalJoined] = await Promise.all([page.waitForEvent('download'), joinDownload.click()]);
    const decimalOutput = await readDownloadBuffer(decimalJoined);
    assert.ok(decimalOutput.buffer.length >= 20000 && decimalOutput.buffer.length <= 30000);
    await page.getByText(`300 × ${meta19.height} px · ${decimalOutput.buffer.length.toLocaleString('en-US')} bytes`, { exact: true }).waitFor();
    await page.getByLabel('Width (px)').fill('49');
    assert.equal(await page.getByTestId('joiner-download').count(), 0);
    await page.getByText('Enter a whole width between 50 and 4,000 pixels.', { exact: true }).waitFor();
    await page.getByLabel('Width (px)').fill('50');
    await page.getByRole('button', { name: 'Side by side', exact: true }).click();
    await page.getByLabel('Gap (px)').fill('49');
    await page.getByText('Use a smaller gap to leave room for both images.', { exact: true }).waitFor();
    assert.equal(await page.getByTestId('joiner-download').count(), 0);
    await page.getByLabel('Gap (px)').fill('8');
    await page.getByLabel('Width (px)').fill('300');
    await page.getByText(/^300 × 88 px/).waitFor({ timeout: 30000 });
    const [sideDownload] = await Promise.all([page.waitForEvent('download'), joinDownload.click()]);
    const sideOutput = await readDownloadBuffer(sideDownload);
    const sidePixels = await sharp(sideOutput.buffer).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([sidePixels.info.width, sidePixels.info.height], [300, 88]);
    const sidePixel = (x, y) => {
      const index = (y * sidePixels.info.width + x) * sidePixels.info.channels;
      return sidePixels.data.subarray(index, index + 3);
    };
    const [red, green, blue] = sidePixel(35, 35);
    assert.ok(red > 220 && green > 205 && blue > 190 && red > blue, 'Portrait must appear in the left section');
    assert.ok(sidePixel(75, 12).every((value) => value >= 245), 'Gap between both images must remain white');
    let inkPixels = 0;
    for (let y = 10; y < 78; y++) {
      for (let x = 90; x < 290; x++) {
        if (sidePixel(x, y).every((value) => value < 110)) inkPixels++;
      }
    }
    assert.ok(inkPixels > 20, 'Signature ink must remain visible in the right section');
    console.log('Side-by-side 300×88: portrait, white gap and signature all verified in the downloaded JPEG.');
    await page.getByRole('button', { name: 'Signature below', exact: true }).click();
    await page.getByLabel('Width (px)').fill('1600');
    await page.getByLabel('Min size (KB, optional)').fill('');
    await page.getByLabel('Max size (KB)').fill('2');
    await page.getByTestId('joiner-photo').getByTestId('file-input').setInputFiles(fixtures.largeJpg);
    await page.getByRole('button', { name: 'Download out-of-range JPG', exact: true }).waitFor({ timeout: 60000 });
    assert.equal(await page.getByRole('button', { name: 'Download JPG', exact: true }).count(), 0);
    await page.getByText(/Above the maximum of 2,000 bytes/).waitFor();
    const [outOfRange] = await Promise.all([page.waitForEvent('download'), page.getByTestId('joiner-download').click()]);
    const overOutput = await readDownloadBuffer(outOfRange);
    assert.ok(overOutput.buffer.length > 2000);
    assert.equal((await sharp(overOutput.buffer).metadata()).width, 1600);
    console.log(`Joiner file checks: default ${res19.buffer.length} B, decimal ${decimalOutput.buffer.length} B, marked over-limit ${overOutput.buffer.length} B`);
    await page.getByTestId('joiner-photo').getByTestId('file-input').setInputFiles({
      name: 'corrupt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
    });
    await page.getByText(/The photo could not be opened/).waitFor();
    assert.equal(await page.getByTestId('joiner-download').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByLabel('Min size (KB, optional)').fill('3');
    await page.getByText('The minimum and maximum must allow at least one whole byte.', { exact: true }).waitFor();
    await page.getByLabel('Max size (KB)').fill('');
    await page.getByText('Enter a maximum when setting a minimum.', { exact: true }).waitFor();
    await page.getByLabel('Min size (KB, optional)').fill('');
    await page.getByLabel('Width (px)').fill('4000');
    const tallJpg = await sharp({ create: { width: 40, height: 300, channels: 3, background: 'black' } }).jpeg().toBuffer();
    await page.getByTestId('joiner-photo').getByTestId('file-input').setInputFiles({ name: 'too-tall.jpg', mimeType: 'image/jpeg', buffer: tallJpg });
    await page.getByText('The combined image is too tall or large for the browser.', { exact: false }).waitFor();
    assert.equal(await page.getByTestId('joiner-download').count(), 0);
    console.log('Invalid min/max and oversized canvas guard passed.');
    console.log(`Tool 19 (Photo + signature joiner 300px, ${(res19.buffer.length / 1024).toFixed(1)} KB): OK`);

    assert.equal(consoleErrors.length, 0, `Unexpected browser errors:\n${consoleErrors.join('\n')}`);
    console.log(`\nALL ${routes.length} ROUTES AND 19 INTERACTIVE TOOLS PASSED E2E VERIFICATION WITH 0 CONSOLE ERRORS.`);
  } finally {
    await browser.close();
    server.close();
    await fs.rm(FIXTURE_DIR, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
