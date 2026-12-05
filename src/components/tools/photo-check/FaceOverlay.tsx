import React from 'react';
import type { Box, FaceMeasure } from '@/lib/photo-check/geometry';

export interface OverlaySpec {
  /** Where the eye line should be, in picture pixels. */
  eyeY: number;
  /** Allowed range for the top of the head, in picture pixels. */
  crownMinY: number;
  crownMaxY: number;
}

interface FaceOverlayProps {
  width: number;
  height: number;
  measure: FaceMeasure;
  /** The area that will become the final photo (before the fix). */
  crop?: Box;
  /** Where things should be (after the fix, or when the picture already has the right shape). */
  spec?: OverlaySpec;
}

const GREEN = '#16a34a';
const BLUE = '#2563eb';
const CYAN = '#0891b2';
const ORANGE = '#ea580c';

/** Guides drawn over a photo so people see at a glance what was measured and what is wanted. */
export function FaceOverlay({ width, height, measure, crop, spec }: FaceOverlayProps) {
  const area = crop ?? { x: 0, y: 0, width, height };
  const tick = Math.max(width, height) * 0.025;
  const markX = measure.eyeMid.x;
  const stroke = { vectorEffect: 'non-scaling-stroke' as const };
  return (
    <svg className="pc-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {crop && (
        <>
          <path
            d={`M0 0H${width}V${height}H0Z M${crop.x} ${crop.y}V${crop.y + crop.height}H${crop.x + crop.width}V${crop.y}Z`}
            fill="rgba(15,23,42,0.45)"
            fillRule="evenodd"
          />
          <rect x={crop.x} y={crop.y} width={crop.width} height={crop.height} fill="none" stroke={GREEN} strokeWidth={2.5} strokeDasharray="8 5" {...stroke} />
        </>
      )}
      {spec && (
        <>
          <rect x={area.x} y={spec.crownMinY} width={area.width} height={Math.max(0, spec.crownMaxY - spec.crownMinY)} fill={GREEN} fillOpacity={0.22} />
          <line x1={area.x} x2={area.x + area.width} y1={spec.eyeY} y2={spec.eyeY} stroke={GREEN} strokeWidth={2} strokeDasharray="8 5" {...stroke} />
        </>
      )}
      <rect x={measure.box.x} y={measure.box.y} width={measure.box.width} height={measure.box.height} fill="none" stroke={BLUE} strokeWidth={2.5} {...stroke} />
      <line x1={area.x} x2={area.x + area.width} y1={measure.eyeMid.y} y2={measure.eyeMid.y} stroke={CYAN} strokeWidth={2.5} {...stroke} />
      <line x1={markX - tick} x2={markX + tick} y1={measure.crown.y} y2={measure.crown.y} stroke={ORANGE} strokeWidth={3} {...stroke} />
      <line x1={markX - tick} x2={markX + tick} y1={measure.chin.y} y2={measure.chin.y} stroke={ORANGE} strokeWidth={3} {...stroke} />
    </svg>
  );
}

export function OverlayLegend({ hasCrop, hasSpec }: { hasCrop?: boolean; hasSpec?: boolean }) {
  return (
    <ul className="pc-legend" aria-label="What the guides mean">
      <li><i style={{ background: BLUE }} /> Your face</li>
      <li><i style={{ background: CYAN }} /> Eye line</li>
      <li><i style={{ background: ORANGE }} /> Top of head and chin</li>
      {hasCrop && <li><i style={{ background: GREEN, opacity: 0.6 }} /> Final photo area</li>}
      {hasSpec && <li><i style={{ background: GREEN, opacity: 0.45 }} /> Where the head top and eyes should be</li>}
    </ul>
  );
}
