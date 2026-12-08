import type {
  DocumentRequirement,
  FormRequirements,
  ImageFormat,
  ImageRequirement,
  KbUnit,
  PhysicalSize,
} from '../requirements/types';

/**
 * Validates untrusted data (an AI answer, or values typed by the user) against the
 * FormRequirements schema. Anything that is not valid is dropped, never repaired by guessing.
 */

const FORMATS: ImageFormat[] = ['jpg', 'png', 'pdf'];
const UNITS: PhysicalSize['unit'][] = ['cm', 'mm', 'in'];
const MAX_NOTES = 8;
const MAX_NOTE_LENGTH = 160;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown, min: number, max: number, exact = false): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return undefined;
  return exact ? n : Math.round(n * 100) / 100;
}

function pixels(v: unknown): number | undefined {
  const n = num(v, 10, 20000);
  return n === undefined ? undefined : Math.round(n);
}

function formats(v: unknown): ImageFormat[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: ImageFormat[] = [];
  for (const item of v) {
    const f = typeof item === 'string' ? item.toLowerCase().replace(/^\./, '') : '';
    const fmt = f === 'jpeg' ? 'jpg' : (f as ImageFormat);
    if (FORMATS.includes(fmt) && !out.includes(fmt)) out.push(fmt);
  }
  return out.length ? out : undefined;
}

function notes(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== 'string') continue;
    // eslint-disable-next-line no-control-regex
    const clean = item.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_LENGTH);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= MAX_NOTES) break;
  }
  return out.length ? out : undefined;
}

function physical(v: unknown): PhysicalSize | undefined {
  if (!isRecord(v)) return undefined;
  const unit = UNITS.find((u) => u === v.unit);
  const width = num(v.width, 0.1, 100);
  const height = num(v.height, 0.1, 100);
  return unit && width && height ? { width, height, unit } : undefined;
}

function kbPair(r: Record<string, unknown>) {
  let minKb = num(r.minKb, 0.1, 102_400, true);
  let maxKb = num(r.maxKb, 0.1, 102_400, true);
  if (minKb !== undefined && maxKb !== undefined && minKb > maxKb && r.minKbExclusive !== true && r.maxKbExclusive !== true) { minKb = undefined; maxKb = undefined; }
  const kbUnit: KbUnit | undefined = r.kbUnit === 1000 || r.kbUnit === 1024 ? r.kbUnit : undefined;
  return { minKb, maxKb, kbUnit, minKbExclusive: minKb !== undefined && r.minKbExclusive === true ? true : undefined, maxKbExclusive: maxKb !== undefined && r.maxKbExclusive === true ? true : undefined };
}

function compact<T extends object>(obj: T): T | undefined {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

export function sanitizeImageRequirement(v: unknown): ImageRequirement | undefined {
  if (!isRecord(v)) return undefined;
  const { minKb, maxKb, kbUnit, minKbExclusive, maxKbExclusive } = kbPair(v);
  const widthPx = pixels(v.widthPx);
  const heightPx = pixels(v.heightPx);
  const hasSize = widthPx !== undefined && heightPx !== undefined;
  return compact<ImageRequirement>({
    widthPx: hasSize ? widthPx : undefined,
    heightPx: hasSize ? heightPx : undefined,
    physical: physical(v.physical),
    minKb,
    maxKb,
    minKbExclusive,
    maxKbExclusive,
    kbUnit: minKb !== undefined || maxKb !== undefined ? kbUnit : undefined,
    formats: formats(v.formats),
    dpi: num(v.dpi, 50, 2400) === undefined ? undefined : Math.round(num(v.dpi, 50, 2400)!),
    background: v.background === 'white' || v.background === 'light' || v.background === 'any' ? v.background : undefined,
    colorMode: v.colorMode === 'color' || v.colorMode === 'grayscale' || v.colorMode === 'any' ? v.colorMode : undefined,
    notes: notes(v.notes),
  });
}

export function sanitizeDocumentRequirement(v: unknown): DocumentRequirement | undefined {
  if (!isRecord(v)) return undefined;
  const { minKb, maxKb, kbUnit, minKbExclusive, maxKbExclusive } = kbPair(v);
  return compact<DocumentRequirement>({
    minKb,
    maxKb,
    minKbExclusive,
    maxKbExclusive,
    kbUnit: minKb !== undefined || maxKb !== undefined ? kbUnit : undefined,
    formats: formats(v.formats),
    notes: notes(v.notes),
  });
}

/** Builds a clean FormRequirements from untrusted input. Unknown keys are ignored. */
export function sanitizeRequirements(
  input: unknown,
  source: FormRequirements['source'],
  title?: string,
): FormRequirements {
  const r = isRecord(input) ? input : {};
  const out: FormRequirements = { source };
  if (title) out.title = title;
  if (r.livePhotoCapture === true) out.livePhotoCapture = true;
  const photo = sanitizeImageRequirement(r.photo);
  const signature = sanitizeImageRequirement(r.signature);
  const thumb = sanitizeImageRequirement(r.thumb);
  const documents = sanitizeDocumentRequirement(r.documents);
  if (photo) out.photo = photo;
  if (signature) out.signature = signature;
  if (thumb) out.thumb = thumb;
  if (documents) out.documents = documents;
  return out;
}

export function hasAnyRule(req: FormRequirements): boolean {
  return Boolean(req.photo || req.signature || req.thumb || req.documents);
}
