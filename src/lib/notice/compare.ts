import type { FormRequirements, ImageRequirement } from '../requirements/types';

export type SlotKey = 'photo' | 'signature' | 'thumb' | 'documents';
export type FieldKey = 'minKb' | 'maxKb' | 'pixels' | 'physical' | 'dpi' | 'formats' | 'background' | 'colorMode';

export const SLOT_LABELS: Record<SlotKey, string> = {
  photo: 'Photo',
  signature: 'Signature',
  thumb: 'Thumb impression',
  documents: 'Documents',
};

export const FIELD_LABELS: Record<FieldKey, string> = {
  minKb: 'Smallest file size',
  maxKb: 'Largest file size',
  pixels: 'Size in pixels',
  physical: 'Printed size',
  dpi: 'Resolution',
  formats: 'File type',
  background: 'Background',
  colorMode: 'Colour',
};

const BACKGROUND_TEXT = { white: 'White', light: 'Light colour', any: 'Any' } as const;
const COLOR_TEXT = { color: 'Colour photo', grayscale: 'Black and white', any: 'Any' } as const;

/** One rule as plain text, or undefined when the notice does not give it. */
export function fieldText(slot: SlotKey, field: FieldKey, req: FormRequirements): string | undefined {
  const r = req[slot] as (ImageRequirement & { formats?: string[] }) | undefined;
  if (!r) return undefined;
  switch (field) {
    case 'minKb': return r.minKb === undefined ? undefined : `${r.minKbExclusive ? 'More than ' : ''}${r.minKb} KB`;
    case 'maxKb': return r.maxKb === undefined ? undefined : `${r.maxKbExclusive ? 'Less than ' : ''}${r.maxKb} KB`;
    case 'pixels': return r.widthPx && r.heightPx ? `${r.widthPx} x ${r.heightPx} px` : undefined;
    case 'physical': return r.physical ? `${r.physical.width} x ${r.physical.height} ${r.physical.unit}` : undefined;
    case 'dpi': return r.dpi === undefined ? undefined : `${r.dpi} DPI`;
    case 'formats': return r.formats?.length ? r.formats.map((f) => f.toUpperCase()).join(', ') : undefined;
    case 'background': return r.background ? BACKGROUND_TEXT[r.background] : undefined;
    case 'colorMode': return r.colorMode && r.colorMode !== 'any' ? COLOR_TEXT[r.colorMode] : undefined;
  }
}

export const IMAGE_FIELDS: FieldKey[] = ['minKb', 'maxKb', 'pixels', 'physical', 'dpi', 'formats', 'background', 'colorMode'];
export const DOCUMENT_FIELDS: FieldKey[] = ['minKb', 'maxKb', 'formats'];

export type Agreement =
  | { kind: 'agree' }
  | { kind: 'differ'; other: string }
  | { kind: 'only-first' }
  | { kind: 'only-second' };

/** Compares two readings of the same notice, field by field. Keys look like "photo.maxKb". */
export function compareRequirements(first: FormRequirements, second: FormRequirements) {
  const map = new Map<string, Agreement>();
  const differences: Array<{ slot: SlotKey; field: FieldKey; first: string; second: string }> = [];
  for (const slot of ['photo', 'signature', 'thumb', 'documents'] as SlotKey[]) {
    for (const field of slot === 'documents' ? DOCUMENT_FIELDS : IMAGE_FIELDS) {
      const a = fieldText(slot, field, first);
      const b = fieldText(slot, field, second);
      if (a === undefined && b === undefined) continue;
      const key = `${slot}.${field}`;
      if (a !== undefined && b !== undefined) {
        if (a === b) map.set(key, { kind: 'agree' });
        else { map.set(key, { kind: 'differ', other: b }); differences.push({ slot, field, first: a, second: b }); }
      } else {
        map.set(key, a !== undefined ? { kind: 'only-first' } : { kind: 'only-second' });
      }
    }
  }
  return { map, differences };
}
