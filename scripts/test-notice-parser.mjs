import { parseNotice } from '../src/lib/notice/parse.ts';

let pass = 0;
const failures = [];

function pick(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function check(name, text, expected) {
  const req = parseNotice(text);
  const bad = [];
  for (const [path, want] of Object.entries(expected)) {
    const got = pick(req, path);
    if (want === '__absent__') { if (got !== undefined) bad.push(`${path}: expected absent, got ${JSON.stringify(got)}`); }
    else if (typeof want === 'function') { let ok = false; try { ok = want(got); } catch { ok = false; } if (!ok) bad.push(`${path}: predicate failed for ${JSON.stringify(got)}`); }
    else if (!eq(got, want)) bad.push(`${path}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  if (bad.length) failures.push(`FAIL ${name}\n   ${bad.join('\n   ')}\n   full: ${JSON.stringify(req)}`);
  else pass++;
}


check('JKSSB explicitly strict photo and signature', 'Size of the photograph image must be greater than 20 kB and less than 50 kB. Size of the signature image must be greater than 10 kB and less than 20 kB.', { 'photo.minKb': 20, 'photo.maxKb': 50, 'photo.minKbExclusive': true, 'photo.maxKbExclusive': true, 'signature.minKbExclusive': true, 'signature.maxKbExclusive': true });
check('symbol bounds preserve precision', 'Signature size > 10.001 KB and < 20 KB.', { 'signature.minKb': 10.001, 'signature.minKbExclusive': true, 'signature.maxKbExclusive': true });
check('inclusive symbol variants', 'Signature size ≥ 10 KB and <= 20 KB.', { 'signature.minKb': 10, 'signature.maxKb': 20, 'signature.minKbExclusive': '__absent__', 'signature.maxKbExclusive': '__absent__' });
check('inclusive range remains inclusive', 'Scanned signature (10 to 20 KB) in JPG.', { 'signature.minKbExclusive': '__absent__', 'signature.maxKbExclusive': '__absent__' });
check('negation remains inclusive', 'The signature should be no more than 20 KB.', { 'signature.minKb': '__absent__', 'signature.maxKb': 20, 'signature.maxKbExclusive': '__absent__' });
check('single negation across two bounds', 'Signature size is not less than 10 KB or more than 20 KB.', { 'signature.minKb': 10, 'signature.maxKb': 20, 'signature.minKbExclusive': '__absent__', 'signature.maxKbExclusive': '__absent__' });
check('inclusive equal phrase', 'Signature size must be greater than or equal to 10 KB and less than or equal to 20 KB.', { 'signature.minKb': 10, 'signature.maxKb': 20, 'signature.minKbExclusive': '__absent__', 'signature.maxKbExclusive': '__absent__' });

check('prohibited live camera is not required', 'Candidates must not capture a live photograph in this application. Signature: 10 to 20 KB, JPG.', { livePhotoCapture: '__absent__', 'signature.minKb': 10 });
check('optional live capture beside a required file', 'Candidates must upload a signature, but a live photograph via camera is optional.', { livePhotoCapture: '__absent__' });
check('adversative clause preserves actual live requirement', 'A saved photograph is not required, but candidates must capture a live photograph with their webcam in the portal.', { livePhotoCapture: true, photo: '__absent__' });
check('portal requires a live photo; a separate do-not-upload sentence does not negate capture', 'The application portal requires a live photo captured using your webcam. Do not upload a photo.', { livePhotoCapture: true, photo: '__absent__' });
check('requiring applicants to capture a live selfie', 'Applications are completed in the portal requiring applicants to capture a live selfie using their camera.', { livePhotoCapture: true, photo: '__absent__' });
check('a wrapped explicit requires clause still applies', 'The application portal requires\n a live photograph using your webcam.\nDo not upload a photo.', { livePhotoCapture: true, photo: '__absent__' });
check('a lower-case do-not-upload sentence remains separate', 'The application portal requires a live photo captured using your webcam. do not upload a photo.', { livePhotoCapture: true, photo: '__absent__' });
check('does not require any live photo', 'The application portal does not require a live photo captured using your webcam.', { livePhotoCapture: '__absent__' });
check('contracted negative requirement', "The portal doesn't require applicants to capture a live photograph with a webcam.", { livePhotoCapture: '__absent__' });
check('no longer requires capture', 'The portal no longer requires a live photo captured using the camera.', { livePhotoCapture: '__absent__' });
check('extra OCR spacing still recognizes no longer as negative', 'The portal no   longer requires a live photo captured using the camera.', { livePhotoCapture: '__absent__' });
check('extra OCR spacing after all preserves explicit capture', 'The portal requires all   applicants to capture a live photo using the webcam.', { livePhotoCapture: true, photo: '__absent__' });
check('requires no live photo', 'The portal requires no live photo via webcam; signature: 10 to 20 KB, JPG.', { livePhotoCapture: '__absent__', 'signature.minKb': 10 });
check('required signature and optional webcam within the same sentence', 'The portal requires a signature and applicants may capture a live photo using their webcam.', { livePhotoCapture: '__absent__' });
check('required signature and live capture described in a separate sentence', 'The portal requires a JPG signature between 10 and 20 KB. You may take a live photo using your webcam.', { livePhotoCapture: '__absent__', 'signature.minKb': 10 });
check('a portal may require a live photo only in some cases', 'The portal may require a live photo captured using your webcam.', { livePhotoCapture: '__absent__' });
check('a portal might require capture but does not mandate it here', 'The portal might require applicants to capture a live photograph via webcam.', { livePhotoCapture: '__absent__' });
check('explicit optional wording takes precedence over the active verb', 'The portal requires a live photo via webcam only if you choose the optional photo step.', { livePhotoCapture: '__absent__' });
check('an unrelated negative requirement does not negate a live photo requirement', 'The portal requires no signature, but requires a live photo captured using the camera.', { livePhotoCapture: true, photo: '__absent__' });
check('mixed strict ranges, preferred dimensions and live capture', 'The candidate must capture a live photograph using the camera in the official application form. Scanned signature: JPG, greater than 10 KB and less than 10.002 KB, dimensions 140 x 60 pixels (preferred). 1 KB = 1000 bytes.', { livePhotoCapture: true, photo: '__absent__', 'signature.widthPx': '__absent__', 'signature.heightPx': '__absent__', 'signature.minKbExclusive': true, 'signature.maxKbExclusive': true, 'signature.kbUnit': 1000, 'signature.maxKb': 10.002, 'signature.notes': n => n.some(x => x.startsWith('Preferred dimensions: 140 × 60 px')) });

check('range with "between ... and"', 'Photograph: file size should be between 20 KB and 50 KB.', { 'photo.minKb': 20, 'photo.maxKb': 50, source: 'notice-parser' });

check('short range 10-20 kb', 'Signature size 10-20 kb', { 'signature.minKb': 10, 'signature.maxKb': 20, photo: '__absent__' });

check('not more than', 'The scanned signature should be not more than 100 KB in JPG format.', { 'signature.maxKb': 100, 'signature.minKb': '__absent__', 'signature.formats': ['jpg'] });

check('max 50KB glued', 'Photo - max 50KB', { 'photo.maxKb': 50, 'photo.minKb': '__absent__' });

check('physical cm', 'Photograph size: 3.5 cm x 4.5 cm (width x height).', { 'photo.physical': { width: 3.5, height: 4.5, unit: 'cm' } });

check('physical mm with unicode times', 'Passport size photograph 35 mm × 45 mm', { 'photo.physical': { width: 35, height: 45, unit: 'mm' } });

check('pixels, unit only on the second number', 'Photo dimensions: 200 x 230 pixels', { 'photo.widthPx': 200, 'photo.heightPx': 230 });
check('preferred dimensions remain a recommendation', 'Photo dimensions: 200 x 230 pixels (preferred); Photo JPG from 20 to 50 KB.', { 'photo.widthPx': '__absent__', 'photo.heightPx': '__absent__', 'photo.maxKb': 50, 'photo.notes': (n) => n.some((v) => v.startsWith('Preferred dimensions: 200 × 230 px')) });
check('preferred wording before dimensions', 'Signature recommended dimensions: 140 x 60 pixels. Signature JPG between 10 and 20 KB.', { 'signature.widthPx': '__absent__', 'signature.maxKb': 20, 'signature.notes': (n) => n.some((v) => v.startsWith('Preferred dimensions: 140 × 60 px')) });
check('live capture in addition to separately uploaded file', 'Photograph: 20 to 50 KB JPG. Candidates must capture a live photograph using a webcam in the application form. Signature: 140 x 60 px, JPG 10 to 20 KB.', { livePhotoCapture: true, 'photo.maxKb': 50, 'signature.widthPx': 140 });
check('live-only does not create photo-file slot', 'Candidates must capture a live photograph using the camera in the application form. Signature must be 140 x 60 px and JPG.', { livePhotoCapture: true, photo: '__absent__', 'signature.widthPx': 140 });
check('negated live capture is not required', 'A live photograph is not required; the scanned photograph must be 200 x 230 px, JPG.', { livePhotoCapture: '__absent__', 'photo.widthPx': 200 });
check('camera capture described in a heading is not by itself a requirement', 'Live Photograph Capture:\nUse your webcam to capture a live photograph.', { livePhotoCapture: '__absent__' });

check('application module wording for live capture', 'A saved photograph is not needed. The application module is designed to capture a live photograph while the candidate applies. The scanned signature must be JPG, 10 to 20 KB.', { livePhotoCapture: true, photo: '__absent__', 'signature.minKb': 10, 'signature.maxKb': 20 });
check('optional webcam is not a live capture requirement', 'Candidates may optionally capture a live photograph via webcam, or upload a saved image. Photograph: JPG, 20 to 50 KB.', { livePhotoCapture: '__absent__', 'photo.maxKb': 50 });

check('width/height labels', 'Signature: (width) 140 x (height) 60 pixels, 10 to 20 KB', {
  'signature.widthPx': 140, 'signature.heightPx': 60, 'signature.minKb': 10, 'signature.maxKb': 20,
});

check('height-first label swaps', 'Photograph dimensions (height) 230 x (width) 200 pixels', { 'photo.widthPx': 200, 'photo.heightPx': 230 });

check('formats jpg/jpeg + white background + dpi', 'Photograph must be in JPG/JPEG format with white background, scanned at 200 DPI.', {
  'photo.formats': ['jpg'], 'photo.background': 'white', 'photo.dpi': 200,
});

check('black ink note', 'Signature should be done with black ink on white paper.', {
  'signature.notes': (n) => Array.isArray(n) && n.some((x) => /black ink/i.test(x)),
  'signature.background': 'white',
});

check('slots stay separate in a combined sentence', 'Photograph 20-50 KB and signature 10-20 KB', {
  'photo.minKb': 20, 'photo.maxKb': 50, 'signature.minKb': 10, 'signature.maxKb': 20,
});

check('rule before keyword ("for")', 'Max 50 KB for photograph and max 20 KB for signature.', {
  'photo.maxKb': 50, 'signature.maxKb': 20,
});

check('one sentence shared by two slots', 'Photograph and signature must be in JPEG format and not exceed 100 KB.', {
  'photo.maxKb': 100, 'signature.maxKb': 100, 'photo.formats': ['jpg'], 'signature.formats': ['jpg'],
});

check('headings with bullet lines', `PHOTOGRAPH
- Size: 20 KB - 50 KB
- Dimensions: 200 x 230 pixels
SIGNATURE
- Size: 10 KB - 20 KB
- Dimensions: 140 x 60 pixels`, {
  'photo.minKb': 20, 'photo.maxKb': 50, 'photo.widthPx': 200, 'photo.heightPx': 230,
  'signature.minKb': 10, 'signature.maxKb': 20, 'signature.widthPx': 140, 'signature.heightPx': 60,
});

check('left thumb impression section', 'Left Thumb Impression: scanned image of 240 x 240 pixels in JPG, 20-50 KB. Use blue ink.', {
  'thumb.widthPx': 240, 'thumb.heightPx': 240, 'thumb.minKb': 20, 'thumb.maxKb': 50,
  'thumb.notes': (n) => n.some((x) => /blue ink/.test(x)), photo: '__absent__', signature: '__absent__',
});

check('documents in PDF with MB', 'Certificates and documents must be uploaded in PDF format, size not more than 1 MB.', {
  'documents.maxKb': 1024, 'documents.formats': ['pdf'], photo: '__absent__',
});

check('kb unit declared as 1000', 'Photograph: up to 50 KB (1 KB = 1000 bytes).', { 'photo.maxKb': 50, 'photo.kbUnit': 1000 });

check('kb unit not declared is left unset', 'Photograph: up to 50 KB.', { 'photo.maxKb': 50, 'photo.kbUnit': '__absent__' });

check('minimum and maximum words', 'Signature: minimum 10 KB, maximum 30 KB.', { 'signature.minKb': 10, 'signature.maxKb': 30 });

check('bare size is treated as a maximum with a note', 'Size of photograph: 50 KB', {
  'photo.maxKb': 50, 'photo.notes': (n) => n.some((x) => /treated as the maximum/.test(x)),
});

check('"or less" and "at least"', 'Photograph 100 KB or less. Signature at least 5 KB.', { 'photo.maxKb': 100, 'signature.minKb': 5 });

check('table row with pipes', 'Photograph | 20 KB - 50 KB | 200 x 230 pixels | JPG', {
  'photo.minKb': 20, 'photo.maxKb': 50, 'photo.widthPx': 200, 'photo.heightPx': 230, 'photo.formats': ['jpg'],
});

check('no slot keyword means no rules', 'Candidates must apply before the last date. Fees: Rs. 500. File size 5 MB.', {
  photo: '__absent__', signature: '__absent__', thumb: '__absent__', documents: '__absent__',
});

check('empty input', '', { photo: '__absent__', source: 'notice-parser' });

check('light background, colour and notes', 'Recent colour photograph with a plain light-coloured background, taken within the last 3 months, without cap or goggles.', {
  'photo.background': 'light', 'photo.colorMode': 'color',
  'photo.notes': (n) => n.some((x) => /last 3 months/.test(x)) && n.some((x) => /without cap/i.test(x)),
});

check('"Both" applies to the two images just described', `Photograph: 4.5 cm x 3.5 cm.
Signature: 3 cm x 1.5 cm.
Both should be in JPG format.`, {
  'photo.formats': ['jpg'], 'signature.formats': ['jpg'], 'signature.physical': { width: 3, height: 1.5, unit: 'cm' },
});

check('does not read DPI or pixels as KB', 'Photograph: 200 x 230 pixels at 200-300 dpi, 20-50 KB.', {
  'photo.minKb': 20, 'photo.maxKb': 50, 'photo.dpi': 200, 'photo.widthPx': 200,
});

check('"in KB" column header with bare numbers', 'Signature file size in KB: 10 - 20', { 'signature.minKb': 10, 'signature.maxKb': 20 });

check('lines wrapped by a PDF', `The photograph should be between 20 KB and
50 KB in JPEG format. The signature
should be between 10 KB and 20 KB.`, { 'photo.minKb': 20, 'photo.maxKb': 50, 'signature.minKb': 10, 'signature.maxKb': 20 });

check('conflicting values are noted, first kept', 'Photograph: not more than 50 KB. Photograph: not more than 100 KB.', {
  'photo.maxKb': 50, 'photo.notes': (n) => n.some((x) => /100 KB/.test(x)),
});

check('black-and-white rejection is a note, not a rule', 'Black and white photographs are not accepted.', {
  'photo.colorMode': '__absent__', 'photo.notes': (n) => n.some((x) => /not accepted/.test(x)),
});

check('declaration section does not leak into thumb', `Left thumb impression: 20-50 KB.
Handwritten declaration: 50-100 KB, 800 x 400 pixels.`, { 'thumb.minKb': 20, 'thumb.maxKb': 50, 'thumb.widthPx': '__absent__' });

check('unit only on the second number (cm)', 'Photograph: 3.5 x 4.5 cm', { 'photo.physical': { width: 3.5, height: 4.5, unit: 'cm' } });

check('inches', 'Photograph size 2 x 2 inch, JPEG', { 'photo.physical': { width: 2, height: 2, unit: 'in' }, 'photo.formats': ['jpg'] });

check('MB and no spaces', 'Documents: PDF up to 2MB', { 'documents.maxKb': 2048, 'documents.formats': ['pdf'] });

check('pixels given as separate width and height', 'Signature: width 140 pixels and height 60 pixels, 10-20 KB', { 'signature.widthPx': 140, 'signature.heightPx': 60, 'signature.minKb': 10 });

// Synthesized from the SSC CPO 2026 notice's disagreeing signature instructions; no real images.
const cpoCamera = 'You must capture a live photograph using the camera in the official application form.';
const cpo6 = 'Scanned signature: JPEG, 10 to 20 KB. Signature image dimensions should be about 6.0 cm (width) x 2.0 cm (height).';
const cpo4 = 'Scanned signature: JPEG, 10 to 20 KB. Signature image dimensions should be about 4.0 cm (width) x 2.0 cm (height).';
const cpo4Footer = cpo4.replace(' x 2.0', ' Page 33 of 69\n\n x 2.0');
const cpoCommon = { livePhotoCapture: true, photo: '__absent__', 'signature.formats': ['jpg'], 'signature.minKb': 10,
  'signature.maxKb': 20, 'signature.minKbExclusive': '__absent__', 'signature.maxKbExclusive': '__absent__',
  'signature.physical': '__absent__', 'signature.widthPx': '__absent__', 'signature.heightPx': '__absent__' };
const sizesConflict = ['Preferred dimensions: conflicting suggestions (4 × 2 cm and 6 × 2 cm). Verify which applies in the official form.'];
check('CPO mixed approximate measurements are advisory', [cpoCamera, cpo6, cpo4, cpo6].join('\n'), { ...cpoCommon, 'signature.notes': sizesConflict });
check('CPO reversing sections does not pick a different size', [cpo4, cpoCamera, cpo6].join('\n'), { ...cpoCommon, 'signature.notes': sizesConflict });
check('CPO PDF footer between width and height is not a width', [cpoCamera, cpo6, cpo4Footer, cpo6].join('\n'), { ...cpoCommon, 'signature.notes': sizesConflict });
check('one repeated approximate preference does not create a conflict', [cpoCamera, cpo6, cpo6].join('\n'), { ...cpoCommon, 'signature.notes': ['Preferred dimensions: 6 × 2 cm (not stated as mandatory).'] });
check('true digits and exact sizing remain enforced', 'See page 33 of 69. Scanned signature must be exactly 690 x 200 px, JPEG, 10 to 20 KB.', { 'signature.widthPx': 690, 'signature.heightPx': 200, 'signature.formats': ['jpg'], 'signature.notes': '__absent__' });
check('approximate pixel siblings must not force first dimensions', [cpoCamera, 'Signature: JPEG, 10 to 20 KB, about 600 x 200 px.', 'Signature: JPEG, 10 to 20 KB, roughly 400 x 200 px.'].join('\n'), { ...cpoCommon, 'signature.notes': ['Preferred dimensions: conflicting suggestions (400 × 200 px and 600 × 200 px). Verify which applies in the official form.'] });

if (failures.length) {
  console.error(failures.join('\n\n'));
  console.error(`\n${pass} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`notice parser: ${pass} cases passed`);
