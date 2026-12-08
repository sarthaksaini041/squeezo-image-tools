import { sanitizeRequirements as sanitizeNoticeRequirements } from '../src/lib/notice/sanitize';
import assert from 'node:assert/strict';
import { PASSPORT_PRESETS } from '../src/data/passport-presets';
import { SIGNATURE_PRESETS } from '../src/data/signature-presets';
import {
  measureFace, frameMetrics, planCrop, planCovers, outputToSource, CROWN_ESTIMATE_FACTOR,
} from '../src/lib/photo-check/geometry';
import {
  evaluateChecks, summarizeChecks, countSignificantFaces,
} from '../src/lib/photo-check/checks';
import {
  impossibleByteRange, kbRangeBytes, parseHeadCoverage, targetFromPassportPreset, targetFromCustom, targetFromRequirement,
} from '../src/lib/photo-check/target';
import { backgroundStats, exposureStats, grayFromRgba, laplacianVariance } from '../src/lib/photo-check/stats';
import {
  KIT_PRESETS, findKitPreset, searchKitPresets, groupKitPresets, requiredSlots, sanitizeRequirements,
  describeRule, kitFilename,
} from '../src/lib/kit/presets';
import { KIT_BUILDER_PATH } from '../src/lib/requirements/types';
import { TOOLS } from '../src/data/tools';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} +/- ${tol}, got ${a}`);

/** Builds 68 landmarks for a front-facing face of crown-to-chin height H, eyes at (cx, cy). */
function syntheticFace({ cx, cy, H, tiltDeg = 0, turn = 0 }) {
  const local = [];
  for (let i = 0; i <= 16; i++) {
    const t = (Math.PI * i) / 16;
    local.push([-0.34 * H * Math.cos(t), 0.15 * H + 0.405 * H * Math.sin(t)]);
  }
  for (let i = 0; i < 10; i++) local.push([(i < 5 ? -0.25 + i * 0.045 : 0.07 + (i - 5) * 0.045) * H, -0.07 * H]);
  for (let i = 0; i < 9; i++) local.push([i === 3 ? turn * 0.68 * H : 0, 0.05 * H + i * 0.02 * H]);
  local[30] = [turn * 0.68 * H, 0.2 * H];
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6;
      local.push([sign * 0.15 * H + Math.cos(a) * 0.04 * H, Math.sin(a) * 0.02 * H]);
    }
  }
  for (let i = 0; i < 20; i++) local.push([(i - 10) * 0.01 * H, 0.4 * H]);
  assert.equal(local.length, 68);
  const r = (tiltDeg * Math.PI) / 180;
  return local.map(([x, y]) => ({ x: cx + x * Math.cos(r) - y * Math.sin(r), y: cy + x * Math.sin(r) + y * Math.cos(r) }));
}

// ---------------------------------------------------------------- geometry
{
  const pts = syntheticFace({ cx: 400, cy: 500, H: 600 });
  const m = measureFace(pts);
  near(m.tiltDeg, 0, 0.01, 'level eyes');
  near(m.headHeight, 600, 1, 'head height');
  near(m.eyeMid.y, 500, 0.01, 'eye line');
  near(m.turn, 0, 0.01, 'frontal');
  near(m.crown.y, 500 + (-0.07 * 600 - CROWN_ESTIMATE_FACTOR * (0.555 * 600 + 0.07 * 600)), 1.5, 'crown estimate');

  const tilted = measureFace(syntheticFace({ cx: 400, cy: 500, H: 600, tiltDeg: 8 }));
  near(tilted.tiltDeg, 8, 0.05, 'tilt angle');
  near(tilted.headHeight, 600, 1, 'head height is measured along the face axis, not the picture');

  const turned = measureFace(syntheticFace({ cx: 400, cy: 500, H: 600, turn: 0.2 }));
  near(turned.turn, 0.2, 0.01, 'turn');
  assert.equal(measureFace(pts.slice(1)), null);

  const f = frameMetrics(m, 800, 1000);
  near(f.headFrac, 0.6, 0.002);
  near(f.eyeFromBottom, 0.5, 0.0001);
  near(f.offCenter, 0, 0.0001);
}

// Crop planning: eyes land on the line, head at the ideal size, rotation levels the eyes.
{
  const target = targetFromPassportPreset(PASSPORT_PRESETS[0]);
  const m = measureFace(syntheticFace({ cx: 1500, cy: 1500, H: 900, tiltDeg: 6 }));
  const plan = planCrop(m, 3000, 4000, target.widthPx, target.heightPx, target.head);
  near(plan.headFrac, target.head.ideal, 1e-9, 'ideal head size');
  near(plan.eyeTarget.y, target.heightPx * (1 - target.head.eyeFromBottom), 1e-6);
  near(plan.eyeTarget.x, target.widthPx / 2, 1e-6);
  assert.equal(plan.filled, false);
  near(plan.rotation, (-6 * Math.PI) / 180, 1e-6);
  const back = outputToSource(plan, m.eyeMid, plan.eyeTarget);
  near(back.x, m.eyeMid.x, 1e-6);
  near(back.y, m.eyeMid.y, 1e-6);
  // After rotating and scaling, the output pixel size of the head is the planned fraction.
  near(m.headHeight * plan.scale, plan.headFrac * target.heightPx, 1e-6);
  // The eye-to-eye line becomes horizontal in the output.
  const dx = m.rightEye.x - m.leftEye.x, dy = m.rightEye.y - m.leftEye.y;
  const c = Math.cos(plan.rotation), s = Math.sin(plan.rotation);
  near(dx * s + dy * c, 0, 1e-6, 'eyes level after rotation');

  // A tight photo cannot fit the ideal head size: the plan moves inside the allowed band instead.
  const tight = measureFace(syntheticFace({ cx: 400, cy: 300, H: 380 }));
  const squeezed = planCrop(tight, 800, 1000, 630, 810, target.head);
  assert.ok(squeezed.headFrac >= target.head.min && squeezed.headFrac <= target.head.max);
  if (!squeezed.filled) assert.ok(planCovers(squeezed, tight.eyeMid, 800, 1000, 630, 810));
  // A face right at the top edge cannot be covered at any size.
  const edge = measureFace(syntheticFace({ cx: 400, cy: 120, H: 380 }));
  assert.equal(planCrop(edge, 800, 1000, 630, 810, target.head).filled, true);
  const zoomed = planCrop(m, 3000, 4000, 630, 810, target.head, { adjust: { zoom: 1.1, dx: 0.02, dy: -0.01 } });
  near(zoomed.headFrac, target.head.ideal * 1.1, 1e-9);
  near(zoomed.eyeTarget.x, 315 + 0.02 * 630, 1e-6);
}

// ---------------------------------------------------------------- targets
{
  assert.deepEqual(kbRangeBytes(10, 20, 1000), { minBytes: 10000, maxBytes: 20000 });
  assert.deepEqual(kbRangeBytes(10, 20, 1024), { minBytes: 10240, maxBytes: 20480 });
  // Unknown unit: satisfy both readings (min in 1,024-byte KB, max in 1,000-byte KB).
  assert.deepEqual(kbRangeBytes(10, 500), { minBytes: 10240, maxBytes: 500000 });
  // If that range is empty, fall back to decimal for both.
  assert.deepEqual(kbRangeBytes(20, 20), { minBytes: 20000, maxBytes: 20000 });
  assert.deepEqual(kbRangeBytes(undefined, 240), { minBytes: undefined, maxBytes: 240000 });

  assert.deepEqual(parseHeadCoverage('80% to 85% of frame (head and top shoulders)', 45), null);
  assert.deepEqual(parseHeadCoverage('70% to 80% of frame height (32 mm to 36 mm)', 45), { min: 0.7, max: 0.8 });
  const us = parseHeadCoverage('Head height 1 to 1-3/8 inches (50% to 69%)', 51);
  near(us.min, 0.5, 1e-9); near(us.max, 0.69, 1e-9);
  const uk = parseHeadCoverage('Crown to chin 29 mm to 34 mm on 45 mm print', 45);
  near(uk.min, 29 / 45, 1e-9); near(uk.max, 34 / 45, 1e-9);

  for (const p of PASSPORT_PRESETS) {
    const t = targetFromPassportPreset(p);
    assert.equal(t.widthPx, p.digitalPixels.width);
    assert.equal(t.heightPx, p.digitalPixels.height);
    assert.ok(t.head.min < t.head.ideal && t.head.ideal < t.head.max, `${p.id} band`);
    assert.ok(t.head.min > 0.3 && t.head.max < 0.95, `${p.id} sane band`);
    near(t.head.eyeFromBottom, p.eyeLineRatioFromBottom, 0);
    if (t.minBytes && t.maxBytes) assert.ok(t.minBytes <= t.maxBytes, `${p.id} byte range`);
  }
  const india = targetFromPassportPreset(PASSPORT_PRESETS[0]);
  assert.equal(india.background.kind, 'white');
  near(india.head.ideal, 0.74, 1e-9);
  const uk2 = targetFromPassportPreset(PASSPORT_PRESETS.find((p) => p.id === 'uk-passport-35x45'));
  assert.equal(uk2.background.kind, 'light');
  assert.equal(uk2.backgroundHex, '#f2f2ef');

  const custom = targetFromCustom({ widthPx: 300, heightPx: 400, minKb: 20, maxKb: 50, kbUnit: 1000, background: 'white' });
  assert.equal(custom.maxBytes, 50000);
  assert.equal(custom.genericFaceRules, true);
  const fromNotice = targetFromRequirement({ widthPx: 200, heightPx: 230, maxKb: 50 }, 'My notice');
  assert.equal(fromNotice.target.widthPx, 200);
  assert.equal(fromNotice.assumed.length, 0);
  const noSize = targetFromRequirement(undefined, 'Empty');
  assert.equal(noSize.target.widthPx, 413);
  assert.ok(noSize.assumed.length >= 1, 'assumptions are reported');
  const physical = targetFromRequirement({ physical: { width: 3.5, height: 4.5, unit: 'cm' }, dpi: 200 }, 'cm');
  assert.equal(physical.target.widthPx, Math.round((3.5 / 2.54) * 200));
}

// ---------------------------------------------------------------- checks
{
  const target = targetFromPassportPreset(PASSPORT_PRESETS[0]);
  const good = measureFace(syntheticFace({ cx: 315, cy: 810 * 0.4, H: 810 * 0.74 }));
  const bg = { mean: { r: 250, g: 250, b: 250 }, lumaStd: 3, sideDiff: 2, samples: 5000 };
  const exposure = { meanLuma: 140, clipHigh: 0, clipLow: 0, sideDiff: 8 };
  const ok = evaluateChecks({ frameW: 630, frameH: 810, faces: 1, measure: good, target, background: bg, sharpness: 120, exposure, file: { bytes: 90000, format: 'jpeg' } });
  const byId = Object.fromEntries(ok.map((c) => [c.id, c]));
  for (const id of ['face', 'headSize', 'eyeLine', 'tilt', 'turn', 'centred', 'background', 'sharpness', 'lighting', 'size', 'file']) {
    assert.equal(byId[id]?.status, 'pass', `${id} should pass: ${byId[id]?.detail}`);
  }
  assert.equal(summarizeChecks(ok).fail, 0);

  const check = (overrides) => Object.fromEntries(evaluateChecks({
    frameW: 630, frameH: 810, faces: 1, measure: good, target, background: bg, sharpness: 120, exposure, file: { bytes: 90000, format: 'jpeg' }, ...overrides,
  }).map((c) => [c.id, c]));

  assert.equal(check({ faces: 0, measure: null })['face'].status, 'fail');
  assert.equal(check({ faces: 2 })['face'].status, 'fail');
  assert.equal(check({ measure: null, faces: 0 })['headSize'], undefined);
  const small = measureFace(syntheticFace({ cx: 315, cy: 810 * 0.4, H: 810 * 0.45 }));
  assert.equal(check({ measure: small })['headSize'].status, 'fail');
  assert.match(check({ measure: small })['headSize'].detail, /too far away/);
  const low = measureFace(syntheticFace({ cx: 315, cy: 810 * 0.5, H: 810 * 0.74 }));
  assert.equal(check({ measure: low })['eyeLine'].status, 'fail');
  assert.equal(check({ measure: measureFace(syntheticFace({ cx: 315, cy: 324, H: 600, tiltDeg: 5 })) })['tilt'].status, 'warn');
  assert.equal(check({ measure: measureFace(syntheticFace({ cx: 315, cy: 324, H: 600, tiltDeg: 10 })) })['tilt'].status, 'fail');
  assert.equal(check({ measure: measureFace(syntheticFace({ cx: 315, cy: 324, H: 600, turn: 0.2 })) })['turn'].status, 'fail');
  assert.equal(check({ measure: measureFace(syntheticFace({ cx: 400, cy: 324, H: 600 })) })['centred'].status, 'fail');
  assert.equal(check({ background: { mean: { r: 200, g: 190, b: 170 }, lumaStd: 3, sideDiff: 2, samples: 900 } })['background'].status, 'fail');
  assert.equal(check({ background: { mean: { r: 250, g: 250, b: 250 }, lumaStd: 20, sideDiff: 2, samples: 900 } })['background'].status, 'fail');
  assert.equal(check({ background: { mean: { r: 250, g: 250, b: 250 }, lumaStd: 3, sideDiff: 30, samples: 900 } })['background'].status, 'warn');
  assert.equal(check({ background: null })['background'].status, 'info');
  assert.equal(check({ sharpness: 5 })['sharpness'].status, 'fail');
  assert.equal(check({ sharpness: 30 })['sharpness'].status, 'warn');
  assert.equal(check({ exposure: { ...exposure, meanLuma: 40 } })['lighting'].status, 'fail');
  assert.equal(check({ exposure: { ...exposure, clipHigh: 0.2 } })['lighting'].status, 'fail');
  assert.equal(check({ exposure: { ...exposure, sideDiff: 45 } })['lighting'].status, 'warn');
  // File: wrong type or too big is a fixable warning.
  assert.equal(check({ file: { bytes: 90000, format: 'png' } })['file'].status, 'warn');
  const oci = targetFromPassportPreset(PASSPORT_PRESETS.find((p) => p.id === 'india-oci-visa-2x2'));
  const ociChecks = (bytes) => Object.fromEntries(evaluateChecks({ frameW: 600, frameH: 600, faces: 1, measure: null, target: oci, file: { bytes, format: 'jpeg' } }).map((c) => [c.id, c]));
  assert.equal(ociChecks(600000)['file'].status, 'warn');
  assert.equal(ociChecks(5000)['file'].status, 'warn');
  assert.equal(ociChecks(100000)['file'].status, 'pass');
  // Size: not enough pixels in the face cannot be fixed.
  const tiny = measureFace(syntheticFace({ cx: 500, cy: 500, H: 150 }));
  const sizeFail = check({ measure: tiny, frameW: 1000, frameH: 1000 })['size'];
  assert.equal(sizeFail.status, 'fail');
  assert.equal(sizeFail.fixable, false);
  const big = measureFace(syntheticFace({ cx: 1500, cy: 1800, H: 1500 }));
  const sizeBig = check({ measure: big, frameW: 3000, frameH: 4000 })['size'];
  assert.equal(sizeBig.status, 'warn');
  assert.equal(sizeBig.fixable, true);
  assert.equal(countSignificantFaces([]), 0);
  assert.equal(countSignificantFaces([1000, 100]), 1);
  assert.equal(countSignificantFaces([1000, 900]), 2);
}

// ---------------------------------------------------------------- pixel statistics
{
  const W = 200, H = 200;
  const make = (fn) => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * W + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
    return d;
  };
  const face = { x: 60, y: 40, width: 80, height: 110 };
  const flatWhite = backgroundStats(make(() => [250, 250, 250]), W, H, face);
  near(flatWhite.lumaStd, 0, 0.001);
  near(flatWhite.mean.r, 250, 0.01);
  const noisy = backgroundStats(make((x, y) => { const v = 120 + ((x * 7 + y * 13) % 120); return [v, v, v]; }), W, H, face);
  assert.ok(noisy.lumaStd > 25);
  const shadowed = backgroundStats(make((x) => (x < 100 ? [250, 250, 250] : [200, 200, 200])), W, H, face);
  near(shadowed.sideDiff, 50, 1);
  // The person (inside the face-sized area) must not leak into the background sample.
  const person = backgroundStats(make((x, y) => (x > 50 && x < 160 && y > 30 ? [60, 40, 30] : [250, 250, 250])), W, H, face);
  near(person.mean.r, 250, 0.5);
  assert.equal(backgroundStats(make(() => [255, 255, 255]), W, H, { x: -100, y: 0, width: 400, height: 200 }), null);

  const exp = exposureStats(make(() => [255, 255, 255]), W, H, face);
  near(exp.clipHigh, 1, 0.001);
  const half = exposureStats(make((x) => (x < 100 ? [200, 200, 200] : [100, 100, 100])), W, H, face);
  near(half.sideDiff, 100, 3);

  const checker = make((x, y) => ((x >> 1) + (y >> 1)) % 2 ? [255, 255, 255] : [0, 0, 0]);
  const soft = make((x) => [x, x, x]);
  const sharpV = laplacianVariance(grayFromRgba(checker), W, H);
  const softV = laplacianVariance(grayFromRgba(soft), W, H);
  assert.ok(sharpV > 1000 && softV < 1, `sharp ${sharpV} vs soft ${softV}`);
}

// ---------------------------------------------------------------- kit presets
{
  assert.ok(KIT_PRESETS.length >= SIGNATURE_PRESETS.length - 1 + PASSPORT_PRESETS.length);
  const ids = new Set(KIT_PRESETS.map((p) => p.id));
  assert.equal(ids.size, KIT_PRESETS.length, 'unique ids');
  for (const p of PASSPORT_PRESETS) {
    const kit = findKitPreset(p.id);
    assert.ok(kit, p.id);
    assert.equal(kit.requirements.photo.widthPx, p.digitalPixels.width);
    assert.equal(kit.requirements.photo.maxKb, p.maxKb);
    assert.equal(kit.requirements.signature, undefined, 'passport presets have no signature rule');
    assert.equal(kit.passportId, p.id);
    assert.equal(kit.requirements.source, 'preset');
  }
  for (const s of SIGNATURE_PRESETS.filter((p) => p.id !== 'ibps-lti-thumb')) {
    const kit = findKitPreset(s.id);
    assert.ok(kit, s.id);
    const sig = kit.requirements.signature;
    assert.deepEqual([sig.widthPx, sig.heightPx, sig.minKb, sig.maxKb], [s.widthPx, s.heightPx, s.minKb, s.maxKb]);
    assert.equal(sig.kbUnit, 1000);
    assert.equal(kit.requirements.photo, undefined, 'signature-only presets leave photo rules empty');
    if (s.dimensionIsEditorDefaultOnly) assert.match(sig.notes[0], /default, not a rule/);
  }
  const ibps = findKitPreset('ibps-signature');
  assert.equal(ibps.requirements.thumb.widthPx, 240);
  assert.deepEqual(requiredSlots(ibps.requirements), ['signature', 'thumb']);
  assert.equal(findKitPreset('ibps-lti-thumb'), undefined, 'thumb is folded into the IBPS preset');

  assert.ok(searchKitPresets('ssc').some((p) => p.id === 'ssc-signature'));
  assert.ok(searchKitPresets('passport india').every((p) => /india/i.test(p.label + p.keywords.join(' '))));
  assert.equal(searchKitPresets('zzzzzz').length, 0);
  assert.equal(searchKitPresets('').length, KIT_PRESETS.length);
  assert.ok(groupKitPresets(KIT_PRESETS).length >= 4);

  const clean = sanitizeRequirements({ source: 'bogus', photo: { widthPx: -5, maxKb: 50.5, kbUnit: 7, formats: ['jpg', 'gif'], background: 'blue' }, documents: { maxKb: 100 } });
  assert.equal(clean.source, 'manual');
  assert.equal(clean.photo.widthPx, undefined);
  assert.equal(clean.photo.maxKb, 50.5);
  assert.equal(clean.photo.kbUnit, undefined);
  assert.deepEqual(clean.photo.formats, ['jpg']);
  assert.equal(clean.photo.background, undefined);
  assert.equal(clean.documents.maxKb, 100);

  assert.equal(describeRule({ widthPx: 140, heightPx: 60, minKb: 10, maxKb: 20, formats: ['jpg'] }), '140 × 60 px · 10 to 20 KB · JPG');
  assert.equal(describeRule({ maxKb: 100 }), 'up to 100 KB');
  assert.equal(describeRule(undefined), 'No rules');
  assert.equal(kitFilename('photo'), 'photo.jpg');
  assert.equal(kitFilename('thumb'), 'thumb.jpg');
  assert.equal(kitFilename('document', 3), 'document-3.pdf');
}

// ---------------------------------------------------------------- tool registration
{
  const checker = TOOLS.find((t) => t.slug === 'photo-checker');
  const kit = TOOLS.find((t) => t.slug === 'application-kit');
  assert.equal(checker.route, '/tools/photo-checker/');
  assert.equal(kit.route, KIT_BUILDER_PATH);
  assert.equal(checker.category, 'documents');
  assert.equal(kit.category, 'documents');
  const forms = TOOLS.filter((t) => t.category === 'documents');
  assert.ok(forms[0] === kit && forms[2] === checker, 'Kit Builder leads the forms group, Photo Checker third');
  for (const tool of [checker, kit]) {
    for (const slug of tool.relatedSlugs) assert.ok(TOOLS.some((t) => t.slug === slug), `${tool.slug} related ${slug}`);
  }
}


{
  const flags = { minKbExclusive: true, maxKbExclusive: true };
  assert.deepEqual(kbRangeBytes(10,20,1000,flags), { minBytes: 10001, maxBytes: 19999 });
  assert.deepEqual(kbRangeBytes(10,20,1024,flags), { minBytes: 10241, maxBytes: 20479 });
  assert.deepEqual(kbRangeBytes(10,20,undefined,flags), { minBytes: 10241, maxBytes: 19999 });
  assert.deepEqual(kbRangeBytes(10.001,10.003,1000,flags), { minBytes: 10002, maxBytes: 10002 });
  assert.equal(impossibleByteRange(kbRangeBytes(10,10.001,1000,flags)), true);
  const handoff = sanitizeNoticeRequirements({ signature: { minKb: 10, maxKb: 10.002, ...flags } }, 'notice-parser');
  assert.equal(handoff.signature.maxKb, 10.002);
  assert.deepEqual(kbRangeBytes(handoff.signature.minKb, handoff.signature.maxKb, 1000, handoff.signature), { minBytes: 10001, maxBytes: 10001 });
  const rule = { minKb: 10, maxKb: 20, kbUnit: 1000, ...flags };
  const clean = sanitizeRequirements({ source: 'notice-parser', photo: rule, signature: rule, documents: rule });
  assert.equal(clean.photo.minKbExclusive, true);
  assert.equal(clean.signature.maxKbExclusive, true);
  assert.equal(clean.documents.minKbExclusive, true);
  assert.equal(describeRule(clean.signature), 'More than 10 KB · Less than 20 KB');
  assert.equal(targetFromRequirement(clean.photo, 'strict').target.maxBytes, 19999);
}

{
  const raw = { livePhotoCapture: true, signature: { minKb: 10, maxKb: 10.002, minKbExclusive: true, maxKbExclusive: true, kbUnit: 1000, notes: ['Preferred dimensions: 140 × 60 px (not stated as mandatory).'], formats: ['jpg'] } };
  const handoff = sanitizeRequirements(sanitizeNoticeRequirements(raw, 'notice-parser'));
  assert.equal(handoff.livePhotoCapture, true);
  assert.equal(handoff.photo, undefined);
  assert.equal(handoff.signature.widthPx, undefined);
  assert.equal(handoff.signature.notes.length, 1);
  assert.deepEqual(kbRangeBytes(handoff.signature.minKb, handoff.signature.maxKb, handoff.signature.kbUnit, handoff.signature), { minBytes: 10001, maxBytes: 10001 });
}

console.log('test-kit: all assertions passed');
