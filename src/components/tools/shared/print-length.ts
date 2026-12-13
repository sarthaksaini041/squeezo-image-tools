// Keep familiar precision for normal prints, but never label a tiny image as zero.
export function printLength(value: number, digits: number) {
  if (value >= 10 ** -digits) return value.toFixed(digits);
  if (value < 0.00001) return 'less than 0.00001';
  return value.toPrecision(2);
}
