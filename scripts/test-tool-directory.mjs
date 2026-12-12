import assert from 'node:assert/strict';
import { searchToolDirectory } from '../src/lib/search/tool-directory';

const check = (query, category = 'all') => {
  const { tools, presets } = searchToolDirectory(query, category);
  return [tools.map(({ slug }) => slug), presets.map(({ targetKb }) => targetKb)];
};

for (const [phrase, target] of [
  ['HEIC to JPG', 'heic-to-jpg'], ['JPG to WebP', 'jpg-to-webp'],
  ['WebP to JPG', 'webp-to-jpg'], ['convert webp to JPEG', 'webp-to-jpg'],
  ['PNG to JPG', 'png-to-jpg'], ['JPG to PNG', 'jpg-to-png'],
]) {
  assert.deepEqual(check(phrase), [[target], []], phrase);
  assert.deepEqual(check(phrase, 'convert'), [[target], []], phrase);
  assert.deepEqual(check(phrase, 'documents'), [[], []], phrase);
}

assert.deepEqual(check('make my photo less than 50 KB'), [['compress-image-to-kb'], [50]]);
assert.deepEqual(check('image under 20kb', 'compress'), [['compress-image-to-kb'], [20]]);
assert.deepEqual(check('please make my jpg below 50kb'), [['compress-image-to-kb'], [50]]);
assert.deepEqual(check('make my photo less than 37 KB'), [['compress-image-to-kb'], []]);
assert.deepEqual(check('make my photo less than 50 KB', 'convert'), [[], []]);
assert.deepEqual(check('create a transparent logo'), [['remove-image-background'], []]);
assert.deepEqual(check('create a transparent logo', 'convert'), [[], []]);
assert.deepEqual(check('resize a signature for an exam'), [['signature-resizer', 'application-kit'], []]);
assert.deepEqual(check('resize a signature for an exam', 'documents'), [['signature-resizer', 'application-kit'], []]);
assert.deepEqual(check('50 KB'), [['compress-image-to-kb', 'increase-image-size-in-kb'], [50]]);
assert.deepEqual(check('reduce a PDF to 200 KB'), [['compress-pdf-to-kb'], []]);
assert.deepEqual(check('convert my iPhone photo to JPG'), [['heic-to-jpg'], []]);
assert.deepEqual(check('make a passport photo'), [['passport-photo-maker'], []]);
assert.deepEqual(check('remove the white background'), [['remove-image-background'], []]);
assert.deepEqual(check('make my photo less than 1,050 KB'), [[], []]);
assert.deepEqual(check('make my photo less than 12.50 KB'), [[], []]);
assert.deepEqual(check('enlarge my photo to at least 50 KB'), [[], []]);
assert.deepEqual(check('this tool does not exist'), [[], []]);
assert.equal(check('')[0].length, 32);
assert.equal(check('', 'convert')[0].length, 6);
console.log('Tool directory: directional, task, fallback, preset and category checks passed.');
