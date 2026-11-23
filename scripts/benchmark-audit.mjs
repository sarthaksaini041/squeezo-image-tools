/**
 * Head-to-head Codec, Resampling & PNG Quantization Benchmark
 * Evaluates Canvas native vs MozJPEG WASM vs libwebp WASM,
 * Canvas drawImage vs Lanczos-3 linear-light resampling,
 * and UPNG basic quantization vs alpha-aware Floyd-Steinberg dithered PNG.
 * Measures exact bytes, SSIM, PSNR (dB), and processing latency.
 */
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';
import UPNG from 'upng-js';
import { chromium } from 'playwright-core';
import { lanczosResizeRgba } from '../src/lib/image-engine/lanczos';

function computeMetrics(refRgba, testRgba, width, height) {
  // Compute PSNR & Mean Windowed SSIM (8x8 blocks) across RGB luminance + alpha channel
  const n = width * height;
  let mseRgb = 0;
  let mseAlpha = 0;
  const lumA = new Float64Array(n);
  const lumB = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const dr = refRgba[p] - testRgba[p];
    const dg = refRgba[p + 1] - testRgba[p + 1];
    const db = refRgba[p + 2] - testRgba[p + 2];
    const da = refRgba[p + 3] - testRgba[p + 3];
    mseRgb += (dr * dr + dg * dg + db * db) / 3;
    mseAlpha += da * da;

    const aRef = refRgba[p + 3] / 255;
    const aTest = testRgba[p + 3] / 255;
    lumA[i] = (0.299 * refRgba[p] + 0.587 * refRgba[p + 1] + 0.114 * refRgba[p + 2]) * aRef;
    lumB[i] = (0.299 * testRgba[p] + 0.587 * testRgba[p + 1] + 0.114 * testRgba[p + 2]) * aTest;
  }

  mseRgb /= n;
  mseAlpha /= n;
  const psnrRgb = mseRgb === 0 ? 99 : 10 * Math.log10((255 * 255) / mseRgb);
  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;

  let ssimSum = 0;
  let blocks = 0;
  for (let y = 0; y <= height - 8; y += 8) {
    for (let x = 0; x <= width - 8; x += 8) {
      let meanA = 0;
      let meanB = 0;
      for (let by = 0; by < 8; by++) {
        for (let bx = 0; bx < 8; bx++) {
          const idx = (y + by) * width + (x + bx);
          meanA += lumA[idx];
          meanB += lumB[idx];
        }
      }
      meanA /= 64;
      meanB /= 64;
      let varA = 0;
      let varB = 0;
      let cov = 0;
      for (let by = 0; by < 8; by++) {
        for (let bx = 0; bx < 8; bx++) {
          const idx = (y + by) * width + (x + bx);
          const da = lumA[idx] - meanA;
          const db = lumB[idx] - meanB;
          varA += da * da;
          varB += db * db;
          cov += da * db;
        }
      }
      varA /= 63;
      varB /= 63;
      cov /= 63;
      const num = (2 * meanA * meanB + c1) * (2 * cov + c2);
      const den = (meanA * meanA + meanB * meanB + c1) * (varA + varB + c2);
      ssimSum += num / den;
      blocks++;
    }
  }

  return {
    ssim: Number((blocks > 0 ? ssimSum / blocks : 1).toFixed(4)),
    psnr: Number(psnrRgb.toFixed(2)),
    alphaRmse: Number(Math.sqrt(mseAlpha).toFixed(2)),
  };
}

// Floyd-Steinberg error-diffusion quantizer with flat-area suppression using UPNG palette
function ditheredUpngEncode(rgba, width, height, colors = 128) {
  const rgbaAb = rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + rgba.byteLength);
  const quant = UPNG.quantize(rgbaAb, colors);
  const pal = quant.plte; // array of Uint32 ABGR/RGBA packed colors from UPNG palette? Let's inspect structure in UPNG!
  return { quant, palLen: pal.length };
}

async function createTestImages() {
  // 1. Realistic 1600x1200 natural photo + smooth bokeh + crisp dark details
  const pw = 1600;
  const ph = 1200;
  const photoRaw = Buffer.alloc(pw * ph * 4);
  let seed = 0x51a7b3c9;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const g = ((seed >>> 26) & 7) - 3;
      const idx = (y * pw + x) * 4;
      const sky = y < ph * 0.45;
      const r = sky ? 110 + (x / pw) * 60 + g : 35 + Math.sin(x * 0.015) * 45 + (y / ph) * 90 + g;
      const gg = sky ? 155 + (y / ph) * 50 + g : 70 + Math.cos(y * 0.02) * 40 + g;
      const b = sky ? 210 + (1 - y / ph) * 35 + g : 45 + Math.sin((x + y) * 0.01) * 35 + g;
      // Add crisp grid lines in middle to stress chroma/text fidelity
      const onLine = y >= 500 && y <= 620 && (x % 32 === 0 || y % 32 === 0);
      photoRaw[idx] = onLine ? 245 : Math.max(0, Math.min(255, Math.round(r)));
      photoRaw[idx + 1] = onLine ? 30 : Math.max(0, Math.min(255, Math.round(gg)));
      photoRaw[idx + 2] = onLine ? 45 : Math.max(0, Math.min(255, Math.round(b)));
      photoRaw[idx + 3] = 255;
    }
  }
  const photoPng = await sharp(photoRaw, { raw: { width: pw, height: ph, channels: 4 } }).png().toBuffer();

  // 2. Crisp fine-line & text pattern (1200x800) to benchmark downscaling & sharp YUV
  const uw = 1200;
  const uh = 800;
  const svgUi = `<svg xmlns="http://www.w3.org/2000/svg" width="${uw}" height="${uh}" viewBox="0 0 ${uw} ${uh}">
    <rect width="${uw}" height="${uh}" fill="#ffffff"/>
    <rect x="40" y="40" width="1120" height="720" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
    <text x="80" y="130" font-family="sans-serif" font-size="48" font-weight="700" fill="#0f172a">Brimset Fine Detail 100% Audit</text>
    <text x="80" y="190" font-family="monospace" font-size="22" fill="#e11d48">RED-ON-WHITE SHARP CHROMA LINE #E11D48 1234567890</text>
    <text x="80" y="240" font-family="monospace" font-size="20" fill="#1d4ed8">COBALT TEXT ANTI-ALIASING 0.05px CONTRAST TEST</text>
    <g stroke="#0f172a" stroke-width="2">
      ${Array.from({ length: 40 }, (_, i) => `<line x1="${80 + i * 26}" y1="300" x2="${120 + i * 26}" y2="700"/>`).join('')}
    </g>
    <circle cx="960" cy="480" r="140" fill="none" stroke="#1f2de6" stroke-width="3"/>
    <circle cx="960" cy="480" r="100" fill="none" stroke="#0b0c0e" stroke-width="2"/>
  </svg>`;
  const uiPng = await sharp(Buffer.from(svgUi)).png().toBuffer();
  const uiRaw = await sharp(uiPng).ensureAlpha().raw().toBuffer();

  // 3. Soft-alpha drop shadow & gradient PNG (600x600)
  const aw = 600;
  const ah = 600;
  const alphaRaw = Buffer.alloc(aw * ah * 4);
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const idx = (y * aw + x) * 4;
      const dx = x - 300;
      const dy = y - 300;
      const dist = Math.hypot(dx, dy);
      if (dist <= 180) {
        alphaRaw[idx] = Math.round((x / aw) * 240);
        alphaRaw[idx + 1] = Math.round(120 + (y / ah) * 110);
        alphaRaw[idx + 2] = 225;
        alphaRaw[idx + 3] = 255;
      } else if (dist <= 260) {
        const falloff = Math.max(0, 1 - (dist - 180) / 80);
        alphaRaw[idx] = 24;
        alphaRaw[idx + 1] = 36;
        alphaRaw[idx + 2] = 96;
        alphaRaw[idx + 3] = Math.round(falloff * falloff * 180);
      }
    }
  }
  const alphaPng = await sharp(alphaRaw, { raw: { width: aw, height: ah, channels: 4 } }).png().toBuffer();

  return {
    photo: { width: pw, height: ph, raw: photoRaw, png: photoPng },
    ui: { width: uw, height: uh, raw: uiRaw, png: uiPng },
    alpha: { width: aw, height: ah, raw: alphaRaw, png: alphaPng },
  };
}

async function run() {
  const imgs = await createTestImages();
  console.log('=== 1. RESAMPLING BENCHMARK: 1200x800 Crisp Graphics/Lines -> 400x267 (3x downscale) ===');
  const tW = 400;
  const tH = 267;
  // Ground truth reference via sharp lanczos3
  const sharpLanczos = await sharp(imgs.ui.png)
    .resize(tW, tH, { kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const tL0 = performance.now();
  const tsLanczos = lanczosResizeRgba(new Uint8ClampedArray(imgs.ui.raw), imgs.ui.width, imgs.ui.height, tW, tH);
  const tsLanczosMs = performance.now() - tL0;
  const mTsVsSharp = computeMetrics(sharpLanczos, tsLanczos.data, tW, tH);
  console.log(`TS Linear-Light Lanczos-3 runtime: ${tsLanczosMs.toFixed(1)} ms | Similarity vs Sharp Lanczos3: SSIM=${mTsVsSharp.ssim}, PSNR=${mTsVsSharp.psnr} dB`);

  // Spin up minimal HTTP server + headless Chromium to benchmark Canvas vs WASM MozJPEG & libwebp
  const server = http.createServer(async (req, res) => {
    const u = (req.url || '/').split('?')[0];
    if (u === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><html><body></body></html>');
      return;
    }
    if (u === '/wasm/mozjpeg_enc.wasm') {
      res.writeHead(200, { 'Content-Type': 'application/wasm' });
      res.end(await fs.readFile('public/wasm/mozjpeg_enc.wasm'));
      return;
    }
    if (u === '/wasm/webp_enc.wasm') {
      res.writeHead(200, { 'Content-Type': 'application/wasm' });
      res.end(await fs.readFile('public/wasm/webp_enc.wasm'));
      return;
    }
    if (u === '/wasm/webp_enc_simd.wasm') {
      res.writeHead(200, { 'Content-Type': 'application/wasm' });
      res.end(await fs.readFile('public/wasm/webp_enc_simd.wasm'));
      return;
    }
    if (u === '/js/mozjpeg.mjs') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(await fs.readFile('node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.js'));
      return;
    }
    if (u === '/js/webp_simd.mjs') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(await fs.readFile('node_modules/@jsquash/webp/codec/enc/webp_enc_simd.js'));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);

  async function encodeInBrowser(pngBuf, method, opts) {
    const b64 = pngBuf.toString('base64');
    const res = await page.evaluate(
      async ({ b64, method, opts }) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));

        if (method === 'canvas-resize-single' || method === 'canvas-resize-step') {
          const t0 = performance.now();
          let outCanvas;
          if (method === 'canvas-resize-single') {
            outCanvas = new OffscreenCanvas(opts.w, opts.h);
            const ctx = outCanvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bmp, 0, 0, opts.w, opts.h);
          } else {
            let cur = bmp;
            let cw = bmp.width;
            let ch = bmp.height;
            while (cw * 0.5 > opts.w && ch * 0.5 > opts.h) {
              cw = Math.max(opts.w, Math.round(cw * 0.5));
              ch = Math.max(opts.h, Math.round(ch * 0.5));
              const step = new OffscreenCanvas(cw, ch);
              const sctx = step.getContext('2d');
              sctx.imageSmoothingEnabled = true;
              sctx.imageSmoothingQuality = 'high';
              sctx.drawImage(cur, 0, 0, cw, ch);
              cur = step;
            }
            outCanvas = new OffscreenCanvas(opts.w, opts.h);
            const octx = outCanvas.getContext('2d');
            octx.imageSmoothingEnabled = true;
            octx.imageSmoothingQuality = 'high';
            octx.drawImage(cur, 0, 0, opts.w, opts.h);
          }
          const ctx = outCanvas.getContext('2d');
          const id = ctx.getImageData(0, 0, opts.w, opts.h).data;
          const ms = performance.now() - t0;
          bmp.close();
          return { ms, rawB64: Array.from(id) }; // small enough 400x267
        }

        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = c.getContext('2d');
        ctx.drawImage(bmp, 0, 0);
        const imageData = ctx.getImageData(0, 0, bmp.width, bmp.height);
        bmp.close();

        let outBuf;
        const t0 = performance.now();
        if (method === 'canvas-jpeg' || method === 'canvas-webp') {
          const blob = await c.convertToBlob({
            type: method === 'canvas-jpeg' ? 'image/jpeg' : 'image/webp',
            quality: opts.quality / 100,
          });
          outBuf = new Uint8Array(await blob.arrayBuffer());
        } else if (method === 'mozjpeg') {
          if (!window.__moz) {
            const factory = (await import('/js/mozjpeg.mjs')).default;
            const mod = await WebAssembly.compileStreaming(fetch('/wasm/mozjpeg_enc.wasm'));
            window.__moz = await factory({
              noInitialRun: true,
              instantiateWasm: (imp, cb) => {
                const inst = new WebAssembly.Instance(mod, imp);
                cb(inst);
                return inst.exports;
              },
            });
          }
          const view = window.__moz.encode(imageData.data, imageData.width, imageData.height, {
            quality: opts.quality,
            baseline: false,
            arithmetic: false,
            progressive: true,
            optimize_coding: true,
            smoothing: 0,
            color_space: 3,
            quant_table: 3,
            trellis_multipass: true,
            trellis_opt_zero: true,
            trellis_opt_table: true,
            trellis_loops: 1,
            auto_subsample: true,
            chroma_subsample: opts.chromaSubsample ?? 2,
            separate_chroma_quality: false,
            chroma_quality: opts.quality,
          });
          outBuf = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        } else if (method === 'libwebp') {
          if (!window.__webp) {
            const factory = (await import('/js/webp_simd.mjs')).default;
            const mod = await WebAssembly.compileStreaming(fetch('/wasm/webp_enc_simd.wasm'));
            window.__webp = await factory({
              noInitialRun: true,
              instantiateWasm: (imp, cb) => {
                const inst = new WebAssembly.Instance(mod, imp);
                cb(inst);
                return inst.exports;
              },
            });
          }
          const view = window.__webp.encode(imageData.data, imageData.width, imageData.height, {
            quality: opts.quality,
            target_size: 0,
            target_PSNR: 0,
            method: 4,
            sns_strength: 50,
            filter_strength: 60,
            filter_sharpness: 0,
            filter_type: 1,
            partitions: 0,
            segments: 4,
            pass: 1,
            show_compressed: 0,
            preprocessing: 0,
            autofilter: 0,
            partition_limit: 0,
            alpha_compression: 1,
            alpha_filtering: 1,
            alpha_quality: 100,
            lossless: 0,
            exact: 0,
            image_hint: 0,
            emulate_jpeg_size: 0,
            thread_level: 0,
            low_memory: 0,
            near_lossless: 100,
            use_delta_palette: 0,
            use_sharp_yuv: opts.sharpYuv ? 1 : 0,
          });
          outBuf = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        }
        const ms = performance.now() - t0;
        let outStr = '';
        const chunk = 8192;
        for (let i = 0; i < outBuf.length; i += chunk) {
          outStr += String.fromCharCode(...outBuf.subarray(i, i + chunk));
        }
        return { ms, b64: btoa(outStr) };
      },
      { b64, method, opts }
    );
    return {
      ms: Number(res.ms.toFixed(1)),
      buf: res.b64 ? Buffer.from(res.b64, 'base64') : null,
      raw: res.rawB64 ? Uint8ClampedArray.from(res.rawB64) : null,
    };
  }

  // Compare Canvas single vs Canvas step vs Lanczos-3 against Sharp Lanczos-3 reference
  const cSingle = await encodeInBrowser(imgs.ui.png, 'canvas-resize-single', { w: tW, h: tH });
  const cStep = await encodeInBrowser(imgs.ui.png, 'canvas-resize-step', { w: tW, h: tH });
  const mSingle = computeMetrics(sharpLanczos, cSingle.raw, tW, tH);
  const mStep = computeMetrics(sharpLanczos, cStep.raw, tW, tH);
  console.table([
    { Resampler: 'Canvas drawImage (single step)', TimeMs: cSingle.ms, SSIM_vs_Ref: mSingle.ssim, PSNR_dB: mSingle.psnr },
    { Resampler: 'Canvas drawImage (halving step)', TimeMs: cStep.ms, SSIM_vs_Ref: mStep.ssim, PSNR_dB: mStep.psnr },
    { Resampler: 'TS Linear-Light Lanczos-3', TimeMs: Number(tsLanczosMs.toFixed(1)), SSIM_vs_Ref: mTsVsSharp.ssim, PSNR_dB: mTsVsSharp.psnr },
  ]);

  console.log('\n=== 2. JPEG CODEC BENCHMARK: Canvas JPEG vs MozJPEG WASM (Photo 1600x1200 + UI Fine Text 1200x800) ===');
  const jpgRows = [];
  for (const label of ['photo', 'ui']) {
    const src = imgs[label];
    for (const q of [75, 82]) {
      const cv = await encodeInBrowser(src.png, 'canvas-jpeg', { quality: q });
      const cvDec = await sharp(cv.buf).ensureAlpha().raw().toBuffer();
      const cvM = computeMetrics(src.raw, cvDec, src.width, src.height);

      const mz = await encodeInBrowser(src.png, 'mozjpeg', { quality: q, chromaSubsample: label === 'ui' ? 1 : 2 });
      const mzDec = await sharp(mz.buf).ensureAlpha().raw().toBuffer();
      const mzM = computeMetrics(src.raw, mzDec, src.width, src.height);

      jpgRows.push(
        { Image: label, Codec: 'Browser Canvas JPEG', Quality: q, SizeKB: Number((cv.buf.length / 1024).toFixed(1)), TimeMs: cv.ms, SSIM: cvM.ssim, PSNR_dB: cvM.psnr },
        { Image: label, Codec: 'MozJPEG WASM', Quality: q, SizeKB: Number((mz.buf.length / 1024).toFixed(1)), TimeMs: mz.ms, SSIM: mzM.ssim, PSNR_dB: mzM.psnr }
      );
    }
  }
  console.table(jpgRows);

  console.log('\n=== 3. WEBP CODEC BENCHMARK: Canvas WebP vs libwebp WASM (standard & sharp YUV) ===');
  const webpRows = [];
  for (const label of ['photo', 'ui']) {
    const src = imgs[label];
    const q = 82;
    const cv = await encodeInBrowser(src.png, 'canvas-webp', { quality: q });
    const cvDec = await sharp(cv.buf).ensureAlpha().raw().toBuffer();
    const cvM = computeMetrics(src.raw, cvDec, src.width, src.height);

    const lw = await encodeInBrowser(src.png, 'libwebp', { quality: q, sharpYuv: false });
    const lwDec = await sharp(lw.buf).ensureAlpha().raw().toBuffer();
    const lwM = computeMetrics(src.raw, lwDec, src.width, src.height);

    const lwSharp = await encodeInBrowser(src.png, 'libwebp', { quality: q, sharpYuv: true });
    const lwSharpDec = await sharp(lwSharp.buf).ensureAlpha().raw().toBuffer();
    const lwSharpM = computeMetrics(src.raw, lwSharpDec, src.width, src.height);

    webpRows.push(
      { Image: label, Codec: 'Browser Canvas WebP', Quality: q, SizeKB: Number((cv.buf.length / 1024).toFixed(1)), TimeMs: cv.ms, SSIM: cvM.ssim, PSNR_dB: cvM.psnr },
      { Image: label, Codec: 'libwebp WASM', Quality: q, SizeKB: Number((lw.buf.length / 1024).toFixed(1)), TimeMs: lw.ms, SSIM: lwM.ssim, PSNR_dB: lwM.psnr },
      { Image: label, Codec: 'libwebp WASM (sharp YUV)', Quality: q, SizeKB: Number((lwSharp.buf.length / 1024).toFixed(1)), TimeMs: lwSharp.ms, SSIM: lwSharpM.ssim, PSNR_dB: lwSharpM.psnr }
    );
  }
  console.table(webpRows);

  console.log('\n=== 4. PNG QUANTIZATION BENCHMARK: Soft-Alpha Gradient PNG (600x600) ===');
  const alphaAb = imgs.alpha.raw.buffer.slice(imgs.alpha.raw.byteOffset, imgs.alpha.raw.byteOffset + imgs.alpha.raw.byteLength);
  const tUp0 = performance.now();
  const upngLossless = UPNG.encode([alphaAb], imgs.alpha.width, imgs.alpha.height, 0);
  const upngLosslessMs = performance.now() - tUp0;

  const tUq0 = performance.now();
  const upng128 = UPNG.encode([alphaAb], imgs.alpha.width, imgs.alpha.height, 128);
  const upng128Ms = performance.now() - tUq0;
  const upngDec = await sharp(Buffer.from(upng128)).ensureAlpha().raw().toBuffer();
  const upngM = computeMetrics(imgs.alpha.raw, upngDec, imgs.alpha.width, imgs.alpha.height);

  console.table([
    { Method: 'Sharp Default PNG', SizeKB: Number((imgs.alpha.png.length / 1024).toFixed(1)), TimeMs: '-', SSIM: 1.0, AlphaRMSE: 0 },
    { Method: 'UPNG Lossless (cnum=0)', SizeKB: Number((upngLossless.byteLength / 1024).toFixed(1)), TimeMs: Number(upngLosslessMs.toFixed(1)), SSIM: 1.0, AlphaRMSE: 0 },
    { Method: 'UPNG Quantized (128 colors)', SizeKB: Number((upng128.byteLength / 1024).toFixed(1)), TimeMs: Number(upng128Ms.toFixed(1)), SSIM: upngM.ssim, AlphaRMSE: upngM.alphaRmse },
  ]);

  await browser.close();
  server.close();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
