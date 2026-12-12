import { impossibleByteRange, kbRangeBytes, targetFromRequirement } from '../photo-check/target';
import type { ImageRequirement, RequirementSlot } from '../requirements/types';

/** Verify requirements before allocating a canvas or padding to a requested size. */
export function ruleProblem(slot: RequirementSlot | 'documents', rule?: ImageRequirement): string | undefined {
  if (!rule) return;
  const format = slot === 'documents' ? 'pdf' : 'jpg';
  if (rule.formats?.length && !rule.formats.includes(format)) {
    return `This kit produces ${format.toUpperCase()} files here. Your notice requires ${rule.formats.join(' or ').toUpperCase()}. Prepare this file separately or correct the notice rules.`;
  }
  if ([rule.minKb, rule.maxKb].some(value => value !== undefined && (!Number.isFinite(value) || value <= 0 || value > 102400))) {
    return 'Enter positive file limits up to 102,400 KB, or leave them blank.';
  }
  if (impossibleByteRange(kbRangeBytes(rule.minKb, rule.maxKb, rule.kbUnit, rule))) {
    return 'No whole-byte size fits these limits. Check the minimum, maximum and KB unit.';
  }
  if (slot === 'documents') return;
  if ((rule.widthPx === undefined) !== (rule.heightPx === undefined)) return 'Enter both dimensions or leave both blank.';
  const dimensions = slot === 'photo' ? targetFromRequirement(rule, '').target : rule;
  if ([rule.widthPx, rule.heightPx, dimensions.widthPx, dimensions.heightPx].some(value => value !== undefined && (!Number.isInteger(value) || value < 1 || value > 6000))) {
    return 'Use whole pixel dimensions from 1 to 6,000 on each side.';
  }
}

/** Use a single portable basename. The encoder controls the extension. */
export function filenameProblem(name: string, filenames: string[]): string | undefined {
  const stem = name.slice(0, name.lastIndexOf('.'));
  if (!/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N} _-]{0,79}$/u.test(stem) || stem.endsWith(' ')) {
    return 'Use 1–80 letters, numbers, spaces, hyphens or underscores. Avoid spaces at the ends.';
  }
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) return 'Choose another name. This one is reserved on Windows.';
  const key = (value: string) => value.normalize('NFC').toLowerCase();
  if (filenames.filter(other => key(other) === key(name)).length > 1) return 'Give each file a different name.';
}
