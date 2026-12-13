import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import exifr from 'exifr';
import {
  detectFormatFromBytes,
  sanitizeSvgText,
  validateImageFile,
} from '../src/lib/image-engine/magic-bytes';
import { padJpegToMinimum } from '../src/lib/image-engine/codecs';
import { encodePngsToIco } from '../src/lib/image-engine/ico-encoder';
import {
  stripJpegMetadataBytes,
  stripPngMetadataBytes,
  stripWebpMetadataBytes,
} from '../src/lib/image-engine/metadata';
import { PASSPORT_PRESETS } from '../src/data/passport-presets';
import { SIGNATURE_PRESETS } from '../src/data/signature-presets';
import { gateSignaturePixelIssues, signatureByteRange, signatureFileIssues } from '../src/lib/image-engine/signature-check';
import { optimizeStrictPng } from '../src/lib/image-engine/strict-png';
import { readDpi as readVerifiedDpi } from '../src/lib/image-engine/dpi';
import { checkPhotoRequirements, parsePhotoRequirements } from '../src/lib/image-engine/photo-preflight';
import { readJpegStoredDimensions } from '../src/lib/image-engine/compression-estimate';
import { kbTargetBytes } from '../src/lib/image-engine/kb-target';
import { TOOLS } from '../src/data/tools';
import { printLength } from '../src/components/tools/shared/print-length';
import { printFit, printPlan } from '../src/lib/image-engine/print-plan';

assert.equal(printLength(1 / 65535, 2), '0.000015');
assert.equal(printLength(2.54 / 65535, 1), '0.000039');
assert.equal(printLength(1 / 1000000, 2), 'less than 0.00001');
assert.equal(printLength(3, 2), '3.00');
assert.equal(printLength(7.62, 1), '7.6');
assert.deepEqual(printFit('8', '6', 'in', 1600, 900), { width: 8, height: 4.5, gap: 0.75, axis: 'top and bottom', ppi: 200 });
assert.deepEqual(printFit('8', '6', 'in', 900, 1600), { width: 3.375, height: 6, gap: 2.3125, axis: 'left and right', ppi: 266 });
assert.deepEqual(printFit('25.4', '50.8', 'mm', 300, 600), { width: 25.4, height: 50.8, gap: 0, axis: null, ppi: 300 });
assert.equal(printFit('6', '4', 'in', 1200, 800).ppi, 200);
assert.equal(printFit('5.08', '2.54', 'cm', 1000, 400).ppi, 500);
assert.equal(printFit('99999', '1', 'in', 1, 1).ppi, 1);
assert.equal(printFit('99999', '99999', 'in', 1, 1).ppi, 0);
assert.equal(printFit('6', '4', 'in', 16384, 16384), null);
assert.equal(printFit('', '4', 'in', 1200, 800), null);
assert.equal(printFit('6', '4', 'in', 0, 800), null);
assert.deepEqual(printPlan('6', '4', 'in', '300', 1200, 800), { x: 1800, y: 1200, maxPpi: 200, ppi: 300, tooLarge: false });
assert.deepEqual(printPlan('35', '45', 'mm', '300', 420, 540), { x: 414, y: 532, maxPpi: 304, ppi: 300, tooLarge: false });
assert.deepEqual(printPlan('3.5', '4.5', 'cm', '300', 420, 540), printPlan('35', '45', 'mm', '300', 420, 540));
assert.equal(printPlan('25.4', '50.8', 'mm', '300', null, null).x, 300);
assert.equal(printPlan('25.4', '50.8', 'mm', '300', null, null).maxPpi, null);
assert.equal(printPlan('16.384', '1', 'in', '1000', 1, 1).tooLarge, false);
assert.equal(printPlan('16.385', '1', 'in', '1000', 1, 1).tooLarge, true);
assert.equal(printPlan('10', '5', 'in', '1000', 1, 1).tooLarge, false);
assert.equal(printPlan('10', '5.001', 'in', '1000', 1, 1).tooLarge, true);
for (const invalid of ['', '0', '-2', '1e3', '2.1234', '3,000', 'Infinity']) assert.equal(printPlan(invalid, '4', 'in', '300', 1200, 800), null);
for (const invalid of ['', '0', '-2', '1e3', '200.5', '65536']) assert.equal(printPlan('6', '4', 'in', invalid, 1200, 800), null);

// The 20 KB form preset must not accept a file between 20,000 and 20,480 bytes.
assert.deepEqual([20, 50, 100].map((kb) => kbTargetBytes(kb, true)), [20_000, 50_000, 100_000]);
assert.equal(kbTargetBytes(20, false), 20_480);
assert.equal(kbTargetBytes(20.2, false), 20_684);
assert.equal(kbTargetBytes(20.0005, false), 20_480);
assert.equal(kbTargetBytes(20 + 1 / 1024, false), 20_481);
assert.equal(kbTargetBytes(19.999, true), 19_999);
assert.equal(kbTargetBytes(1.001, true), 1001);
assert.equal(kbTargetBytes(19.9999, true), 19_999);

const jeePreset = SIGNATURE_PRESETS.find(({ id }) => id === 'nta-jee-signature');
assert.ok(jeePreset);
assert.equal(jeePreset.dimensionIsEditorDefaultOnly, true);
const jeeRange = signatureByteRange(jeePreset.minKb, jeePreset.maxKb, true);
assert.deepEqual(jeeRange, { minBytes: 10_000, maxBytes: 100_000 });
for (const [bytes, ok] of [[9999, false], [10000, true], [100000, true], [100001, false]]) {
  assert.equal(signatureFileIssues('jpeg', bytes, jeeRange).length === 0, ok);
}
const gate = SIGNATURE_PRESETS.find(({ id }) => id === 'gate-signature');
assert.equal(gate.officialSourceUrl, 'https://gate2027.iitm.ac.in/photograph_and_signature');
for (const [w, h] of [[450, 150], [275, 100], [375, 100], [250, 80], [580, 180]]) {
  assert.deepEqual(gateSignaturePixelIssues(w, h), [], `${w}x${h}`);
}
for (const [w, h] of [[274, 100], [376, 100], [249, 80], [581, 180], [250, 79], [580, 181]]) {
  assert.equal(gateSignaturePixelIssues(w, h).length, 1, `${w}x${h}`);
}
const sscRange = signatureByteRange(10, 20, true);
assert.equal(signatureFileIssues('jpeg', 20_000, sscRange).length, 0);
assert.equal(signatureFileIssues('jpeg', 20_001, sscRange).length, 1);
assert.equal(signatureFileIssues('png', 20_000, sscRange).length, 1);
assert.deepEqual(signatureByteRange(10, 20, false), { minBytes: 10_240, maxBytes: 20_480 });
assert.deepEqual(signatureByteRange(1.001, 1.001, false), { minBytes: 1026, maxBytes: 1025 });

const storedJpgHeader = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 4, 0, 0, 0xff, 0xc2, 0, 8, 8, 0, 120, 0, 100, 1]);
assert.deepEqual(readJpegStoredDimensions(storedJpgHeader), { width: 100, height: 120 });
assert.equal(readJpegStoredDimensions(storedJpgHeader.subarray(0, 12)), null);
const invalidSegment = storedJpgHeader.slice(); invalidSegment[5] = 255;
assert.equal(readJpegStoredDimensions(invalidSegment), null);
const rules20 = parsePhotoRequirements(20_000, true, 'jpeg', '10', '100', '120');
assert.deepEqual(rules20, { maxBytes: 20_000, minBytes: 10_000, format: 'jpeg', width: 100, height: 120 });
const photo20 = { name: 'photo.JPG', format: 'jpeg', width: 100, height: 120, bytes: 20_000 };
assert.deepEqual(checkPhotoRequirements(photo20, rules20), []);
assert.deepEqual(checkPhotoRequirements({ ...photo20, storedPixels: false }, rules20), ['The stored JPG dimensions could not be verified. Check the dimensions in your image editor.']);
assert.deepEqual(checkPhotoRequirements({ ...photo20, bytes: 20_001 }, rules20), ['Above the maximum of 20,000 bytes.']);
assert.deepEqual(checkPhotoRequirements({ ...photo20, bytes: 9_999 }, rules20), ['Below the minimum of 10,000 bytes.']);
assert.deepEqual(checkPhotoRequirements({ ...photo20, format: 'png', width: 99 }, rules20), ['The form needs JPG, but this file is PNG.', 'Width must be 100 px.']);
assert.deepEqual(checkPhotoRequirements({ ...photo20, name: 'photo.png' }, rules20), ['The filename extension does not match the JPG image format.']);
assert.equal(parsePhotoRequirements(20_000, true, 'jpeg', '20.001', '', ''), null);
assert.equal(parsePhotoRequirements(20_000, true, 'jpeg', '', '100.25', ''), null);
assert.equal(parsePhotoRequirements(20_480, false, 'auto', '10', '', '').minBytes, 10_240);

const dpiRules300 = parsePhotoRequirements(20_000, true, 'auto', '', '', '', '300');
assert.equal(dpiRules300.dpi, 300);
assert.equal(parsePhotoRequirements(20_000, true, 'auto', '', '', '', '299.5'), null);
assert.deepEqual(checkPhotoRequirements({ ...photo20, storedDpi: { x: 300, y: 300 } }, dpiRules300), []);
assert.deepEqual(checkPhotoRequirements({ ...photo20, storedDpi: { x: 300, y: 299 } }, dpiRules300), ['Expected 300 DPI, found 300 × 299 DPI.']);
assert.deepEqual(checkPhotoRequirements(photo20, dpiRules300), ['No stored DPI could be verified in this file.']);
assert.deepEqual(checkPhotoRequirements({ ...photo20, format: 'webp' }, dpiRules300), ['Stored DPI can only be checked for JPG and PNG.']);

async function run() {
  console.log('1. Testing magic-byte format detection & SVG sanitizer...');
  const jpgBuf = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 120, g: 160, b: 200 } },
  })
    .jpeg({ quality: 85 })
    .withExif({
      IFD0: { Make: 'Canon', Model: 'EOS Test' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28 36 50', GPSLongitudeRef: 'E', GPSLongitude: '77 12 32' },
    })
    .toBuffer();

  const pngBuf = await sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 0.5 } },
  })
    .png()
    .toBuffer();

  const webpBuf = await sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 0.5 } },
  })
    .webp()
    .toBuffer();

  const pngDensity = await sharp(pngBuf).png().withMetadata({ density: 300 }).toBuffer();
  const verifiedPng = await optimizeStrictPng(new Blob([pngDensity], { type: 'image/png' }));
  assert.ok(verifiedPng.blob.size <= pngDensity.length);
  const badIdat = Buffer.from(pngDensity);
  badIdat[badIdat.indexOf('IDAT') + 4] ^= 1;
  await assert.rejects(optimizeStrictPng(new Blob([badIdat], { type: 'image/png' })), /PNG could not be verified/);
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
  const unknownCriticalPng = insertPrivateChunk(pngDensity, 'VpAg');
  const untouchedCriticalPng = await optimizeStrictPng(new Blob([unknownCriticalPng], { type: 'image/png' }));
  assert.ok(untouchedCriticalPng.usedOriginalFallback);
  assert.deepEqual(Buffer.from(await untouchedCriticalPng.blob.arrayBuffer()), unknownCriticalPng);
  const densityAt = pngDensity.indexOf('pHYs');
  assert.ok(densityAt > 4);
  assert.deepEqual(readVerifiedDpi(pngDensity, { requireBothAxes: true }), { x: 300, y: 300, source: 'png' });
  const badDensity = Buffer.from(pngDensity);
  badDensity[densityAt + 16] ^= 1;
  assert.equal(readVerifiedDpi(badDensity, { requireBothAxes: true }).source, 'none');
  assert.equal(readVerifiedDpi(pngDensity.subarray(0, densityAt + 13), { requireBothAxes: true }).source, 'none');
  assert.equal(detectFormatFromBytes(new Uint8Array(jpgBuf)), 'jpeg');
  assert.equal(detectFormatFromBytes(new Uint8Array(pngBuf)), 'png');
  assert.equal(detectFormatFromBytes(new Uint8Array(webpBuf)), 'webp');

  const spoofedFile = new Blob([Buffer.from('not an image payload at all')]);
  const spoofCheck = await validateImageFile(spoofedFile, ['jpeg', 'png']);
  assert.equal(spoofCheck.valid, false);

  const emptyCheck = await validateImageFile(new Blob([]), ['jpeg']);
  assert.equal(emptyCheck.valid, false);

  const svgBad = sanitizeSvgText('<svg><script>alert(1)</script></svg>');
  assert.equal(svgBad.safe, false);
  const svgOnload = sanitizeSvgText('<svg onload="alert(1)"></svg>');
  assert.equal(svgOnload.safe, false);
  const svgGood = sanitizeSvgText('<svg viewBox="0 0 24 24"><rect width="24" height="24"/></svg>');
  assert.equal(svgGood.safe, true);

  const sourcePixels = await sharp(jpgBuf).raw().toBuffer();
  for (const extraBytes of [1, 4, 65538]) {
    const padded = await padJpegToMinimum(new Blob([jpgBuf], { type: 'image/jpeg' }), jpgBuf.length + extraBytes);
    assert.equal(padded.size, jpgBuf.length + extraBytes);
    assert.deepEqual(await sharp(Buffer.from(await padded.arrayBuffer())).raw().toBuffer(), sourcePixels);
  }

  console.log('2. Testing lossless JPEG / PNG / WebP metadata stripping...');
  const beforeExif = await exifr.parse(jpgBuf, { gps: true, exif: true });
  assert.equal(beforeExif?.Make, 'Canon');
  assert.ok(typeof beforeExif?.latitude === 'number');

  const strippedJpg = stripJpegMetadataBytes(new Uint8Array(jpgBuf), {
    stripExifGps: true,
    stripXmp: true,
    stripIptc: true,
    stripComments: true,
    stripIcc: true,
  });
  const afterExif = await exifr.parse(strippedJpg, { gps: true, exif: true });
  assert.equal(afterExif, undefined, 'Stripped JPEG must contain 0 EXIF/GPS tags');
  const decodedStripped = await sharp(Buffer.from(strippedJpg)).metadata();
  assert.equal(decodedStripped.width, 64);
  assert.equal(decodedStripped.height, 64);

  // Test PNG tEXt/iTXt stripping
  const pngWithMeta = await sharp(pngBuf)
    .withMetadata({ exif: { IFD0: { Software: 'TestApp' } } })
    .png()
    .toBuffer();
  const strippedPng = stripPngMetadataBytes(new Uint8Array(pngWithMeta), {
    stripExifGps: true,
    stripXmp: true,
    stripIptc: true,
    stripComments: true,
    stripIcc: true,
  });
  const pngMetaAfter = await exifr.parse(strippedPng).catch(() => undefined);
  assert.equal(pngMetaAfter?.Software, undefined);
  assert.equal(pngMetaAfter?.ProfileName, undefined);
  const decodedPngAfter = await sharp(Buffer.from(strippedPng)).metadata();
  assert.equal(decodedPngAfter.width, 64);

  // Test WebP RIFF stripper keeps valid WebP
  const webpWithMeta = await sharp(webpBuf)
    .withMetadata({ exif: { IFD0: { Make: 'Sony' } } })
    .webp()
    .toBuffer();
  const strippedWebp = stripWebpMetadataBytes(new Uint8Array(webpWithMeta), {
    stripExifGps: true,
    stripXmp: true,
    stripIptc: true,
    stripComments: true,
  });
  assert.equal(detectFormatFromBytes(strippedWebp), 'webp');
  const webpAfterExif = await exifr.parse(strippedWebp).catch(() => undefined);
  assert.equal(webpAfterExif?.Make, undefined);

  console.log('3. Testing binary ICO encoder...');
  const png16 = new Uint8Array(await sharp(pngBuf).resize(16, 16).png().toBuffer());
  const png32 = new Uint8Array(await sharp(pngBuf).resize(32, 32).png().toBuffer());
  const png48 = new Uint8Array(await sharp(pngBuf).resize(48, 48).png().toBuffer());
  const icoBytes = encodePngsToIco([
    { width: 16, height: 16, pngBytes: png16 },
    { width: 32, height: 32, pngBytes: png32 },
    { width: 48, height: 48, pngBytes: png48 },
  ]);
  assert.equal(icoBytes[0], 0);
  assert.equal(icoBytes[1], 0);
  assert.equal(icoBytes[2], 1);
  assert.equal(icoBytes[3], 0);
  assert.equal(icoBytes[4], 3); // 3 images

  console.log('4. Validating tool routes + passport & signature preset schemas...');
  assert.ok(TOOLS.some(({ slug }) => slug === 'remove-image-background'));
  const slugs = new Set(TOOLS.map((t) => t.slug));
  assert.equal(slugs.size, TOOLS.length);

  for (const p of PASSPORT_PRESETS) {
    assert.ok(p.digitalPixels.width > 0 && p.digitalPixels.height > 0);
    assert.ok(p.officialSourceUrl.startsWith('https://'));
    assert.match(p.lastVerifiedDate, /^\d{4}-\d{2}-\d{2}$/);
  }
  for (const s of SIGNATURE_PRESETS) {
    assert.ok(s.widthPx > 0 && s.heightPx > 0);
    assert.ok(s.minKb <= s.maxKb);
    assert.ok(s.officialSourceUrl.startsWith('https://'));
    assert.match(s.lastVerifiedDate, /^\d{4}-\d{2}-\d{2}$/);
  }

  console.log('5. Testing Lanczos-3 resampler, JFIF DPI header, progressive/extended metadata, and header scanners...');
  const {
    lanczosResizeRgba,
    injectJpegDpi,
    detectPngMayHaveAlphaFromHeader,
    detectWebpMayHaveAlphaFromHeader,
    detectColorProfileName,
  } = await import('../src/lib/image-engine');

  // 5a. Lanczos solid-color conservation & edge-premultiply halo check
  const solidSrc = new Uint8ClampedArray(40 * 40 * 4);
  for (let i = 0; i < solidSrc.length; i += 4) {
    solidSrc[i] = 123;
    solidSrc[i + 1] = 200;
    solidSrc[i + 2] = 45;
    solidSrc[i + 3] = 255;
  }
  const solidResized = lanczosResizeRgba(solidSrc, 40, 40, 10, 10);
  for (let i = 0; i < solidResized.data.length; i += 4) {
    assert.ok(Math.abs(solidResized.data[i] - 123) <= 1, `Red drifted to ${solidResized.data[i]}`);
    assert.ok(Math.abs(solidResized.data[i + 1] - 200) <= 1, `Green drifted to ${solidResized.data[i + 1]}`);
    assert.ok(Math.abs(solidResized.data[i + 2] - 45) <= 1, `Blue drifted to ${solidResized.data[i + 2]}`);
    assert.equal(solidResized.data[i + 3], 255);
  }

  // Halo check: half white opaque (255,255,255,255), half black transparent (0,0,0,0)
  const alphaEdge = new Uint8ClampedArray(32 * 8 * 4);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = (y * 32 + x) * 4;
      if (x < 16) {
        alphaEdge[idx] = 255;
        alphaEdge[idx + 1] = 255;
        alphaEdge[idx + 2] = 255;
        alphaEdge[idx + 3] = 255;
      }
    }
  }
  const alphaDown = lanczosResizeRgba(alphaEdge, 32, 8, 8, 2);
  for (let i = 0; i < alphaDown.data.length; i += 4) {
    if (alphaDown.data[i + 3] > 8) {
      assert.ok(alphaDown.data[i] >= 250, `Premultiplied alpha halo detected: R=${alphaDown.data[i]} a=${alphaDown.data[i + 3]}`);
    }
  }

  // 5b. JFIF DPI injection verified via Sharp
  const baseJpg = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 40, b: 80 } },
  })
    .jpeg({ quality: 85, progressive: true })
    .toBuffer();
  const dpi300Buf = Buffer.from(injectJpegDpi(new Uint8Array(baseJpg), 300));
  const dpiMeta = await sharp(dpi300Buf).metadata();
  assert.equal(dpiMeta.density, 300, `Expected 300 DPI JFIF header, got ${dpiMeta.density}`);

  // 5c. Progressive JPEG + APP2 MPF + trailing EOI stripping while keeping ICC when stripIcc=false
  const makeJpegSeg = (markerByte, payload) => {
    const len = payload.length + 2;
    return Buffer.concat([Buffer.from([0xff, markerByte, (len >> 8) & 0xff, len & 0xff]), payload]);
  };
  const fakeMpf = makeJpegSeg(0xe2, Buffer.from('MPF\0abcd', 'latin1'));
  const fakeExtXmp = makeJpegSeg(0xe1, Buffer.from('http://ns.adobe.com/xmp/extension/\0xy', 'latin1'));
  const trailingJunk = Buffer.from('SECRET_TRAILING_PAYLOAD_AFTER_EOI', 'utf8');
  const dirtyProgressiveJpg = Buffer.concat([
    baseJpg.subarray(0, 2),
    fakeMpf,
    fakeExtXmp,
    baseJpg.subarray(2),
    trailingJunk,
  ]);
  const cleanedProg = stripJpegMetadataBytes(new Uint8Array(dirtyProgressiveJpg), {
    stripExifGps: true,
    stripXmp: true,
    stripIptc: true,
    stripComments: true,
    stripIcc: false,
  });
  assert.ok(!Buffer.from(cleanedProg).includes('SECRET_TRAILING'), 'Trailing post-EOI bytes must be stripped');
  assert.ok(!Buffer.from(cleanedProg).includes('xmp/extension'), 'Extended XMP must be stripped');
  assert.ok(!Buffer.from(cleanedProg).includes('MPF\0'), 'APP2 MPF must be stripped when stripExifGps=true');
  const progDecodedMeta = await sharp(Buffer.from(cleanedProg)).metadata();
  assert.equal(progDecodedMeta.width, 64);
  assert.equal(progDecodedMeta.height, 64);

  // 5d. Header alpha & ICC scanners
  const opaquePngBuf = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .png()
    .toBuffer();
  assert.equal(detectPngMayHaveAlphaFromHeader(new Uint8Array(opaquePngBuf)), false);
  assert.equal(detectPngMayHaveAlphaFromHeader(new Uint8Array(pngBuf)), true);

  const opaqueWebp = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .webp()
    .toBuffer();
  assert.equal(detectWebpMayHaveAlphaFromHeader(new Uint8Array(opaqueWebp)), false);

  const p3Jpg = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 255, g: 0, b: 0 } },
  })
    .pipelineColourspace('rgb16')
    .withIccProfile('p3')
    .jpeg({ quality: 90 })
    .toBuffer();
  assert.equal(detectColorProfileName(new Uint8Array(p3Jpg)), 'Display P3');

  console.log('6. Testing photo edge guidance for alpha masks...');
  const { refineMask } = await import('../src/lib/background-removal/refine-mask.ts');
  const maskSize = 32, guideWidth = 128, guideHeight = 64;
  for (const invert of [false, true]) {
    const shade = (right) => (right !== invert ? 0.9 : 0.1);
    const guide = Float32Array.from({ length: maskSize ** 2 }, (_, i) => shade(i % maskSize >= maskSize / 2));
    const matte = Float32Array.from({ length: maskSize ** 2 }, (_, i) => Math.max(0, Math.min(1, (i % maskSize - 13.5) / 4)));
    const detail = Float32Array.from({ length: guideWidth * guideHeight }, (_, i) => shade(i % guideWidth >= guideWidth / 2));
    const alpha = refineMask(matte, guide, maskSize, detail, guideWidth, guideHeight);
    let baseError = 0;
    let guidedError = 0;
    for (let x = 0; x < guideWidth; x++) {
      const mapped = Math.max(0, Math.min(maskSize - 1, ((x + 0.5) / guideWidth) * maskSize - 0.5));
      const left = Math.floor(mapped);
      const simpleAlpha = 255 * (matte[left] + (mapped - left) * (matte[Math.min(left + 1, maskSize - 1)] - matte[left]));
      const expected = x < guideWidth / 2 ? 0 : 255;
      baseError += Math.abs(simpleAlpha - expected);
      guidedError += Math.abs(alpha[x] - expected);
    }
    assert.equal(alpha[0], 0);
    assert.equal(alpha.at(-1), 255);
    assert.ok(guidedError < baseError * 0.8, 'Guide must sharpen edges in both directions');
  }


  console.log('7. Testing color guidance for equally bright subject edges...');
  const { imageLuminance } = await import('../src/lib/background-removal/refine-mask.ts');
  const makeEdge = (w, h, palette, invert) => {
    const pixels = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const color = palette[Number((i % w >= w / 2) !== invert)];
      pixels.set([...color, 255], i * 4);
    }
    return pixels;
  };
  for (const palette of [[[255, 0, 0], [0, 76, 0]], [[0, 0, 255], [0, 26, 0]]]) {
    for (const invert of [false, true]) {
      const pixels = makeEdge(maskSize, maskSize, palette, invert);
      const detail = makeEdge(guideWidth, guideHeight, palette, invert);
      const matte = Float32Array.from({ length: maskSize ** 2 }, (_, i) => Math.max(0, Math.min(1, (i % maskSize - 13.5) / 4)));
      const args = [matte, imageLuminance(pixels), maskSize, imageLuminance(detail), guideWidth, guideHeight];
      const old = refineMask(...args);
      const refined = refineMask(...args, { guide: pixels, detail });
      const error = (row) => row.slice(0, guideWidth).reduce((sum, value, x) => sum + Math.abs(value - (x < guideWidth / 2 ? 0 : 255)), 0);
      assert.ok(error(refined) < 0.8 * error(old), 'Chroma guide must sharpen equal-luminance edges of either polarity');
      for (let i = 0; i < refined.length; i++) {
        if (old[i] === 0 || old[i] === 255) assert.equal(refined[i], old[i], 'Confident output must stay untouched');
      }
    }
  }
  const gray = [[16, 16, 16], [210, 210, 210]];
  const grayGuide = makeEdge(maskSize, maskSize, gray, false);
  const grayDetail = makeEdge(guideWidth, guideHeight, gray, false);
  const grayMatte = Float32Array.from({ length: maskSize ** 2 }, (_, i) => Math.max(0, Math.min(1, (i % maskSize - 13.5) / 4)));
  const grayArgs = [grayMatte, imageLuminance(grayGuide), maskSize, imageLuminance(grayDetail), guideWidth, guideHeight];
  assert.deepEqual(refineMask(...grayArgs), refineMask(...grayArgs, { guide: grayGuide, detail: grayDetail }));

  // Baselines from the original full integral-image implementation. Vary both
  // axes to exercise the top edge, ring wraparound, and repeated bottom row.
  for (const [size, expected] of [
    [3, '05c6ea3e5b830cea364565511ef2ed6ddf1b945210809f9c8a1cb743cc7d8b12'],
    [7, '6d96bb6d51a13b7c5f3ecdf085bcdb471f9c5c3feb5218f50f780fbe9c54949a'],
    [8, '1c70e0b04011aa7f35125c15f7deb42c45b8a3d0c474d01b52b4d43450ab58c3'],
    [17, 'a5dc8a1f99bd79a0c4778cfb8fa12930ad7db661fa8537da89ed196e7005b1c8'],
  ]) {
    const pattern = (length, a, b) => Float32Array.from({ length }, (_, i) => ((i * a + Math.floor(i / size) * b) % 211) / 210);
    const alpha = refineMask(pattern(size ** 2, 11, 37), pattern(size ** 2, 17, 71), size, pattern(15 * 18, 41, 53), 15, 18);
    assert.equal(createHash('sha256').update(alpha).digest('hex'), expected);
  }

  console.log('ALL ENGINE UNIT CHECKS PASSED.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
