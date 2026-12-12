import assert from 'node:assert/strict';
import { appendResult, stageTransfer, takeTransfer } from '../src/lib/image-session.ts';

const photo = name => new File([name], name, {type: 'image/png'});
const original = photo('private.png');
const cropped = {file: photo('cropped.png'), label: 'Crop'};
const rotated = {file: photo('rotated.png'), label: 'Rotate'};
const one = appendResult(null, original, cropped);
const both = appendResult(one, cropped.file, rotated);
assert.equal(one.versions.length, 2);
assert.equal(both.index, 2);
assert.deepEqual(both.versions.map(v => v.file), [original, cropped.file, rotated.file]);
const branch = appendResult({...both, index: 0}, original, rotated);
assert.deepEqual(branch.versions.map(v => v.file), [original, rotated.file]);
const unrelated = appendResult(both, photo('separate'), rotated);
assert.equal(unrelated.versions[0].file.name, 'separate');
let history = both;
for (let i = 0; i < 8; i++) {
  history = appendResult(history, history.versions.at(-1).file, {file: photo('step-' + i), label: 'Edit'});
}
assert.equal(history.versions.length, 6);
assert.equal(history.versions[0].file, original);
assert.equal(history.versions.at(-1).file.name, 'step-7');
const heavy = appendResult(history, history.versions.at(-1).file, {file: {size: 96*1024*1024}, label: 'Large'});
assert.equal(heavy.versions.length, 2);
assert.equal(heavy.versions[0].file, original);
stageTransfer('/crop/', both);
assert.equal(takeTransfer('/resize/'), null);
assert.equal(takeTransfer('/crop/'), null);
stageTransfer('/crop/', one);
assert.equal(takeTransfer('/crop/'), one);
assert.equal(takeTransfer('/crop/'), null);
console.log('Image session history, branching, eviction and one-shot transfers passed.');
