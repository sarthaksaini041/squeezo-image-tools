import assert from 'node:assert/strict';
import { defaults, readRecipe, variantWidths } from '../src/lib/image-engine/converter.ts';

assert.deepEqual(readRecipe(JSON.stringify({ ...defaults, filename: 'discard.png' })), defaults);
for (const invalid of [{ quality: 101 }, { format: 'svg' }, { maxWidth: -1 }, { maxWidth: 1.2 }, { maxWidth: 16385 }, { background: 'invalid' }]) {
  assert.equal(readRecipe(JSON.stringify({ ...defaults, ...invalid })), null);
}
for (const invalid of [null, 'not JSON', 'null', '{}']) assert.equal(readRecipe(invalid), null);
for (const width of [1, 479, 480, 481, 960, 1279, 1440, 3200]) {
  const variants = variantWidths(width);
  assert.equal(variants.at(-1), width);
  assert.ok(variants.every((w, i) => !i || w > variants[i - 1]));
  assert.ok(variants.every(w => w <= width));
}
console.log('Converter recipe validation and responsive width tests passed.');
