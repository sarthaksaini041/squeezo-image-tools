import { MAX_DIMENSION, MAX_PIXELS } from './magic-bytes';

// Keep lengths in thousandths of the selected unit. 1 inch = exactly 25.4 mm.
// Even a 5-digit length at 65,535 PPI stays inside Number's safe integer range.
const PER_INCH = { in: 1000, cm: 2540, mm: 25400 };
export type PrintUnit = keyof typeof PER_INCH;

function lengthUnits(raw: string) {
  if (!/^(?:[0-9]{1,5}(?:\.[0-9]{1,3})?|\.[0-9]{1,3})$/.test(raw)) return 0;
  const [whole, fraction = ''] = raw.split('.');
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
}

export function printPlan(width: string, height: string, unit: PrintUnit, resolution: string, sourceW: number | null, sourceH: number | null) {
  const w = lengthUnits(width), h = lengthUnits(height);
  const ppi = /^[1-9][0-9]{0,4}$/.test(resolution) ? Number(resolution) : 0;
  if (!w || !h || !ppi || ppi > 65535) return null;
  const perInch = PER_INCH[unit];
  const x = Math.ceil(w * ppi / perInch), y = Math.ceil(h * ppi / perInch);
  const maxPpi = sourceW && sourceH && sourceW * sourceH <= MAX_PIXELS
    ? Math.floor(Math.min(sourceW * perInch / w, sourceH * perInch / h)) : null;
  return { x, y, ppi, maxPpi, tooLarge: x > MAX_DIMENSION || y > MAX_DIMENSION || x * y > MAX_PIXELS };
}

// Fit the full original into a centered print area. Keep lengths in thousandths
// until display: a rounded photo height must never change the PPI or hide a gap.
export function printFit(width: string, height: string, unit: PrintUnit, sourceW: number, sourceH: number) {
  const w = lengthUnits(width), h = lengthUnits(height);
  if (!w || !h || !Number.isInteger(sourceW) || !Number.isInteger(sourceH)
    || sourceW < 1 || sourceH < 1 || sourceW > MAX_DIMENSION || sourceH > MAX_DIMENSION
    || sourceW * sourceH > MAX_PIXELS) return null;
  const delta = sourceW * h - sourceH * w;
  const axis = delta > 0 ? 'top and bottom' : delta < 0 ? 'left and right' : null;
  const span = delta > 0 ? sourceW : sourceH;
  const edge = delta > 0 ? w : h;
  return {
    width: (delta < 0 ? h * sourceW / sourceH : w) / 1000,
    height: (delta > 0 ? w * sourceH / sourceW : h) / 1000,
    gap: Math.abs(delta) / (2 * span * 1000),
    axis,
    ppi: Math.floor(span * PER_INCH[unit] / edge),
  };
}
