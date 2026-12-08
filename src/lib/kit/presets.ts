import { sizeRuleText } from '../requirements/types';
import { PASSPORT_PRESETS, type PassportPreset } from '../../data/passport-presets';
import { SIGNATURE_PRESETS, type SignaturePreset } from '../../data/signature-presets';
import type {
  DocumentRequirement, FormRequirements, ImageRequirement, RequirementSlot,
} from '../requirements/types';

/**
 * Maps the verified preset data into the shared FormRequirements shape. Nothing is invented:
 * a preset that only covers the signature has no photo rule, and the user fills in the rest.
 */

export interface KitPreset {
  id: string;
  label: string;
  group: string;
  requirements: FormRequirements;
  /** Face rules (head size, eye line) come from this passport preset when set. */
  passportId?: string;
  sourceName: string;
  lastVerified: string;
  /** Extra words people search for. */
  keywords: string[];
}

function signatureRule(p: SignaturePreset): ImageRequirement {
  const notes = [p.inkRuleNote];
  notes.unshift(p.dimensionIsEditorDefaultOnly
    ? `Pixel size is Squeezo's default, not a rule from the notice. ${p.dimensionRuleNote}.`
    : `${p.dimensionRuleNote}.`);
  return {
    widthPx: p.widthPx,
    heightPx: p.heightPx,
    minKb: p.minKb,
    maxKb: p.maxKb,
    // Named presets use the conservative decimal kB, so a file never lands above a 1,000-byte limit.
    kbUnit: 1000,
    formats: ['jpg'],
    background: 'white',
    notes,
  };
}

function passportRule(p: PassportPreset): ImageRequirement {
  const lenient = p.defaultBgHex.toLowerCase() !== '#ffffff' || /light|grey|gray|cream|off-white/i.test(p.backgroundRequirement);
  return {
    widthPx: p.digitalPixels.width,
    heightPx: p.digitalPixels.height,
    ...(p.physicalMm ? { physical: { width: p.physicalMm.width, height: p.physicalMm.height, unit: 'mm' as const } } : {}),
    dpi: p.dpi,
    ...(p.minKb !== undefined ? { minKb: p.minKb } : {}),
    ...(p.maxKb !== undefined ? { maxKb: p.maxKb } : {}),
    background: lenient ? 'light' : 'white',
    notes: [p.backgroundRequirement, `Head size: ${p.faceCoverageRange}`],
  };
}

const IBPS_SIGNATURE_ID = 'ibps-signature';
const IBPS_THUMB_ID = 'ibps-lti-thumb';

function buildSignaturePresets(): KitPreset[] {
  const thumb = SIGNATURE_PRESETS.find((p) => p.id === IBPS_THUMB_ID);
  return SIGNATURE_PRESETS
    .filter((p) => p.id !== IBPS_THUMB_ID)
    .map((p) => {
      const withThumb = p.id === IBPS_SIGNATURE_ID && thumb;
      const requirements: FormRequirements = {
        source: 'preset',
        title: withThumb ? 'IBPS CSA XVI (Clerk): signature and left thumb' : p.examName,
        signature: signatureRule(p),
        ...(withThumb && thumb ? { thumb: signatureRule(thumb) } : {}),
        sourceUrl: p.officialSourceUrl,
      };
      return {
        id: p.id,
        label: requirements.title as string,
        group: p.category === 'Custom' ? 'Other' : p.category,
        requirements,
        sourceName: p.officialSourceName,
        lastVerified: p.lastVerifiedDate,
        keywords: [p.category, p.examName, ...(withThumb ? ['thumb', 'lti', 'left thumb impression'] : [])],
      };
    });
}

function buildPassportPresets(): KitPreset[] {
  return PASSPORT_PRESETS.map((p) => ({
    id: p.id,
    label: p.name,
    group: 'Passport & visa photos',
    requirements: { source: 'preset', title: p.name, photo: passportRule(p), sourceUrl: p.officialSourceUrl },
    passportId: p.id,
    sourceName: p.officialSourceName,
    lastVerified: p.lastVerifiedDate,
    keywords: [p.country, 'passport', 'visa', 'photo'],
  }));
}

export const KIT_PRESETS: KitPreset[] = [...buildSignaturePresets(), ...buildPassportPresets()];

export function findKitPreset(id: string | undefined): KitPreset | undefined {
  return id ? KIT_PRESETS.find((p) => p.id === id) : undefined;
}

/** Case-insensitive match: every word typed must appear in the label, group or keywords. */
export function searchKitPresets(query: string, presets: KitPreset[] = KIT_PRESETS): KitPreset[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return presets;
  return presets.filter((p) => {
    const haystack = `${p.label} ${p.group} ${p.keywords.join(' ')}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

export function groupKitPresets(presets: KitPreset[]): Array<{ group: string; presets: KitPreset[] }> {
  const groups = new Map<string, KitPreset[]>();
  for (const preset of presets) groups.set(preset.group, [...(groups.get(preset.group) ?? []), preset]);
  return Array.from(groups, ([group, items]) => ({ group, presets: items }));
}

export function emptyManualRequirements(): FormRequirements {
  return { source: 'manual', title: 'My own rules' };
}

export const IMAGE_SLOTS: RequirementSlot[] = ['photo', 'signature', 'thumb'];

/** Image slots a set of requirements asks for, in display order. */
export function requiredSlots(req: FormRequirements): RequirementSlot[] {
  return IMAGE_SLOTS.filter((slot) => Boolean(req[slot]));
}

const positive = (n: unknown): number | undefined => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined);

const posInt = (n: unknown): number | undefined => { const v = positive(n); return v === undefined ? undefined : Math.round(v); };

function cleanImageRule(rule: ImageRequirement | undefined): ImageRequirement | undefined {
  if (!rule || typeof rule !== 'object') return undefined;
  const physical = rule.physical && positive(rule.physical.width) && positive(rule.physical.height) ? rule.physical : undefined;
  return {
    widthPx: posInt(rule.widthPx),
    heightPx: posInt(rule.heightPx),
    physical,
    minKb: positive(rule.minKb),
    maxKb: positive(rule.maxKb),
    minKbExclusive: positive(rule.minKb) !== undefined && rule.minKbExclusive === true ? true : undefined,
    maxKbExclusive: positive(rule.maxKb) !== undefined && rule.maxKbExclusive === true ? true : undefined,
    kbUnit: rule.kbUnit === 1000 || rule.kbUnit === 1024 ? rule.kbUnit : undefined,
    formats: Array.isArray(rule.formats) ? rule.formats.filter((f) => f === 'jpg' || f === 'png' || f === 'pdf') : undefined,
    dpi: positive(rule.dpi),
    background: rule.background === 'white' || rule.background === 'light' || rule.background === 'any' ? rule.background : undefined,
    colorMode: rule.colorMode,
    notes: Array.isArray(rule.notes) ? rule.notes.filter((n) => typeof n === 'string') : undefined,
  };
}

/** Defensive copy of requirements loaded from storage, so odd values cannot break the builder. */
export function sanitizeRequirements(req: FormRequirements): FormRequirements {
  const documents: DocumentRequirement | undefined = req.documents && typeof req.documents === 'object'
    ? {
        minKb: positive(req.documents.minKb),
        maxKb: positive(req.documents.maxKb),
        minKbExclusive: positive(req.documents.minKb) !== undefined && req.documents.minKbExclusive === true ? true : undefined,
        maxKbExclusive: positive(req.documents.maxKb) !== undefined && req.documents.maxKbExclusive === true ? true : undefined,
        kbUnit: req.documents.kbUnit === 1000 || req.documents.kbUnit === 1024 ? req.documents.kbUnit : undefined,
        formats: req.documents.formats,
        notes: Array.isArray(req.documents.notes) ? req.documents.notes.filter((n) => typeof n === 'string') : undefined,
      }
    : undefined;
  return {
    source: ['preset', 'notice-ai', 'notice-parser', 'manual'].includes(req.source) ? req.source : 'manual',
    title: typeof req.title === 'string' ? req.title : undefined,
    livePhotoCapture: req.livePhotoCapture === true ? true : undefined,
    photo: cleanImageRule(req.photo),
    signature: cleanImageRule(req.signature),
    thumb: cleanImageRule(req.thumb),
    documents,
    sourceUrl: typeof req.sourceUrl === 'string' ? req.sourceUrl : undefined,
  };
}

/** One-line summary such as "140 × 60 px · 10 to 20 KB · JPG". */
export function describeRule(rule: ImageRequirement | DocumentRequirement | undefined): string {
  if (!rule) return 'No rules';
  const parts: string[] = [];
  const image = rule as ImageRequirement;
  if (image.widthPx && image.heightPx) parts.push(`${image.widthPx} × ${image.heightPx} px`);
  const size = sizeRuleText(rule);
  if (size) parts.push(rule.minKbExclusive || rule.maxKbExclusive ? size : size.toLowerCase().replace('kb', 'KB'));
  if (rule.formats?.length) parts.push(rule.formats.map((f) => f.toUpperCase()).join(' / '));
  return parts.length ? parts.join(' · ') : 'No size rules given';
}

export const SLOT_FILENAMES: Record<RequirementSlot, string> = { photo: 'photo', signature: 'signature', thumb: 'thumb' };

/** Name used inside the ZIP, e.g. photo.jpg or document-2.pdf. */
export function kitFilename(slot: RequirementSlot | 'document', index = 1): string {
  return slot === 'document' ? `document-${index}.pdf` : `${SLOT_FILENAMES[slot]}.jpg`;
}
