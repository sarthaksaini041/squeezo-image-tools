/** Convert the entered KB ceiling to bytes. Online forms may use decimal KB. */
export function kbTargetBytes(kb: number, strictFormLimit: boolean): number {
  if (!strictFormLimit) return Math.floor(kb * 1024);
  const bytes = kb * 1000;
  // Avoid rounding a fractional ceiling up. Tolerate only floating-point noise.
  return Math.floor(bytes + Number.EPSILON * bytes);
}
