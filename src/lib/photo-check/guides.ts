import { outputToSource, planCrop, type Box, type FaceMeasure } from './geometry';
import type { PhotoTarget } from './target';

export interface GuideLayout {
  /** Final photo area in source pixels; absent when the picture itself is the final photo. */
  crop?: Box;
  eyeY: number;
  crownMinY: number;
  crownMaxY: number;
}

/**
 * Guide positions in the coordinates of the picture being shown.
 * 'plan': an uncropped photo, with the area the fix would crop and the head-top band inside it.
 * 'frame': a finished photo, where the picture edges are the final photo.
 */
export function guideLayout(measure: FaceMeasure, width: number, height: number, target: PhotoTarget, mode: 'plan' | 'frame'): GuideLayout {
  const { head } = target;
  if (mode === 'frame') {
    return {
      eyeY: height * (1 - head.eyeFromBottom),
      crownMinY: measure.chin.y - head.max * height,
      crownMaxY: measure.chin.y - head.min * height,
    };
  }
  const plan = planCrop(measure, width, height, target.widthPx, target.heightPx, head, { levelEyes: false });
  const topLeft = outputToSource(plan, measure.eyeMid, { x: 0, y: 0 });
  const bottomRight = outputToSource(plan, measure.eyeMid, { x: target.widthPx, y: target.heightPx });
  const chinOut = plan.eyeTarget.y + measure.eyeToChin * plan.scale;
  const toSourceY = (outY: number) => measure.eyeMid.y + (outY - plan.eyeTarget.y) / plan.scale;
  return {
    crop: { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y },
    eyeY: measure.eyeMid.y,
    crownMinY: toSourceY(chinOut - head.max * target.heightPx),
    crownMaxY: toSourceY(chinOut - head.min * target.heightPx),
  };
}
