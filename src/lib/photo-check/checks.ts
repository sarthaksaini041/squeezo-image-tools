import { sizeRuleText } from '../requirements/types';
import { frameMetrics, POSE_LIMITS, type FaceMeasure } from './geometry';
import type { BackgroundStats, ExposureStats } from './stats';
import type { PhotoTarget } from './target';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';
export type CheckId =
  | 'face' | 'headSize' | 'eyeLine' | 'tilt' | 'turn' | 'centred'
  | 'background' | 'sharpness' | 'lighting' | 'size' | 'file';

export interface CheckResult {
  id: CheckId;
  label: string;
  status: CheckStatus;
  /** The measured value, short enough to show beside the label. */
  value: string;
  /** Plain-language explanation including what to do. */
  detail: string;
  /** True when "Fix it for me" can correct this automatically. */
  fixable: boolean;
}

/**
 * Every threshold in one place. They are practical limits chosen for application-form photos,
 * not published rules, except where a preset supplies head size and eye line.
 */
export const THRESHOLDS = {
  /** Eye line may differ from the preset by this much (share of height) before a warning / failure. */
  eyeLineWarn: 0.04,
  eyeLineFail: 0.08,
  /** Head size may fall outside the allowed band by this much (share of height) before a failure. */
  headSlack: 0.01,
  headFail: 0.06,
  /** Another face counts as a second person when its box is at least this share of the largest. */
  secondFaceArea: 0.25,
  /** Background brightness spread (0-255) after trimming extremes. */
  bgStdWarn: 7,
  bgStdFail: 14,
  bgSideDiffWarn: 18,
  /** Laplacian variance of the face resampled to 160 px. */
  sharpWarn: 45,
  sharpFail: 18,
  /** Average face brightness, 0-255. */
  darkFail: 60,
  darkWarn: 85,
  brightWarn: 195,
  brightFail: 225,
  clipWarn: 0.04,
  clipFail: 0.1,
  faceSideWarn: 35,
  faceSideFail: 55,
  /** Source pixels available per output pixel across the picture height. */
  detailWarn: 0.9,
  detailFail: 0.6,
};

export interface CheckInput {
  frameW: number;
  frameH: number;
  /** Faces large enough to count (see THRESHOLDS.secondFaceArea). */
  faces: number;
  measure: FaceMeasure | null;
  target: PhotoTarget;
  /** undefined: not measured yet; null: not enough clear background to judge. */
  background?: BackgroundStats | null;
  sharpness?: number | null;
  exposure?: ExposureStats | null;
  file?: { bytes: number; format: string };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const worst = (...s: CheckStatus[]): CheckStatus =>
  s.includes('fail') ? 'fail' : s.includes('warn') ? 'warn' : s.includes('info') ? 'info' : 'pass';

export function formatKb(bytes: number) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function limitText(target: PhotoTarget) {
  if (target.minKbExclusive || target.maxKbExclusive) return sizeRuleText(target);
  const { minKb, maxKb } = target;
  if (minKb && maxKb) return `${minKb} to ${maxKb} KB`;
  if (maxKb) return `up to ${maxKb} KB`;
  if (minKb) return `at least ${minKb} KB`;
  return '';
}

function backgroundCheck(input: CheckInput): CheckResult {
  const { background, target } = input;
  const base = { id: 'background' as const, label: 'Plain background', fixable: true };
  if (background === undefined) return { ...base, status: 'info', value: 'Not checked', detail: 'The background could not be measured.' };
  if (background === null) {
    return { ...base, status: 'info', value: 'Not visible', detail: 'The photo is cropped so tightly that the backdrop cannot be judged. Make sure it is plain.' };
  }
  const { mean, lumaStd, sideDiff } = background;
  const lum = 0.299 * mean.r + 0.587 * mean.g + 0.114 * mean.b;
  const chroma = Math.max(mean.r, mean.g, mean.b) - Math.min(mean.r, mean.g, mean.b);
  const rule = target.background;
  let colour: CheckStatus;
  let want: string;
  if (rule.kind === 'white') {
    const min = Math.min(mean.r, mean.g, mean.b);
    colour = min >= 232 && chroma <= 14 ? 'pass' : min >= 215 && chroma <= 24 ? 'warn' : 'fail';
    want = 'white';
  } else if (rule.kind === 'light') {
    colour = lum >= 185 && chroma <= 30 ? 'pass' : lum >= 165 ? 'warn' : 'fail';
    want = 'plain white or light';
  } else {
    const h = rule.hex.replace('#', '');
    const t = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const dist = Math.hypot(mean.r - t[0], mean.g - t[1], mean.b - t[2]);
    colour = dist <= 28 ? 'pass' : dist <= 55 ? 'warn' : 'fail';
    want = `plain ${rule.hex}`;
  }
  const even = lumaStd <= THRESHOLDS.bgStdWarn ? 'pass' : lumaStd <= THRESHOLDS.bgStdFail ? 'warn' : 'fail';
  const shadow: CheckStatus = sideDiff > THRESHOLDS.bgSideDiffWarn ? 'warn' : 'pass';
  const status = worst(colour, even, shadow);
  const problems: string[] = [];
  if (colour !== 'pass') problems.push(`its colour is not ${want}`);
  if (even !== 'pass') problems.push('there are patterns, objects or strong texture behind you');
  if (shadow !== 'pass') problems.push('one side is darker than the other (a shadow or uneven light)');
  return {
    ...base,
    status,
    value: status === 'pass' ? 'Plain' : colour !== 'pass' ? `Not ${rule.kind === 'white' ? 'white' : 'plain'}` : 'Uneven',
    detail: status === 'pass'
      ? `The backdrop looks ${want} and even.`
      : `The form needs a ${want} background, but ${problems.join(' and ')}. "Fix it for me" can paint the right colour behind you.`,
  };
}

function exposureCheck(exposure: ExposureStats | null | undefined): CheckResult | null {
  if (!exposure) return null;
  const t = THRESHOLDS;
  const mean = exposure.meanLuma;
  const dark: CheckStatus = mean < t.darkFail ? 'fail' : mean < t.darkWarn ? 'warn' : 'pass';
  const bright: CheckStatus = mean > t.brightFail ? 'fail' : mean > t.brightWarn ? 'warn' : 'pass';
  const clip: CheckStatus = Math.max(exposure.clipHigh, exposure.clipLow) > t.clipFail ? 'fail'
    : Math.max(exposure.clipHigh, exposure.clipLow) > t.clipWarn ? 'warn' : 'pass';
  const side: CheckStatus = exposure.sideDiff > t.faceSideFail ? 'fail' : exposure.sideDiff > t.faceSideWarn ? 'warn' : 'pass';
  const status = worst(dark, bright, clip, side);
  const problems: string[] = [];
  if (dark !== 'pass') problems.push('your face is too dark');
  if (bright !== 'pass') problems.push('your face is too bright');
  if (clip !== 'pass') problems.push(exposure.clipHigh >= exposure.clipLow ? 'parts of your face are pure white (glare)' : 'parts of your face are pure black');
  if (side !== 'pass') problems.push('one side of your face is in shadow');
  return {
    id: 'lighting', label: 'Light on your face', fixable: false, status,
    value: status === 'pass' ? 'Good' : dark !== 'pass' ? 'Too dark' : bright !== 'pass' ? 'Too bright' : side !== 'pass' ? 'Uneven' : 'Glare',
    detail: status === 'pass'
      ? 'Your face is evenly lit, with no glare or deep shadow.'
      : `Retake in soft daylight facing a window: ${problems.join(', ')}.`,
  };
}

export function evaluateChecks(input: CheckInput): CheckResult[] {
  const { frameW, frameH, faces, measure, target } = input;
  const t = THRESHOLDS;
  const out: CheckResult[] = [];

  out.push(faces === 1 ? {
    id: 'face', label: 'One face', status: 'pass', value: '1 face', fixable: false,
    detail: 'Exactly one face was found, as official reviewers expect.',
  } : faces === 0 ? {
    id: 'face', label: 'One face', status: 'fail', value: 'No face found', fixable: false,
    detail: 'No face was found. Use a photo where you face the camera with your whole face in view, in good light.',
  } : {
    id: 'face', label: 'One face', status: 'fail', value: `${faces} faces`, fixable: false,
    detail: `${faces} faces were found. The photo must show only you, so crop or retake it with one person.`,
  });

  if (measure) {
    const f = frameMetrics(measure, frameW, frameH);
    const band = target.head;

    const head = f.headFrac;
    const outside = head < band.min ? band.min - head : head > band.max ? head - band.max : 0;
    const headStatus: CheckStatus = outside <= t.headSlack ? 'pass' : outside <= t.headFail ? 'warn' : 'fail';
    out.push({
      id: 'headSize', label: 'Head size', status: headStatus, fixable: true,
      value: `${pct(head)} of height`,
      detail: headStatus === 'pass'
        ? `Your head (crown to chin) fills ${pct(head)} of the photo height, inside the allowed ${pct(band.min)} to ${pct(band.max)}.`
        : head < band.min
          ? `Your head fills only ${pct(head)} of the photo height. It should be ${pct(band.min)} to ${pct(band.max)}, so you are too far away. "Fix it for me" crops closer.`
          : `Your head fills ${pct(head)} of the photo height. It should be ${pct(band.min)} to ${pct(band.max)}, so the face is too big or the top is cut off. "Fix it for me" gives more room.`,
    });

    const eyeDev = Math.abs(f.eyeFromBottom - band.eyeFromBottom);
    const eyeStatus: CheckStatus = eyeDev <= t.eyeLineWarn ? 'pass' : eyeDev <= t.eyeLineFail ? 'warn' : 'fail';
    out.push({
      id: 'eyeLine', label: 'Eye line', status: eyeStatus, fixable: true,
      value: `${pct(f.eyeFromBottom)} from bottom`,
      detail: eyeStatus === 'pass'
        ? `Your eyes sit ${pct(f.eyeFromBottom)} up from the bottom edge, close to the ${pct(band.eyeFromBottom)} that is expected.`
        : `Your eyes sit ${pct(f.eyeFromBottom)} up from the bottom edge. Aim for about ${pct(band.eyeFromBottom)} (within ${Math.round(t.eyeLineWarn * 100)} points). "Fix it for me" moves the crop.`,
    });

    const tilt = Math.abs(measure.tiltDeg);
    const tiltStatus: CheckStatus = tilt <= POSE_LIMITS.tiltWarnDeg ? 'pass' : tilt <= POSE_LIMITS.tiltFailDeg ? 'warn' : 'fail';
    out.push({
      id: 'tilt', label: 'Head straight', status: tiltStatus, fixable: true,
      value: `${tilt.toFixed(1)}° tilt`,
      detail: tiltStatus === 'pass'
        ? 'Your eyes are level, so your head is straight.'
        : `Your head is tilted by ${tilt.toFixed(1)}°. Keep both eyes on the same level. "Fix it for me" rotates the picture to level them.`,
    });

    const turn = Math.abs(measure.turn);
    const turnStatus: CheckStatus = turn <= POSE_LIMITS.turnWarn ? 'pass' : turn <= POSE_LIMITS.turnFail ? 'warn' : 'fail';
    const side = measure.turn > 0 ? 'right' : 'left';
    out.push({
      id: 'turn', label: 'Facing the camera', status: turnStatus, fixable: false,
      value: turnStatus === 'pass' ? 'Facing front' : `Turned ${side}`,
      detail: turnStatus === 'pass'
        ? 'Your face points straight at the camera.'
        : `Your face is turned towards the ${side} of the picture. Look straight into the camera with your nose in line with the middle of your face. This needs a new photo.`,
    });

    const off = Math.abs(f.offCenter);
    const offStatus: CheckStatus = off <= POSE_LIMITS.centerWarn ? 'pass' : off <= POSE_LIMITS.centerFail ? 'warn' : 'fail';
    out.push({
      id: 'centred', label: 'Centred', status: offStatus, fixable: true,
      value: offStatus === 'pass' ? 'Centred' : `${pct(off)} off-centre`,
      detail: offStatus === 'pass'
        ? 'Your face is in the middle of the picture.'
        : `Your face is ${pct(off)} of the width away from the middle. "Fix it for me" re-centres it.`,
    });
  }

  out.push(backgroundCheck(input));

  if (input.sharpness !== undefined && input.sharpness !== null) {
    const s = input.sharpness;
    const st: CheckStatus = s >= t.sharpWarn ? 'pass' : s >= t.sharpFail ? 'warn' : 'fail';
    out.push({
      id: 'sharpness', label: 'Sharp', status: st, fixable: false,
      value: st === 'pass' ? 'Sharp' : st === 'warn' ? 'A little soft' : 'Blurry',
      detail: st === 'pass'
        ? 'Your face is in focus.'
        : 'Your face looks blurry. Hold the phone steady, tap your face to focus, and use daylight. Blur cannot be fixed afterwards, so retake the photo.',
    });
  }

  const light = exposureCheck(input.exposure);
  if (light) out.push(light);

  // Picture size and the detail available for the requested pixel size.
  const cropSrcH = measure ? measure.headHeight / target.head.ideal : frameH;
  const detail = cropSrcH / target.heightPx;
  const sameSize = frameW === target.widthPx && frameH === target.heightPx;
  const sizeStatus: CheckStatus = detail < t.detailFail ? 'fail' : detail < t.detailWarn ? 'warn' : sameSize ? 'pass' : 'warn';
  out.push({
    id: 'size', label: 'Picture size', status: sizeStatus, fixable: sizeStatus !== 'fail' && !sameSize,
    value: `${frameW} × ${frameH} px`,
    detail: sizeStatus === 'pass'
      ? `The picture is exactly ${target.widthPx} × ${target.heightPx} px, as required.`
      : sizeStatus === 'fail'
        ? `The face has too few pixels to make a sharp ${target.widthPx} × ${target.heightPx} px photo. Use a higher-resolution original or take the photo closer, with the camera set to full resolution.`
        : sizeStatus === 'warn' && detail < t.detailWarn
          ? `The photo can be made ${target.widthPx} × ${target.heightPx} px but it must be enlarged a little, so it may look slightly soft. A larger original gives a better result.`
          : `The form needs ${target.widthPx} × ${target.heightPx} px. "Fix it for me" crops and resizes to exactly that.`,
  });

  if (input.file) {
    const { bytes, format } = input.file;
    const isJpg = format === 'jpeg';
    const below = target.minBytes !== undefined && bytes < target.minBytes;
    const above = target.maxBytes !== undefined && bytes > target.maxBytes;
    const limits = limitText(target);
    const status: CheckStatus = isJpg && !below && !above ? 'pass' : 'warn';
    const problems: string[] = [];
    if (!isJpg) problems.push('it is not a JPG');
    if (below) problems.push('it is smaller than the minimum');
    if (above) problems.push('it is bigger than the maximum');
    out.push({
      id: 'file', label: 'File size & type', status, fixable: true,
      value: `${formatKb(bytes)} · ${isJpg ? 'JPG' : format.toUpperCase()}`,
      detail: status === 'pass'
        ? `The file is a JPG of ${formatKb(bytes)}${limits ? `, inside the limit of ${limits}` : ''}.`
        : `The file ${problems.join(' and ')}${limits ? ` (the form wants a JPG of ${limits})` : ''}. "Fix it for me" saves a JPG that fits.`,
    });
  }

  return out;
}

export interface CheckSummary { pass: number; warn: number; fail: number; info: number; total: number; fixable: number }

export function summarizeChecks(results: CheckResult[]): CheckSummary {
  const count = (s: CheckStatus) => results.filter((r) => r.status === s).length;
  return {
    pass: count('pass'), warn: count('warn'), fail: count('fail'), info: count('info'), total: results.length,
    fixable: results.filter((r) => (r.status === 'warn' || r.status === 'fail') && r.fixable).length,
  };
}

/** Face boxes larger than THRESHOLDS.secondFaceArea of the largest are counted as people. */
export function countSignificantFaces(areas: number[]): number {
  if (!areas.length) return 0;
  const max = Math.max(...areas);
  return areas.filter((a) => a >= max * THRESHOLDS.secondFaceArea).length;
}
