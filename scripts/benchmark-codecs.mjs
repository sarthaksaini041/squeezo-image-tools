import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import UPNG from 'upng-js';

async function generateRealisticPng(width, height) {
  // Deterministic photo-like pixel field (continuous gradients + deterministic grain + transparent border)
  const buf = Buffer.alloc(width * height * 4);
  let seed = 0x12345678;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = (seed >>> 24) & 31;
      const idx = (y * width + x) * 4;
      const inPhoto = x > width * 0.05 && x < width * 0.95 && y > height * 0.05 && y < height * 0.95;
      if (inPhoto) {
        buf[idx] = Math.min(255, Math.round((x / width) * 210) + noise);
        buf[idx + 1] = Math.min(255, Math.round((y / height) * 190) + ((noise * 3) & 31));
        buf[idx + 2] = Math.min(255, 80 + Math.round(((x + y) / (width + height)) * 120) + (noise >> 1));
        buf[idx + 3] = 255;
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
  const pngBuffer = await sharp(buf, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 6 })
    .toBuffer();
  return { rgba: buf, pngBuffer };
}

async function runBenchmarks() {
  const sizes = [
    { label: 'Small (256x256)', w: 256, h: 256 },
    { label: 'Medium (1280x960)', w: 1280, h: 960 },
    { label: 'Large (3000x2000 / 6MP)', w: 3000, h: 2000 },
  ];

  console.log('=== PNG CODEC BENCHMARK: Native PNG Baseline vs UPNG.js vs Oxipng (Rust WASM) ===\n');

  const oxiWasmPath = path.join(process.cwd(), 'node_modules/@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm');
  const oxiWasmBuf = await fs.readFile(oxiWasmPath);

  const tWasm0 = performance.now();
  const { default: oxiOptimise, init: oxiInit } = await import('@jsquash/oxipng/optimise.js');
  await oxiInit(oxiWasmBuf);
  const wasmLoadMs = (performance.now() - tWasm0).toFixed(1);
  console.log(`Oxipng WASM load + compile time: ${wasmLoadMs} ms\n`);

  const results = [];

  for (const s of sizes) {
    const { rgba, pngBuffer } = await generateRealisticPng(s.w, s.h);
    const rgbaAb = rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + rgba.byteLength);

    // 1. UPNG Lossless (cnum = 0)
    const memU0 = process.memoryUsage().heapUsed;
    const tU0 = performance.now();
    const upngLossless = UPNG.encode([rgbaAb], s.w, s.h, 0);
    const upngLosslessMs = performance.now() - tU0;
    const memU0Delta = Math.max(0, (process.memoryUsage().heapUsed - memU0) / (1024 * 1024));

    // 2. UPNG Quantized 128-color (cnum = 128, preserves alpha)
    const tUq0 = performance.now();
    const upngQuant = UPNG.encode([rgbaAb], s.w, s.h, 128);
    const upngQuantMs = performance.now() - tUq0;

    // 3. Oxipng Rust WASM (level 2 lossless optimization on baseline PNG)
    const pngAb = pngBuffer.buffer.slice(pngBuffer.byteOffset, pngBuffer.byteOffset + pngBuffer.byteLength);
    let oxiBytes = 0;
    let oxiMs = 0;
    let oxiErr = '';
    try {
      const tO0 = performance.now();
      const oxiRes = await oxiOptimise(pngAb, { level: 2 });
      oxiMs = performance.now() - tO0;
      oxiBytes = oxiRes.byteLength;
    } catch (e) {
      oxiErr = e instanceof Error ? e.message : String(e);
    }

    results.push({
      size: s.label,
      baselineKB: Number((pngBuffer.length / 1024).toFixed(1)),
      upngLosslessKB: Number((upngLossless.byteLength / 1024).toFixed(1)),
      upngLosslessMs: Number(upngLosslessMs.toFixed(1)),
      upngQuant128KB: Number((upngQuant.byteLength / 1024).toFixed(1)),
      upngQuantMs: Number(upngQuantMs.toFixed(1)),
      oxipngL2KB: oxiErr ? `ERR: ${oxiErr}` : Number((oxiBytes / 1024).toFixed(1)),
      oxipngL2Ms: oxiErr ? '-' : Number(oxiMs.toFixed(1)),
      heapDeltaMB: Number(memU0Delta.toFixed(2)),
    });
  }

  console.table(results);

  const heicNextPath = path.join(process.cwd(), 'node_modules/heic-to/dist/next/heic-to.js');
  const heicBuf = await fs.readFile(heicNextPath);
  const heicGz = zlib.gzipSync(heicBuf);
  console.log(`\nheic-to/next size: ${(heicBuf.length / 1024).toFixed(1)} KB raw, ${(heicGz.length / 1024).toFixed(1)} KB gzipped`);

  const oxiGz = zlib.gzipSync(oxiWasmBuf);
  console.log(`oxipng WASM size: ${(oxiWasmBuf.length / 1024).toFixed(1)} KB raw, ${(oxiGz.length / 1024).toFixed(1)} KB gzipped`);
}

runBenchmarks().catch((err) => {
  console.error(err);
  process.exit(1);
});
