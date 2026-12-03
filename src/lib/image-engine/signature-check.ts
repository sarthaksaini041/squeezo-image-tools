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
