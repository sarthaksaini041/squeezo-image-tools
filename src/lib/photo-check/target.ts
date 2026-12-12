import type { PassportPreset } from '../../data/passport-presets';
import type { ImageRequirement, KbUnit } from '../requirements/types';
import type { HeadSpec } from './geometry';

export type BackgroundRule =
  | { kind: 'white' }
  | { kind: 'light' }
  | { kind: 'colour'; hex: string };

export interface PhotoTarget {
  id: string;
  label: string;
  widthPx: number;
  heightPx: number;
  dpi: number;
  minBytes?: number;
  maxBytes?: number;
  /** Limits as written on the form, for display. */
  minKb?: number;
  maxKb?: number;
  minKbExclusive?: boolean;
  maxKbExclusive?: boolean;
  background: BackgroundRule;
  /** Hex used when the fix paints a new background. */
  backgroundHex: string;
  /** Plain-language wording of the background rule. */
  backgroundText: string;
  head: HeadSpec;
  /** True when head and eye rules are general ID-photo guidance, not a published spec. */
  genericFaceRules: boolean;
  /** Human-readable origin, e.g. the official source name. */
  sourceText?: string;
  notes: string[];
}

/** Share of picture height; the default band when no published rule exists. */
export const GENERIC_HEAD: HeadSpec = { min: 0.55, max: 0.78, ideal: 0.68, eyeFromBottom: 0.6 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Byte limits for a form that quotes sizes in KB. With a known unit the limits are exact.
 * With an unknown unit the range is chosen to satisfy both readings (minimum counted in
 * 1,024-byte KB, maximum counted in 1,000-byte KB) as long as that range is not empty.
 */
export function kbRangeBytes(
  minKb: number | undefined, maxKb: number | undefined, unit?: KbUnit,
  flags: Pick<ImageRequirement, 'minKbExclusive' | 'maxKbExclusive'> = {},
) {
  const lo = unit ?? 1024;
  const hi = unit ?? 1000;
  const byteValue = (kb: number, scale: number) => {
    const value = kb * scale;
    const rounded = Math.round(value);
    return Math.abs(rounded - value) <= value * Number.EPSILON * 2 ? rounded : value;
  };
  let minBytes = minKb !== undefined && minKb > 0
    ? (flags.minKbExclusive ? Math.floor(byteValue(minKb, lo)) + 1 : Math.ceil(byteValue(minKb, lo))) : undefined;
  let maxBytes = maxKb !== undefined && maxKb > 0
    ? (flags.maxKbExclusive ? Math.ceil(byteValue(maxKb, hi)) - 1 : Math.floor(byteValue(maxKb, hi))) : undefined;
  if (unit === undefined && !flags.minKbExclusive && !flags.maxKbExclusive && minKb !== undefined && maxKb !== undefined && minKb <= maxKb && minBytes !== undefined && maxBytes !== undefined && minBytes > maxBytes) {
    minBytes = Math.ceil((minKb ?? 0) * 1000);
    maxBytes = Math.floor((maxKb ?? 0) * 1000);

  }
  return { minBytes, maxBytes };
}

/**
 * Reads the head-size rule from a passport preset's coverage text. Returns null when the text
 * describes head and shoulders together (so it is not a head-only rule).
 */
export function impossibleByteRange(range: { minBytes?: number; maxBytes?: number }) {
  return range.maxBytes !== undefined && (range.maxBytes < 1 || (range.minBytes ?? 1) > range.maxBytes);
}

export function parseHeadCoverage(text: string, physicalHeightMm?: number): { min: number; max: number } | null {
  if (/shoulder/i.test(text)) return null;
  const percent = text.match(/(\d{2})\s*%\s*to\s*(\d{2})\s*%/i);
  if (percent) return { min: Number(percent[1]) / 100, max: Number(percent[2]) / 100 };
  const mm = text.match(/(\d{2})\s*mm\s*to\s*(\d{2})\s*mm/i);
  if (mm && physicalHeightMm) return { min: Number(mm[1]) / physicalHeightMm, max: Number(mm[2]) / physicalHeightMm };
  return null;
}

function backgroundFor(text: string, hex: string): { rule: BackgroundRule; hex: string } {
  if (hex.toLowerCase() !== '#ffffff') return { rule: { kind: 'light' }, hex };
  const lenient = /light|grey|gray|cream|off-white/i.test(text);
  return { rule: { kind: lenient ? 'light' : 'white' }, hex };
}

export function targetFromPassportPreset(p: PassportPreset): PhotoTarget {
  const crown = p.crownRatioFromTop;
  const chin = p.chinRatioFromTop;
  const rule = parseHeadCoverage(p.faceCoverageRange, p.physicalMm?.height);
  const presetHead = chin - crown;
  const min = rule ? rule.min : clamp(presetHead - 0.05, 0.3, 0.95);
  const max = rule ? rule.max : clamp(presetHead + 0.05, 0.3, 0.95);
  const ideal = clamp(presetHead, min + 0.01, max - 0.01);
  const bg = backgroundFor(p.backgroundRequirement, p.defaultBgHex);
  const { minBytes, maxBytes } = kbRangeBytes(p.minKb, p.maxKb);
  return {
    id: p.id,
    label: p.name,
    widthPx: p.digitalPixels.width,
    heightPx: p.digitalPixels.height,
    dpi: p.dpi,
    minBytes, maxBytes, minKb: p.minKb, maxKb: p.maxKb,
    background: bg.rule,
    backgroundHex: bg.hex,
    backgroundText: p.backgroundRequirement,
    head: { min, max, ideal, eyeFromBottom: p.eyeLineRatioFromBottom },
    genericFaceRules: false,
    sourceText: p.officialSourceName,
    notes: [`Head size: ${p.faceCoverageRange}.`, p.notes],
  };
}

export interface CustomTargetInput {
  widthPx: number;
  heightPx: number;
  minKb?: number;
  maxKb?: number;
  minKbExclusive?: boolean;
  maxKbExclusive?: boolean;
  kbUnit?: KbUnit;
  background: 'white' | 'light' | 'colour';
  colourHex?: string;
  dpi?: number;
  label?: string;
}

export const LIGHT_BACKGROUND_HEX = '#f2f2f2';

export function targetFromCustom(input: CustomTargetInput): PhotoTarget {
  const { minBytes, maxBytes } = kbRangeBytes(input.minKb, input.maxKb, input.kbUnit, input);
  const hex = input.background === 'white' ? '#ffffff' : input.background === 'light' ? LIGHT_BACKGROUND_HEX : (input.colourHex ?? '#ffffff');
  const rule: BackgroundRule = input.background === 'colour' ? { kind: 'colour', hex } : { kind: input.background };
  return {
    id: 'custom',
    label: input.label ?? 'Custom size',
    widthPx: Math.max(1, Math.round(input.widthPx)),
    heightPx: Math.max(1, Math.round(input.heightPx)),
    dpi: input.dpi ?? 200,
    minBytes, maxBytes, minKb: input.minKb, maxKb: input.maxKb,
    minKbExclusive: input.minKbExclusive, maxKbExclusive: input.maxKbExclusive,
    background: rule,
    backgroundHex: hex,
    backgroundText: input.background === 'white' ? 'Plain white background' : input.background === 'light' ? 'Plain light background' : `Plain ${hex} background`,
    head: GENERIC_HEAD,
    genericFaceRules: true,
    notes: [],
  };
}

export const DEFAULT_NOTICE_SIZE = { widthPx: 413, heightPx: 531 };

/** Builds a target from a Notice Reader / Kit Builder photo rule. Missing numbers are reported in `assumed`. */
export function targetFromRequirement(req: ImageRequirement | undefined, label: string, faceSource?: PassportPreset): { target: PhotoTarget; assumed: string[] } {
  const assumed: string[] = [];
  let widthPx = req?.widthPx;
  let heightPx = req?.heightPx;
  if (!widthPx || !heightPx) {
    if (req?.physical && req.dpi) {
      const perUnit = req.physical.unit === 'cm' ? 1 / 2.54 : req.physical.unit === 'mm' ? 1 / 25.4 : 1;
      widthPx = Math.round(req.physical.width * perUnit * req.dpi);
      heightPx = Math.round(req.physical.height * perUnit * req.dpi);
    } else {
      widthPx = DEFAULT_NOTICE_SIZE.widthPx;
      heightPx = DEFAULT_NOTICE_SIZE.heightPx;
      assumed.push(`The rules do not give a pixel size, so ${widthPx} × ${heightPx} px (35 × 45 mm at 300 DPI) is used.`);
    }
  }
  const bgChoice = req?.background === 'light' ? 'light' : 'white';
  const custom = targetFromCustom({
    widthPx, heightPx, minKb: req?.minKb, maxKb: req?.maxKb, kbUnit: req?.kbUnit,
    minKbExclusive: req?.minKbExclusive, maxKbExclusive: req?.maxKbExclusive,
    background: bgChoice, dpi: req?.dpi, label,
  });
  if (req?.minKb === undefined && req?.maxKb === undefined) assumed.push('No file size limit was given, so the photo is saved at high quality.');
  if (faceSource) {
    const preset = targetFromPassportPreset(faceSource);
    return { target: { ...custom, head: preset.head, genericFaceRules: false, notes: preset.notes, sourceText: preset.sourceText }, assumed };
  }
  if (req?.notes?.length) custom.notes = [...req.notes];
  return { target: custom, assumed };
}
