/** The named form presets use conservative decimal kB; custom retains binary KB. */
export function signatureByteRange(minKb: number, maxKb: number, namedPreset: boolean) {
  const factor = namedPreset ? 1000 : 1024;
  const min = minKb * factor;
  const max = maxKb * factor;
  return { minBytes: Math.ceil(min - Number.EPSILON * min), maxBytes: Math.floor(max + Number.EPSILON * max) };
}

export function signatureFileIssues(format: string, size: number, range: ReturnType<typeof signatureByteRange>): string[] {
  const issues: string[] = [];
  if (format !== 'jpeg') issues.push('The file is not a JPG/JPEG.');
  if (size < range.minBytes) issues.push('The file is smaller than the minimum.');
  if (size > range.maxBytes) issues.push('The file is larger than the maximum.');
  return issues;
}

/** Numeric signature canvas limits in IIT Madras's GATE 2027 specifications. */
export function gateSignaturePixelIssues(width: number, height: number): string[] {
  const issues: string[] = [];
  if (width < 250 || width > 580 || height < 80 || height > 180) {
    issues.push('GATE 2027 requires width 250–580 px and height 80–180 px.');
  }
  // Compare integers so inclusive 2.75 and 3.75 boundaries are exact.
  if (4 * width < 11 * height || 4 * width > 15 * height) {
    issues.push('GATE 2027 requires a width-to-height ratio from 2.75 to 3.75.');
  }
  return issues;
}
