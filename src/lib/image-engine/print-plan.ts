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
