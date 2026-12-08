import { strict as assert } from 'node:assert';
import sharp from 'sharp';
import { MAX_BASE64_IMAGE_BYTES, parseBase64Image, svgPreviewProblem } from '../src/lib/base64-image.ts';

const init = () => sharp({ create: { width: 8, height: 6, channels: 3, background: '#1364b6' } });
const avif = await init().avif().toBuffer();
const png = await init().png().toBuffer();
const fixture = {
  avif,
  png,
  jpg: await init().jpeg().toBuffer(),
  gif: await init().gif().toBuffer(),
  webp: await init().webp().toBuffer(),
  bmp: Buffer.from('Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8A', 'base64'),
};
for (const [ext, fixtureBytes] of Object.entries(fixture)) {
  const result = parseBase64Image(fixtureBytes.toString('base64url'));
  assert.equal(result.ext, ext);
  assert.deepEqual(Buffer.from(result.bytes), fixtureBytes);
  assert.equal(result.mismatch, false);
}

function ftyp(major, minor, brands, extended = false) {
  const head = extended ? 16 : 8;
  const out = Buffer.alloc(head + 8 + brands.length * 4);
  out.writeUInt32BE(extended ? 1 : out.length, 0);
  out.write('ftyp', 4);
  if (extended) out.writeUInt32BE(out.length, 12);
  out.write(major, head);
  out.write(minor, head + 4);
  brands.forEach((brand, i) => out.write(brand, head + 8 + i * 4));
  return out;
}
const check = (bytes) => parseBase64Image(bytes.toString('base64'));
assert.equal(check(ftyp('mif1', '0000', ['avis'])).mime, 'image/avif');
assert.equal(check(ftyp('mif1', '0000', ['avif'], true)).mime, 'image/avif');
assert.match(check(ftyp('mif1', 'avif', ['mif1'])).error, /do not match/);
assert.match(check(ftyp('mp42', '0000', ['mp42'])).error, /do not match/);
const declaredTooLong = Buffer.from(ftyp('avif', '0000', ['mif1']));
declaredTooLong.writeUInt32BE(200, 0);
assert.match(check(declaredTooLong).error, /do not match/);
assert.match(check(declaredTooLong.subarray(0, 12)).error, /do not match/);
assert.match(parseBase64Image('SGVsbG8=').error, /do not match/);
assert.match(parseBase64Image('data:image/png;base64,SGVsbG8=').error, /do not match/);
assert.match(parseBase64Image('data:image/png,abc').error, /Use a Base64/);
assert.match(parseBase64Image('ab!').error, /not valid/);
assert.match(parseBase64Image('a===').error, /not valid/);
assert.equal(parseBase64Image(''), null);
assert.equal(parseBase64Image(`data:IMAGE/PNG;BASE64,${avif.toString('base64')}`).mismatch, true);
assert.equal(parseBase64Image(`data:application/octet-stream;base64,${avif.toString('base64')}`).mismatch, false);
assert.equal(parseBase64Image(`data:image/jpg;base64,${fixture.jpg.toString('base64')}`).mismatch, false);
assert.deepEqual(Buffer.from(parseBase64Image(`' \n${png.toString('base64')}\n'`).bytes), png);
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="6"/></svg>';
for (const example of [svg, ' \n<!-- ordinary export -->\n' + svg,
  '\ufeff<?xml version="1.0"?>\n<!-- ' + 'a'.repeat(720) + ' -->\n<!-- second comment -->' + svg]) {
  const bytes = Buffer.from(example);
  const result = check(bytes);
  assert.equal(result.ext, 'svg');
  assert.deepEqual(Buffer.from(result.bytes), bytes);
}
assert.match(check(Buffer.from('<!-- unterminated comment ' + svg)).error, /do not match/);
assert.match(check(Buffer.from('<!-- not an image -->ordinary text')).error, /do not match/);
assert.match(svgPreviewProblem(new Uint8Array(512 * 1024 + 1)), /512 KiB/);
assert.match(parseBase64Image('A'.repeat(4 * Math.ceil(MAX_BASE64_IMAGE_BYTES / 3) + 4)).error, /10 MiB/);
assert.match(parseBase64Image('A'.repeat(4 * Math.ceil(MAX_BASE64_IMAGE_BYTES / 3))).error, /10 MiB/);
assert.match(parseBase64Image(' '.repeat(16 * 1024 * 1024)).error, /input is too long/);
console.log('Base64 bytes, supported signatures, bounded Unicode SVG preamble, input limits, AVIF bounds and malformed fixtures passed.');
