/**
 * Pure face geometry for the Photo Checker. Works on the 68 landmarks produced by the
 * face model (jaw 0-16, brows 17-26, nose 27-35, eyes 36-47, mouth 48-67), in image pixels.
 * Nothing here touches the DOM, so it can be unit-tested in Node.
 */

export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; width: number; height: number }

/**
 * Crown-to-chin is about 1.6 times the distance from the top of the eyebrows to the chin.
 * The model does not see the top of the head (hair, turbans and caps hide it), so the crown
 * is estimated from this ratio rather than measured.
 */
export const CROWN_ESTIMATE_FACTOR = 0.6;

export interface FaceMeasure {
  leftEye: Pt;
  rightEye: Pt;
  eyeMid: Pt;
  eyeDist: number;
  /** Degrees. Positive when the right-hand eye in the picture sits lower than the left one. */
  tiltDeg: number;
  /** Nose offset from the middle of the jaw as a share of jaw width. 0 is facing the camera. */
  turn: number;
  chin: Pt;
  /** Estimated top of the head. */
  crown: Pt;
  /** Estimated crown-to-chin length in pixels, measured along the face's own vertical axis. */
  headHeight: number;
  /** Distance from the eye line down to the chin. */
  eyeToChin: number;
  /** Horizontal centre of the face. */
  centerX: number;
  box: Box;
}

const mean = (pts: Pt[]): Pt => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
});

export function measureFace(pts: Pt[]): FaceMeasure | null {
  if (pts.length !== 68 || pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const leftEye = mean(pts.slice(36, 42));
  const rightEye = mean(pts.slice(42, 48));
  const eyeMid = mean([leftEye, rightEye]);
  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const eyeDist = Math.hypot(dx, dy);
  if (eyeDist < 1) return null;
  const angle = Math.atan2(dy, dx);
  const down: Pt = { x: -Math.sin(angle), y: Math.cos(angle) };
  const along = (p: Pt) => (p.x - eyeMid.x) * down.x + (p.y - eyeMid.y) * down.y;

  const chin = pts[8];
  const chinD = along(chin);
  const browD = Math.min(...pts.slice(17, 27).map(along));
  const crownD = browD - CROWN_ESTIMATE_FACTOR * (chinD - browD);
  const crown: Pt = { x: eyeMid.x + down.x * crownD, y: eyeMid.y + down.y * crownD };

  const jawMid = (pts[0].x + pts[16].x) / 2;
  const jawWidth = Math.max(1, Math.abs(pts[16].x - pts[0].x));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    leftEye, rightEye, eyeMid, eyeDist,
    tiltDeg: (angle * 180) / Math.PI,
    turn: (pts[30].x - jawMid) / jawWidth,
    chin, crown,
    headHeight: chinD - crownD,
    eyeToChin: chinD,
    centerX: (jawMid + eyeMid.x) / 2,
    box: { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY },
  };
}

/** Frame measurements as fractions of the image: what a reviewer sees. */
export interface FrameMetrics {
  /** Crown-to-chin as a share of the picture height. */
  headFrac: number;
  /** Eye line measured from the bottom edge, as a share of the picture height. */
  eyeFromBottom: number;
  crownFromTop: number;
  chinFromTop: number;
  /** Face centre minus picture centre, as a share of the picture width. Negative is left. */
  offCenter: number;
}

export function frameMetrics(m: FaceMeasure, width: number, height: number): FrameMetrics {
  return {
    headFrac: m.headHeight / height,
    eyeFromBottom: (height - m.eyeMid.y) / height,
    crownFromTop: m.crown.y / height,
    chinFromTop: m.chin.y / height,
    offCenter: (m.centerX - width / 2) / width,
  };
}

export interface HeadSpec {
  /** Allowed crown-to-chin share of picture height. */
  min: number;
  max: number;
  /** The size the fix aims for. */
  ideal: number;
  /** Where the eye line should sit, measured from the bottom edge. */
  eyeFromBottom: number;
}

export interface CropAdjust { zoom: number; dx: number; dy: number }

export interface CropPlan {
  /** Source pixels to output pixels. */
  scale: number;
  /** Radians to rotate the picture so the eyes are level (canvas rotate() direction). */
  rotation: number;
  /** Where the eye midpoint lands in the output picture. */
  eyeTarget: Pt;
  /** Resulting crown-to-chin share of the output height. */
  headFrac: number;
  /** True when part of the output has no source pixels and will be filled with the background. */
  filled: boolean;
}

/** Maps an output pixel back to the source image for a plan. */
export function outputToSource(plan: CropPlan, eyeMid: Pt, p: Pt): Pt {
  const vx = (p.x - plan.eyeTarget.x) / plan.scale;
  const vy = (p.y - plan.eyeTarget.y) / plan.scale;
  // Output was drawn with rotate(rotation), so undo it with the opposite rotation.
  const c = Math.cos(plan.rotation);
  const s = Math.sin(plan.rotation);
  return { x: eyeMid.x + vx * c + vy * s, y: eyeMid.y - vx * s + vy * c };
}

export function planCovers(plan: CropPlan, eyeMid: Pt, srcW: number, srcH: number, outW: number, outH: number, slack = 1.5) {
  const corners: Pt[] = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: 0, y: outH }, { x: outW, y: outH }];
  return corners.every((c) => {
    const p = outputToSource(plan, eyeMid, c);
    return p.x >= -slack && p.y >= -slack && p.x <= srcW + slack && p.y <= srcH + slack;
  });
}

function buildPlan(m: FaceMeasure, outW: number, outH: number, headFrac: number, spec: HeadSpec, levelEyes: boolean): CropPlan {
  return {
    scale: (headFrac * outH) / m.headHeight,
    rotation: levelEyes ? (-m.tiltDeg * Math.PI) / 180 : 0,
    eyeTarget: { x: outW / 2, y: outH * (1 - spec.eyeFromBottom) },
    headFrac,
    filled: false,
  };
}

/**
 * Chooses the crop: head at the ideal size with the eyes on the required line and the face
 * centred. If the photo does not extend far enough, the head size is moved inside the allowed
 * band (smaller first, then larger) before giving up and filling the gap with background.
 */
export function planCrop(
  m: FaceMeasure, srcW: number, srcH: number, outW: number, outH: number, spec: HeadSpec,
  options: { levelEyes?: boolean; adjust?: CropAdjust } = {},
): CropPlan {
  const level = options.levelEyes ?? true;
  const adjust = options.adjust;
  const finish = (plan: CropPlan): CropPlan => {
    if (!adjust) return plan;
    const adjusted: CropPlan = {
      ...plan,
      scale: plan.scale * adjust.zoom,
      headFrac: plan.headFrac * adjust.zoom,
      eyeTarget: { x: plan.eyeTarget.x + adjust.dx * outW, y: plan.eyeTarget.y + adjust.dy * outH },
    };
    adjusted.filled = !planCovers(adjusted, m.eyeMid, srcW, srcH, outW, outH);
    return adjusted;
  };
  const candidates = [spec.ideal];
  for (let step = 0.01; step <= 0.2; step += 0.01) {
    candidates.push(spec.ideal - step, spec.ideal + step);
  }
  for (const frac of candidates) {
    if (frac < spec.min - 1e-9 || frac > spec.max + 1e-9) continue;
    const plan = buildPlan(m, outW, outH, frac, spec, level);
    if (planCovers(plan, m.eyeMid, srcW, srcH, outW, outH)) return finish(plan);
  }
  const fallback = buildPlan(m, outW, outH, spec.ideal, spec, level);
  fallback.filled = true;
  return finish(fallback);
}

/** Tilt, turn and centring limits, in one place so the explanations stay in step with the maths. */
export const POSE_LIMITS = {
  tiltWarnDeg: 3,
  tiltFailDeg: 7,
  turnWarn: 0.08,
  turnFail: 0.16,
  centerWarn: 0.04,
  centerFail: 0.09,
};
