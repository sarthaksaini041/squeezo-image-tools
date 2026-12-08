import type {
  DocumentRequirement,
  FormRequirements,
  ImageFormat,
  ImageRequirement,
  KbUnit,
  PhysicalSize,
} from '../requirements/types';

/**
 * Deterministic parser for the photo / signature / document section of an Indian
 * exam, job or passport notice. It only reports what the text actually says:
 * a rule that is not in the text is simply left out.
 */

type Slot = 'photo' | 'signature' | 'thumb' | 'documents' | 'other';

interface Found {
  minKb?: number;
  maxKb?: number;
  minKbExclusive?: boolean;
  maxKbExclusive?: boolean;
  widthPx?: number;
  heightPx?: number;
  physical?: PhysicalSize;
  dpi?: number;
  formats: ImageFormat[];
  background?: 'white' | 'light';
  colorMode?: 'color' | 'grayscale';
  notes: string[];
}

const MAX_INPUT_CHARS = 200_000;
const NUM = '\\d+(?:\\.\\d+)?';
const UNIT = '(?:px|pixels?|pixel\\(s\\)|cm|centimet(?:er|re)s?|mm|millimet(?:er|re)s?|inch(?:es)?|in\\b(?!\\s+[a-z])|")';
const LABEL = '(?:\\(\\s*(?:width|height|w|h|breadth)\\s*\\)|\\b(?:width|height|w|h)\\b\\s*[:=]?)';
const DIM_RE = new RegExp(
  `(${LABEL})?\\s*(${NUM})\\s*(${UNIT})?\\s*(${LABEL})?\\s*(?:x|by|\\*)\\s*(${LABEL})?\\s*(${NUM})\\s*(${UNIT})?\\s*(${LABEL})?`,
);

// ───────────────────────────────────────────── text preparation

function normalize(raw: string): string {
  return raw
    .slice(0, MAX_INPUT_CHARS)
    .replace(/\r\n?/g, '\n')
    // Extracted page counters can interrupt a measurement at the page boundary.
    .replace(/(\d(?:[ \t]*(?:cm|mm|px|inches?|pixels?))?(?:[ \t]*\([ \t]*(?:width|height|w|h)[ \t]*\))?)\s+page[ \t]+\d+[ \t]+of[ \t]+\d+\s*(?=(?:x|×|✕|✖|by|\*)\s*(?:\((?:width|height|w|h)\)\s*)?\d)/gi, '$1 ')
    .replace(/[   \t]/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/≥/g, '>=').replace(/≤/g, '<=')
    .replace(/[×✕✖]/g, 'x')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/(\d)\s*(?:kilo\s*bytes?|kbs?|k\.b\.?|kbytes?)(?![a-z])/gi, '$1 kb')
    .replace(/(\d)\s*(?:mega\s*bytes?|mbs?|m\.b\.?)(?![a-z])/gi, '$1 mb')
    .replace(/\bK\.?B\.?(?=\s|[).,;:]|$)/g, 'KB');
}

function toSentences(text: string): string[] {
  const lines = text.split('\n').map((l) => l.replace(/^[\s•●▪◦*>•\-]+/, '').trim());
  // Re-join lines that were wrapped in the middle of a sentence (common in PDFs).
  const joined: string[] = [];
  for (const line of lines) {
    if (!line) { joined.push(''); continue; }
    const prev = joined[joined.length - 1];
    if (prev && !/[.:;!?]$/.test(prev) && (/^[a-z(]/.test(line) || (/^\d/.test(line) && /\b(?:and|to|than|of|between|from|x|or)$|[-x]$/i.test(prev)))) joined[joined.length - 1] = `${prev} ${line}`;
    else joined.push(line);
  }
  const out: string[] = [];
  for (const line of joined) {
    if (!line) continue;
    const parts = line.split(/(?<=[.!?])(?<!\b(?:max|min|approx|no|ex|sr|dpi|pls|resp)\.)\s+(?=[A-Z(])|;\s*|\s{2,}\|\s*|\s*\|\s*/);
    for (const p of parts) if (p.trim()) out.push(p.trim().toLowerCase());
  }
  return out;
}

// ───────────────────────────────────────────── slot keywords

interface Hit { start: number; end: number; slot: Slot }

const SLOT_PATTERNS: Array<[Slot, RegExp]> = [
  ['thumb', /\b(?:left\s+(?:hand\s+)?thumb(?:\s*(?:impression|print|mark))?|(?:left\s+)?thumb\s*(?:impression|print|mark)s?|thumb|l\.?t\.?i\.?|finger\s*prints?)(?![a-z])/g],
  ['signature', /\bsignatures?\b/g],
  ['photo', /\b(?:passport[\s-]*size[d]?\s+)?(?:photograph|photo|picture|passport[\s-]*size)s?\b(?!\s*(?:id\b|identity|proof))/g],
  ['documents', /\b(?:documents?|certificates?|mark\s*sheets?|marksheets?|id\s+proof|identity\s+proof|testimonials?|photo\s*id|proofs?)\b/g],
  ['other', /\b(?:declaration|qr\s*code|barcode)\b/g],
];

function findHits(sentence: string): Hit[] {
  const raw: Hit[] = [];
  for (const [slot, re] of SLOT_PATTERNS) {
    const r = new RegExp(re.source, re.flags);
    let m: RegExpExecArray | null;
    while ((m = r.exec(sentence))) {
      raw.push({ start: m.index, end: m.index + m[0].length, slot });
      if (m[0].length === 0) r.lastIndex++;
    }
  }
  raw.sort((a, b) => a.start - b.start || b.end - a.end);
  const hits: Hit[] = [];
  for (const h of raw) {
    const last = hits[hits.length - 1];
    if (last && h.start < last.end) continue; // overlapping, keep the earlier/longer one
    // "passport size colour photograph" is one mention, not two.
    if (last && last.slot === h.slot && /^[a-z\s-]{0,30}$/.test(sentence.slice(last.end, h.start)) && !/\b(?:and|or|for|the)\b/.test(sentence.slice(last.end, h.start))) {
      last.end = h.end;
      continue;
    }
    hits.push(h);
  }
  // "documents" in a sentence that also names photo/signature/thumb is just an introduction.
  if (hits.some((h) => h.slot === 'photo' || h.slot === 'signature' || h.slot === 'thumb')) {
    return hits.filter((h) => h.slot !== 'documents');
  }
  return hits;
}

// ───────────────────────────────────────────── rule extraction

function normUnit(u: string): 'px' | 'cm' | 'mm' | 'in' {
  if (/^(px|pixel)/.test(u)) return 'px';
  if (/^(cm|centi)/.test(u)) return 'cm';
  if (/^(mm|milli)/.test(u)) return 'mm';
  return 'in';
}

const round = (n: number) => Math.round(n * 100) / 100;
const fmtKb = (n: number) => `${round(n)} KB`;

function scan(state: { t: string }, re: RegExp, cb: (m: RegExpExecArray) => boolean | void) {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const src = state.t;
  let out = src;
  let m: RegExpExecArray | null;
  while ((m = r.exec(src))) {
    if (m[0].length === 0) { r.lastIndex++; continue; }
    if (cb(m) !== false) out = out.slice(0, m.index) + ' '.repeat(m[0].length) + out.slice(m.index + m[0].length);
  }
  state.t = out;
}

function sizeKb(value: string, unit: string, kbUnit: KbUnit): number | undefined {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return undefined;
  const kb = unit === 'mb' ? n * kbUnit : n;
  return kb > 0 && kb <= 102_400 ? kb : undefined;
}

const SZ = `(${NUM})\\s*(kb|mb)\\b`;
const NOT_MORE = `(?:(?:not|no)\\s+(?:be\\s+)?(?:more|greater|larger|bigger|above|exceed(?:ing)?)(?:\\s+than)?)\\s*[:=]?\\s*(?:of\\s+)?${SZ}`;
const NOT_LESS = `(?:(?:not|no)\\s+(?:be\\s+)?(?:less|lower|smaller|below)(?:\\s+than)?)\\s*[:=]?\\s*(?:of\\s+)?${SZ}`;
const MIN_WORD = `(?:minimum(?:\\s+(?:file\\s+)?size)?(?:\\s+(?:of|is|should\\s+be))?|min\\.?|at\\s*least|(?:more|greater|larger|bigger)\\s+than|above|over|>=?)\\s*[:=]?\\s*(?:of\\s+)?${SZ}`;
const MAX_WORD = `(?:maximum(?:\\s+(?:file\\s+)?size)?(?:\\s+(?:of|is|allowed|should\\s+be))?|max\\.?|up\\s*to|upto|below|less\\s+than|lesser\\s+than|smaller\\s+than|under|within|<=?)\\s*[:=]?\\s*(?:of\\s+)?${SZ}`;
const MIN_TRAIL = `${SZ}\\s*(?:\\(\\s*(?:minimum|min\\.?)\\s*\\)|(?:minimum|min)\\b|or\\s+(?:more|above|higher|larger|greater))`;
const MAX_TRAIL = `${SZ}\\s*(?:\\(\\s*(?:maximum|max\\.?)\\s*\\)|(?:maximum|max)\\b|or\\s+(?:less|below|lower|smaller|under))`;

function extractFrom(text: string, kbUnit: KbUnit, context: string): Found {
  const f: Found = { formats: [], notes: [] };
  const st = { t: text };

  // Dimensions: "200 x 230 pixels", "3.5 cm x 4.5 cm", "(width) 140 x (height) 60 pixels".
  scan(st, DIM_RE, (m) => {
    const [, pre1, n1, u1, post1, pre2, n2, u2, post2] = m;
    let a = parseFloat(n1);
    let b = parseFloat(n2);
    const lab1 = `${pre1 ?? ''}${post1 ?? ''}`;
    const lab2 = `${pre2 ?? ''}${post2 ?? ''}`;
    let swap = /height|\bh\b|\(h\)/.test(lab1) && !/height|\bh\b/.test(lab2);
    if (!swap && /width|\bw\b/.test(lab2) && !/width|\bw\b/.test(lab1) && /height|\bh\b/.test(lab1)) swap = true;
    const after = st.t.slice(m.index + m[0].length, m.index + m[0].length + 50);
    const before = st.t.slice(Math.max(0, m.index - 45), m.index);
    const preferred = /^\s*\(?\s*(?:preferred|recommended|suggested)\b/.test(after)
      || /\b(?:preferred|recommended|suggested)(?:\s+(?:pixel|image|photo|file|size|dimensions?)){0,4}\s*(?::|=|is|are)?\s*$/.test(before)
      || /\b(?:about|roughly|approximately|approx\.?)\s*$/.test(before);
    if (/^\s*\(?\s*(?:in\s+)?(?:height|h)\s*(?:x|by|\*)\s*(?:width|w)/.test(after)) swap = true;
    if (swap) [a, b] = [b, a];

    const unitA = u1 ? normUnit(u1) : undefined;
    const unitB = u2 ? normUnit(u2) : undefined;
    if (unitA && unitB && unitA !== unitB) return false;
    const unit = unitA ?? unitB;
    if (preferred && (unit || (Number.isInteger(a) && Number.isInteger(b) && a >= 30 && b >= 30))) {
      f.notes.push(`Preferred dimensions: ${round(a)} × ${round(b)} ${unit ?? 'px'} (not stated as mandatory).`);
      return true;
    }
    if (unit === 'px' || (!unit && Number.isInteger(a) && Number.isInteger(b) && a >= 30 && b >= 30)) {
      if (a >= 10 && b >= 10 && a <= 20000 && b <= 20000 && f.widthPx === undefined) {
        f.widthPx = Math.round(a);
        f.heightPx = Math.round(b);
      }
      return true;
    }
    if (unit && a > 0 && b > 0 && !f.physical) {
      f.physical = { width: round(a), height: round(b), unit };
      return true;
    }
    return false;
  });

  if (f.widthPx === undefined) {
    const w = /\bwidth\b\s*(?:of|is|:|=|-)?\s*(\d{2,5})\s*(?:px|pixels?)/.exec(st.t) ?? /(\d{2,5})\s*(?:px|pixels?)\s*(?:\(?\s*(?:in\s+)?width|wide)/.exec(st.t);
    const h = /\bheight\b\s*(?:of|is|:|=|-)?\s*(\d{2,5})\s*(?:px|pixels?)/.exec(st.t) ?? /(\d{2,5})\s*(?:px|pixels?)\s*(?:\(?\s*(?:in\s+)?height|high|tall)/.exec(st.t);
    if (w && h) { f.widthPx = parseInt(w[1], 10); f.heightPx = parseInt(h[1], 10); }
  }

  // Resolution.
  scan(st, /(\d{2,4})(?:\s*(?:-|to)\s*(\d{2,4}))?\s*(?:dpi|d\.p\.i\.?|dots\s+per\s+inch)(?![a-z])/, (m) => {
    const lo = parseInt(m[1], 10);
    if (lo < 50 || lo > 2400) return false;
    f.dpi = lo;
    if (m[2]) f.notes.push(`Notice allows ${m[1]} to ${m[2]} DPI.`);
  });
  if (f.dpi === undefined) {
    scan(st, /dpi\s*(?:of|:|=|is)?\s*(\d{2,4})/, (m) => {
      const v = parseInt(m[1], 10);
      if (v < 50 || v > 2400) return false;
      f.dpi = v;
    });
  }

  // File size.
  const setMin = (v: number | undefined, exclusive = false) => {
    if (v === undefined) return;
    if (f.minKb === undefined) f.minKb = v;
    if (exclusive && f.minKb === v) f.minKbExclusive = true;
  };
  const setMax = (v: number | undefined, exclusive = false) => {
    if (v === undefined) return;
    if (f.maxKb === undefined) f.maxKb = v;
    if (exclusive && f.maxKb === v) f.maxKbExclusive = true;
  };
  const noteOther = (label: string, v: number | undefined, cur: number | undefined) => {
    if (v !== undefined && cur !== undefined && v !== cur) f.notes.push(`Notice also mentions ${label} ${fmtKb(v)}.`);
  };

  scan(st, new RegExp(`(?:between|from)?\\s*(${NUM})\\s*(kb|mb)?\\s*(?:-|to|and)\\s*(${NUM})\\s*(kb|mb)\\b`), (m) => {
    const unit = m[4];
    let lo = sizeKb(m[1], m[2] ?? unit, kbUnit);
    let hi = sizeKb(m[3], unit, kbUnit);
    if (lo === undefined || hi === undefined) return false;
    if (lo > hi) [lo, hi] = [hi, lo];
    setMin(lo);
    setMax(hi);
  });
  scan(st, /(?:in\s+kb|\(\s*kb\s*\))\s*[:\-]?\s*(?:between\s+)?(\d+(?:\.\d+)?)\s*(?:-|to|and)\s*(\d+(?:\.\d+)?)(?![\d.]*\s*(?:x|px|pixels?|cm|mm|dpi))/, (m) => {
    let lo = sizeKb(m[1], 'kb', kbUnit);
    let hi = sizeKb(m[2], 'kb', kbUnit);
    if (lo === undefined || hi === undefined) return false;
    if (lo > hi) [lo, hi] = [hi, lo];
    setMin(lo);
    setMax(hi);
  });
  const withSize = (pattern: string, apply: (kb: number) => void) =>
    scan(st, new RegExp(pattern), (m) => {
      const kb = sizeKb(m[1], m[2], kbUnit);
      if (kb === undefined) return false;
      apply(kb);
    });
  // A single negation can govern both limits (e.g. "not less than 10 KB or more than 20 KB").
  scan(st, new RegExp(`(?:not|no)\\s+(?:be\\s+)?(?:less|lower|smaller)\\s+than\\s+${SZ}\\s+or\\s+(?:more|greater|larger|bigger)\\s+than\\s+${SZ}`), (m) => {
    const min = sizeKb(m[1], m[2], kbUnit), max = sizeKb(m[3], m[4], kbUnit);
    if (min === undefined || max === undefined) return false;
    setMin(min); setMax(max);
  });
  withSize(NOT_MORE, (kb) => { noteOther('a maximum of', kb, f.maxKb); setMax(kb); });
  withSize(NOT_LESS, (kb) => { noteOther('a minimum of', kb, f.minKb); setMin(kb); });
  withSize(MIN_TRAIL, (kb) => { noteOther('a minimum of', kb, f.minKb); setMin(kb); });
  withSize(MAX_TRAIL, (kb) => { noteOther('a maximum of', kb, f.maxKb); setMax(kb); });
  withSize(`(?:more|greater|larger|bigger)\\s+than\\s+or\\s+equal\\s+to\\s+${SZ}`, (kb) => setMin(kb));
  withSize(`(?:less|lower|smaller)\\s+than\\s+or\\s+equal\\s+to\\s+${SZ}`, (kb) => setMax(kb));
  withSize(`(?:\\b(?:(?:more|greater|larger|bigger)\\s+than|above|over)\\b|>(?!=))\\s*[:=]?\\s*${SZ}`, (kb) => {
    noteOther('more than', kb, f.minKb); setMin(kb, true);
  });
  withSize(`(?:\\b(?:(?:less|lesser|lower|smaller)\\s+than|below|under)\\b|<(?!=))\\s*[:=]?\\s*${SZ}`, (kb) => {
    noteOther('less than', kb, f.maxKb); setMax(kb, true);
  });
  withSize(MIN_WORD, (kb) => { noteOther('a minimum of', kb, f.minKb); setMin(kb); });
  withSize(MAX_WORD, (kb) => { noteOther('a maximum of', kb, f.maxKb); setMax(kb); });
  scan(st, new RegExp(SZ), (m) => {
    const kb = sizeKb(m[1], m[2], kbUnit);
    if (kb === undefined) return false;
    if (f.maxKb === undefined && (f.minKb === undefined || kb > f.minKb)) {
      f.maxKb = kb;
      if (f.minKb === undefined) f.notes.push(`Size ${fmtKb(kb)} is given without "minimum" or "maximum"; treated as the maximum.`);
    } else if (f.maxKb !== kb && f.minKb !== kb) {
      f.notes.push(`Notice also mentions ${fmtKb(kb)}.`);
    }
  });

  // File formats.
  for (const m of text.matchAll(/\b(jpe?g|png|pdf)\b/g)) {
    const fmt: ImageFormat = m[1] === 'png' ? 'png' : m[1] === 'pdf' ? 'pdf' : 'jpg';
    if (!f.formats.includes(fmt)) f.formats.push(fmt);
  }

  // Background and colour.
  if (/light[- ]colou?red\s+(?:background|backdrop)|(?:white|light)\s+(?:or|to)\s+(?:off[- ]?white|light|pale|cream)|off[- ]?white|light\s+(?:background|backdrop|shade)|pale\s+(?:background|colou?r)/.test(text)) {
    f.background = 'light';
  } else if (/white\s+(?:background|backdrop|paper|sheet|wall)|plain\s+white|(?:background|backdrop)\s+(?:should\s+be\s+|must\s+be\s+|is\s+|of\s+)?(?:a\s+)?(?:plain\s+)?white/.test(text)) {
    f.background = 'white';
  }
  const BW = /black\s*(?:and|&|\/)\s*white|\bb\s*\/\s*w\b|gr[ae]y\s*scale|monochrome/;
  const bwNegated = /\b(?:not|no|never)\b.{0,50}(?:black\s*(?:and|&|\/)\s*white|gr[ae]y\s*scale)|(?:black\s*(?:and|&|\/)\s*white|gr[ae]y\s*scale).{0,50}\b(?:not|never)\b/.test(context);
  if (BW.test(text) && bwNegated) {
    f.notes.push('Notice says black-and-white or grayscale images are not accepted.');
  } else if (/black\s*(?:and|&|\/)\s*white\s+(?:photo|image|scan|photograph)|\bb\s*\/\s*w\b|gr[ae]y\s*scale|monochrome/.test(text) && !bwNegated) {
    f.colorMode = 'grayscale';
  } else if (/colou?r(?:ed)?\s+(?:photo|image|scan|photograph|copy)|\bin\s+colou?r\b|full[- ]colou?r/.test(text)) {
    f.colorMode = 'color';
  }

  // Rules that cannot be applied automatically.
  const ink = /\b(black|blue|dark)(?:\s*(?:or|\/|and)\s*(black|blue))?\s*(?:colou?r(?:ed)?\s*)?(?:ink|ball\s*point|pen)\b/.exec(text);
  if (ink) f.notes.push(`Use ${ink[2] ? `${ink[1]} or ${ink[2]}` : ink[1]} ink.`);
  const months = /(?:not\s+(?:older|earlier)\s+than|within\s+(?:the\s+)?(?:last|past)|taken\s+within|last)\s+(\d{1,2})\s*months?/.exec(text);
  if (months) f.notes.push(`Photo should be taken within the last ${months[1]} months.`);
  else if (/\brecent(?:ly)?\b/.test(text) && /\b(?:photo|photograph|picture)\b/.test(text)) f.notes.push('Photo should be recent.');
  const headwear = /(?:without|no|not\s+wearing)\s+(?:a\s+)?(?:cap|hat|goggles|sunglasses|dark\s+glasses|spectacles|glasses)(?:\s*(?:,|or|and|\/)\s*(?:cap|hat|goggles|sunglasses|dark\s+glasses|spectacles|glasses))*/.exec(text);
  if (headwear) f.notes.push(`${headwear[0][0].toUpperCase()}${headwear[0].slice(1)}.`);
  if (/name\s*(?:and|&)\s*date/.test(text) && /(?:photo|photograph)/.test(text)) f.notes.push('Name and date may need to appear on the photo. Check the notice wording.');
  const face = /(\d{2})\s*(?:-|to)\s*(\d{2,3})\s*%/.exec(text);
  if (face && /face/.test(text)) f.notes.push(`Face should cover ${face[1]}-${face[2]}% of the photo.`);
  if (/(?:capital|block)\s+letters?/.test(text) && /signature|sign/.test(text)) f.notes.push('Notice mentions capital or block letters for the signature. Check the exact wording.');
  return f;
}

// ───────────────────────────────────────────── slot bookkeeping

class Collector {
  private data = new Map<Slot, Found>();
  private order: Slot[] = [];

  apply(slots: Slot[], found: Found) {
    for (const slot of slots) {
      if (slot === 'other') continue;
      let acc = this.data.get(slot);
      if (!acc) { acc = { formats: [], notes: [] }; this.data.set(slot, acc); }
      if (found.minKb !== undefined) this.scalar(acc, 'minKb', found.minKb, 'a minimum of', fmtKb);
      if (found.maxKb !== undefined) this.scalar(acc, 'maxKb', found.maxKb, 'a maximum of', fmtKb);
      if (found.minKbExclusive && acc.minKb === found.minKb) acc.minKbExclusive = true;
      if (found.maxKbExclusive && acc.maxKb === found.maxKb) acc.maxKbExclusive = true;
      if (found.widthPx !== undefined && found.heightPx !== undefined) {
        if (acc.widthPx === undefined) { acc.widthPx = found.widthPx; acc.heightPx = found.heightPx; }
        else if (acc.widthPx !== found.widthPx || acc.heightPx !== found.heightPx) {
          this.note(acc, `Notice also mentions ${found.widthPx} x ${found.heightPx} pixels.`);
        }
      }
      if (found.physical) {
        const p = found.physical;
        if (!acc.physical) acc.physical = p;
        else if (acc.physical.width !== p.width || acc.physical.height !== p.height || acc.physical.unit !== p.unit) {
          this.note(acc, `Notice also mentions ${p.width} x ${p.height} ${p.unit}.`);
        }
      }
      if (found.dpi !== undefined) {
        if (acc.dpi === undefined) acc.dpi = found.dpi;
        else if (acc.dpi !== found.dpi) this.note(acc, `Notice also mentions ${found.dpi} DPI.`);
      }
      for (const fmt of found.formats) if (!acc.formats.includes(fmt)) acc.formats.push(fmt);
      acc.background ??= found.background;
      acc.colorMode ??= found.colorMode;
      for (const n of found.notes) this.note(acc, n);
      if (acc.notes.some((n) => n.startsWith('Photo should be taken within'))) acc.notes = acc.notes.filter((n) => n !== 'Photo should be recent.');
      if (!this.order.includes(slot)) this.order.push(slot);
    }
  }

  private scalar(acc: Found, key: 'minKb' | 'maxKb', value: number, label: string, fmt: (n: number) => string) {
    if (acc[key] === undefined) acc[key] = value;
    else if (acc[key] !== value) this.note(acc, `Notice also mentions ${label} ${fmt(value)}.`);
  }

  private note(acc: Found, text: string) {
    if (text && !acc.notes.includes(text)) acc.notes.push(text);
  }

  get(slot: Slot) { return this.data.get(slot); }
}

function toImageRequirement(f: Found, kbUnit: KbUnit | undefined): ImageRequirement | undefined {
  const r: ImageRequirement = {};
  if (f.widthPx !== undefined && f.heightPx !== undefined) { r.widthPx = f.widthPx; r.heightPx = f.heightPx; }
  if (f.physical) r.physical = f.physical;
  if (f.minKb !== undefined) r.minKb = f.minKb;
  if (f.maxKb !== undefined) r.maxKb = f.maxKb;
  if (f.minKbExclusive) r.minKbExclusive = true;
  if (f.maxKbExclusive) r.maxKbExclusive = true;
  if ((f.minKb !== undefined || f.maxKb !== undefined) && kbUnit) r.kbUnit = kbUnit;
  if (f.formats.length) r.formats = f.formats;
  if (f.dpi !== undefined) r.dpi = f.dpi;
  if (f.background) r.background = f.background;
  if (f.colorMode) r.colorMode = f.colorMode;
  if (f.notes.length) {
    const suffix = ' (not stated as mandatory).';
    const dimensions = f.notes.filter((note) => note.startsWith('Preferred dimensions: ') && note.endsWith(suffix));
    if (dimensions.length > 1) {
      const values = dimensions.slice().sort().map((note) => note.slice('Preferred dimensions: '.length, -suffix.length));
      const choices = values.length === 2 ? values.join(' and ') : `${values.slice(0, 2).join(', ')}, and others`;
      r.notes = [`Preferred dimensions: conflicting suggestions (${choices}). Verify which applies in the official form.`, ...f.notes.filter((note) => !dimensions.includes(note))];
    } else r.notes = f.notes;
  }
  return Object.keys(r).length ? r : undefined;
}

function toDocumentRequirement(f: Found, kbUnit: KbUnit | undefined): DocumentRequirement | undefined {
  const r: DocumentRequirement = {};
  if (f.minKb !== undefined) r.minKb = f.minKb;
  if (f.maxKb !== undefined) r.maxKb = f.maxKb;
  if (f.minKbExclusive) r.minKbExclusive = true;
  if (f.maxKbExclusive) r.maxKbExclusive = true;
  if ((f.minKb !== undefined || f.maxKb !== undefined) && kbUnit) r.kbUnit = kbUnit;
  if (f.formats.length) r.formats = f.formats;
  const notes = f.notes.filter((n) => !/^(Use |Photo |Face |Name and date)/.test(n));
  if (notes.length) r.notes = notes;
  return Object.keys(r).length ? r : undefined;
}

const CONNECTOR_ONLY = /^[\s,&/:()-]*(?:(?:and|or|as well as|along with|with|plus|both|the|your|a|of|scanned|passport|size)[\s,&/:()-]*)*$/;
const FOR_END = /\b(?:for|of|on)\s+(?:the\s+|your\s+|a\s+|scanned\s+|passport[\s-]*size[d]?\s+)*$/;
const RULE_SIGNAL = /\d\s*(?:kb|mb|dpi|px|pixels?|cm|mm)\b|\d\s*x\s*\d|\b(?:jpe?g|png|pdf)\b/;

/** Reads a notice and returns only the rules it states. */
export function parseNotice(text: string): FormRequirements {
  const clean = normalize(String(text ?? ''));
  const whole = clean.toLowerCase();

  let kbUnit: KbUnit | undefined;
  if (/1\s*kb\s*(?:=|is|equals?)\s*1000\b|1\s*kb\s*=\s*1,000|1000\s*bytes\s*=\s*1\s*kb/.test(whole)) kbUnit = 1000;
  else if (/1\s*kb\s*(?:=|is|equals?)\s*1024\b|1,?024\s*bytes\s*=\s*1\s*kb/.test(whole)) kbUnit = 1024;

  const col = new Collector();
  let current: Slot[] = [];
  const recent: Slot[] = [];
  const touch = (slots: Slot[]) => {
    for (const s of slots) {
      if (s === 'other' || s === 'documents') continue;
      const i = recent.indexOf(s);
      if (i >= 0) recent.splice(i, 1);
      recent.push(s);
    }
  };
  let ctx = '';
  const flush = (slots: Slot[], buf: string, context = ctx || buf) => {
    if (!slots.length || !buf.trim()) return;
    col.apply(slots, extractFrom(buf, kbUnit ?? 1024, context));
  };

  const stripped = clean.replace(/\b1\s*kb\s*(?:=|is|equals?)\s*1,?0[02][04]\s*bytes?/gi, ' ');
  // Keep required on-portal capture apart from a separately uploaded file.
  const livePhoto = /\blive[\s-]+(?:photo(?:graph)?|picture|selfie)\b/;
  const mustCapture = /\b(?:must|required|mandatory|shall|need\s+to)\b/;
  // Active "requires" only counts when its object is the live photo/capture, not another upload nearby.
  const requireVerb = 'requir(?:e|es|ing)';
  const livePhotoTarget = `(?:(?:(?:(?:the|all)\\s+)?(?:candidates?|applicants?)|you|them)\\s+to\\s+)?(?:(?:take|capture)\\s+|(?:the\\s+)?(?:capture|taking)\\s+of\\s+)?(?:(?:a|the|your)\\s+)?${livePhoto.source}`;
  const requiresLivePhoto = new RegExp(`\\b${requireVerb}\\s+${livePhotoTarget}`);
  const nonMandatoryLivePhoto = new RegExp(`\\b(?:(?:not|never|no\\s+longer|doesn't|don't|didn't|may|might|can|could|sometimes|occasionally)\\s+${requireVerb}\\s+|${requireVerb}\\s+(?:no|not|neither)\\s+)${livePhotoTarget}`);
  const inPortal = /\b(?:capture|captured|capturing|take|taken|webcam|camera|qr\s*code|portal|application\s+form)\b/;
  const portalCaptureStep = /\b(?:application module|official (?:application|portal))\b.{0,90}\b(?:has been |is )designed to capture\s+(?:a\s+)?live[\s-]+(?:photo(?:graph)?|picture|selfie)\b/;
  const liveHeading = /^(?:\(?[a-z0-9ivx]+\)?[.)]?\s+)?live[\s-]+(?:photo(?:graph)?|picture|selfie)(?:\s+capture)?\s*:?\s*$/;
  let livePhotoCapture = false;
  for (const sentence of toSentences(stripped)) {
    if (liveHeading.test(sentence)) {
      current = ['other'];
      continue;
    }
    // A requirement about a different upload must not make an optional or prohibited camera step mandatory.
    // Lower-case OCR clauses like ". do not upload a photo" can remain attached after sentence splitting.
    const explicitLiveStep = sentence.split(/\b(?:but|whereas)\b|,\s*while\b|[.!?]\s+(?=(?:do\s+not|don't)\s+upload\b)/).some((clause) => {
      if (!livePhoto.test(clause)) return false;
      const negatedOrOptional = /\b(?:not|no longer)\s+(?:required|mandatory|needed)\b|\b(?:need\s+not|not\s+need\s+to|must\s+not|shall\s+not|do\s+not|don't|cannot)\b|\b(?:optional(?:ly)?|not compulsory)\b/.test(clause);
      return !negatedOrOptional && !nonMandatoryLivePhoto.test(clause) &&
        (((mustCapture.test(clause) || requiresLivePhoto.test(clause)) && inPortal.test(clause)) || portalCaptureStep.test(clause));
    });
    if (explicitLiveStep) {
      livePhotoCapture = true;
      // A live-only statement must not manufacture a file slot, even when capture instructions name a resolution.
      if (!findHits(sentence).some(({ slot }) => slot !== 'photo' && slot !== 'other')
          && !/\b(?:scanned|pre-existing|separate\s+file)\b/.test(sentence)) {
        current = ['other'];
        continue;
      }
    }
    ctx = sentence;
    const hits = findHits(sentence);

    if (!hits.length) {
      // "Both ... should be JPG": applies to the images just discussed.
      if (/^(?:both|all|each|these|the above|above)\b/.test(sentence) && recent.length) {
        const n = /^both\b/.test(sentence) ? 2 : 3;
        flush(recent.slice(-n), sentence);
      } else {
        flush(current, sentence);
      }
      continue;
    }

    let group: Slot[] = current;
    let groupFromSentence = false;
    let buf = sentence.slice(0, hits[0].start);
    let cursor = 0;
    let prevKw = '';

    const startGroup = (slot: Slot, bufText: string, first: boolean, withKw: string) => {
      // Rule text that comes BEFORE the keyword: "max 50 KB for photograph".
      if (FOR_END.test(bufText) && RULE_SIGNAL.test(bufText)) {
        const split = [...bufText.matchAll(/\b(?:and|while|whereas|but)\b|[,&]/g)].pop();
        let head = '';
        let tail = bufText;
        if (split && split.index !== undefined) {
          const h = bufText.slice(0, split.index);
          if (RULE_SIGNAL.test(h)) { head = h; tail = bufText.slice(split.index + split[0].length); }
        }
        flush(group, head);
        group = [slot];
        flush(group, tail);
        touch(group);
        groupFromSentence = true;
        return;
      }
      if (groupFromSentence && CONNECTOR_ONLY.test(bufText)) {
        if (!group.includes(slot)) group = [...group, slot];
        flush(group, withKw);
      } else {
        if (!first) flush(group, withKw);
        group = [slot];
        groupFromSentence = true;
        // Words before the first keyword ("Recent colour photograph") describe that keyword.
        if (first) flush(group, withKw);
      }
      touch(group);
    };

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      if (i > 0) buf = sentence.slice(cursor, hit.start);
      const kwText = sentence.slice(hit.start, hit.end);
      // For the first keyword the text before it describes it; later, the text between keywords
      // (and the previous keyword itself) belongs to the previous group.
      const withKw = i === 0 ? `${buf} ${kwText}` : `${prevKw} ${buf}`;
      startGroup(hit.slot, buf, i === 0, withKw);
      prevKw = kwText;
      buf = '';
      cursor = hit.end;
    }
    buf = sentence.slice(cursor);
    flush(group, `${prevKw} ${buf}`);
    current = group;
  }

  const req: FormRequirements = { source: 'notice-parser', title: 'From your pasted notice', ...(livePhotoCapture ? { livePhotoCapture: true } : {}) };
  for (const slot of ['photo', 'signature', 'thumb'] as const) {
    const f = col.get(slot);
    const r = f && toImageRequirement(f, kbUnit);
    if (r) req[slot] = r;
  }
  const docs = col.get('documents');
  const dr = docs && toDocumentRequirement(docs, kbUnit);
  if (dr) req.documents = dr;
  return req;
}
