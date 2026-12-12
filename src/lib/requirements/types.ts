/**
 * Shared contract between the AI Notice Reader, the Photo Checker and the
 * Application Kit Builder. Every field is optional: a notice may give only
 * some of the rules, and tools must treat a missing field as "no rule".
 */

export type KbUnit = 1000 | 1024;
export type ImageFormat = 'jpg' | 'png' | 'pdf';

export interface PhysicalSize {
  width: number;
  height: number;
  unit: 'cm' | 'mm' | 'in';
}

export interface ImageRequirement {
  widthPx?: number;
  heightPx?: number;
  /** Size in print units, e.g. 3.5 × 4.5 cm. Convert with `dpi` when both are given. */
  physical?: PhysicalSize;
  minKb?: number;
  maxKb?: number;
  /** True only when the notice explicitly excludes the lower or upper endpoint. */
  minKbExclusive?: boolean;
  maxKbExclusive?: boolean;
  /** How the notice defines 1 KB. Default to 1024 when unknown and say so in the UI. */
  kbUnit?: KbUnit;
  formats?: ImageFormat[];
  dpi?: number;
  background?: 'white' | 'light' | 'any';
  colorMode?: 'color' | 'grayscale' | 'any';
  /** Free-text rules that cannot be applied automatically, e.g. "black ink only". */
  notes?: string[];
}

export interface DocumentRequirement {
  minKb?: number;
  maxKb?: number;
  /** True only when the notice explicitly excludes the lower or upper endpoint. */
  minKbExclusive?: boolean;
  maxKbExclusive?: boolean;
  kbUnit?: KbUnit;
  formats?: ImageFormat[];
  notes?: string[];
}

export type RequirementSlot = 'photo' | 'signature' | 'thumb';

export interface FormRequirements {
  /** Where these rules came from; shown to the user. */
  source: 'preset' | 'notice-ai' | 'notice-parser' | 'manual';
  /** e.g. "SSC CGL 2026" or "From your pasted notice". */
  title?: string;
  /** Explicit instruction to capture a live photo in the application, not a file to prepare. */
  livePhotoCapture?: boolean;
  photo?: ImageRequirement;
  signature?: ImageRequirement;
  thumb?: ImageRequirement;
  documents?: DocumentRequirement;
  /** Official notice URL when known. */
  sourceUrl?: string;
}

const STORAGE_KEY = 'squeezo:requirements';

/** Hands requirements from one tool to another (e.g. Notice Reader → Kit Builder). */
export function saveRequirements(req: FormRequirements) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(req));
    return true;
  } catch {
    return false;
  }
}

export function loadRequirements(): FormRequirements | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FormRequirements) : null;
  } catch {
    return null;
  }
}

export function sizeRuleText(rule: Pick<ImageRequirement, 'minKb' | 'maxKb' | 'minKbExclusive' | 'maxKbExclusive'>) {
  const { minKb, maxKb, minKbExclusive, maxKbExclusive } = rule;
  if (minKb !== undefined && maxKb !== undefined && !minKbExclusive && !maxKbExclusive) return `${minKb} to ${maxKb} KB`;
  return [
    minKb !== undefined ? `${minKbExclusive ? 'More than' : 'At least'} ${minKb} KB` : undefined,
    maxKb !== undefined ? `${maxKbExclusive ? 'Less than' : 'Up to'} ${maxKb} KB` : undefined,
  ].filter(Boolean).join(' · ');
}

export function hasExplicitSizeBoundary(req: FormRequirements) {
  return [req.photo, req.signature, req.thumb, req.documents]
    .some((rule) => Boolean(rule?.minKbExclusive || rule?.maxKbExclusive));
}

export function kbToBytes(kb: number, unit: KbUnit = 1024) {
  return Math.round(kb * unit);
}

/** Route of the Kit Builder; `?from=notice` tells it to load saved requirements. */
export const KIT_BUILDER_PATH = '/tools/application-kit/';
export const NOTICE_READER_PATH = '/tools/form-notice-reader/';
export const PHOTO_CHECKER_PATH = '/tools/photo-checker/';
export const PDF_COMPRESSOR_PATH = '/tools/compress-pdf-to-kb/';
