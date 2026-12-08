'use client';

import { sizeRuleText } from '@/lib/requirements/types';
import React from 'react';
import Link from 'next/link';
import { Camera, FileText, Fingerprint, PenLine, Trash2 } from 'lucide-react';
import { KB_COMPRESSOR_PATH } from '@/data/site';
import { PDF_COMPRESSOR_PATH } from '@/lib/requirements/types';
import type { DocumentRequirement, FormRequirements, ImageFormat, ImageRequirement, PhysicalSize } from '@/lib/requirements/types';
import { FIELD_LABELS, SLOT_LABELS, fieldText, type Agreement, type FieldKey, type SlotKey } from '@/lib/notice/compare';

export interface ResultsProps {
  req: FormRequirements;
  onChange: (next: FormRequirements, editedKey: string) => void;
  /** Field-by-field comparison with the second reader (AI mode only). */
  agreement: Map<string, Agreement> | null;
  /** Fields the user changed by hand. */
  edited: Set<string>;
  aiUsed: boolean;
}

const SLOT_ICONS: Record<SlotKey, React.ReactNode> = {
  photo: <Camera size={18} aria-hidden="true" />,
  signature: <PenLine size={18} aria-hidden="true" />,
  thumb: <Fingerprint size={18} aria-hidden="true" />,
  documents: <FileText size={18} aria-hidden="true" />,
};

const SLOT_HELP: Record<SlotKey, string> = {
  photo: 'Your passport-size photograph',
  signature: 'Your handwritten signature',
  thumb: 'Left thumb impression (fingerprint)',
  documents: 'Certificates and other scanned papers',
};

function toNumber(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function Hint({ id, agreement, edited, present, aiUsed }: {
  id: string; agreement: Map<string, Agreement> | null; edited: Set<string>; present: boolean; aiUsed: boolean;
}) {
  if (edited.has(id)) return <span className="nr-hint nr-hint--edit">Edited by you</span>;
  if (!present) return <span className="nr-hint nr-hint--none">Not found</span>;
  const a = agreement?.get(id);
  if (!aiUsed || !a) return <span className="nr-hint">From the notice text</span>;
  switch (a.kind) {
    case 'agree': return <span className="nr-hint nr-hint--ok">Both readers agree</span>;
    case 'differ': return <span className="nr-hint nr-hint--warn">Check: other reader found {a.other}</span>;
    case 'only-first': return <span className="nr-hint nr-hint--warn">Found by AI only. Check it.</span>;
    case 'only-second': return <span className="nr-hint nr-hint--warn">Found by the browser reader only. Check it.</span>;
  }
}

function Row({ id, label, htmlFor, children, hint }: { id: string; label: string; htmlFor?: string; children: React.ReactNode; hint: React.ReactNode }) {
  return (
    <div className="nr-row" data-field={id}>
      <label className="nr-row__label" htmlFor={htmlFor}>{label}</label>
      <div className="nr-row__value">{children}</div>
      <div className="nr-row__hint">{hint}</div>
    </div>
  );
}

const FORMAT_OPTIONS: Array<{ value: ImageFormat; label: string }> = [
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'pdf', label: 'PDF' },
];

function NotesList({ notes, onRemove }: { notes: string[] | undefined; onRemove: (index: number) => void }) {
  if (!notes?.length) return null;
  return (
    <div className="nr-notes">
      <span className="nr-notes__title">Other rules in the notice (we cannot apply these automatically)</span>
      <ul>
        {notes.map((note, i) => (
          <li key={note}>
            <span>{note}</span>
            <button type="button" className="nr-icon-btn" aria-label={`Remove note: ${note}`} onClick={() => onRemove(i)}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SlotCard({ slot, req, onChange, agreement, edited, aiUsed, editing, onToggleEdit }: ResultsProps & { slot: SlotKey; editing: boolean; onToggleEdit: () => void }) {
  const isDoc = slot === 'documents';
  const value = (req[slot] ?? {}) as ImageRequirement & DocumentRequirement;
  const uid = React.useId();
  const found = slotFound(slot, req);

  const update = (patch: Partial<ImageRequirement & DocumentRequirement>, field: string) => {
    const merged = { ...value, ...patch } as Record<string, unknown>;
    for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
    const next: FormRequirements = { ...req };
    if (Object.keys(merged).length) (next as unknown as Record<string, unknown>)[slot] = merged;
    else delete (next as unknown as Record<string, unknown>)[slot];
    onChange(next, `${slot}.${field}`);
  };

  const hint = (field: FieldKey, present: boolean) => (
    <Hint id={`${slot}.${field}`} agreement={agreement} edited={edited} present={present} aiUsed={aiUsed} />
  );

  const phys = value.physical;
  const setPhysical = (patch: Partial<PhysicalSize>) => {
    const next = { width: phys?.width ?? 0, height: phys?.height ?? 0, unit: phys?.unit ?? 'cm', ...patch };
    // A half-typed size is kept while editing; it is dropped when the kit is built unless both numbers exist.
    update({ physical: next.width > 0 || next.height > 0 ? next : undefined }, 'physical');
  };

  const toggleFormat = (fmt: ImageFormat) => {
    const current = value.formats ?? [];
    const next = current.includes(fmt) ? current.filter((f) => f !== fmt) : [...current, fmt];
    update({ formats: next.length ? next : undefined }, 'formats');
  };

  return (
    <section className={`nr-card ${found ? '' : 'is-empty'}`} aria-labelledby={`${uid}-title`}>
      <header className="nr-card__head">
        <span className="nr-card__icon">{SLOT_ICONS[slot]}</span>
        <div>
          <h3 id={`${uid}-title`}>{SLOT_LABELS[slot]}</h3>
          <p>{SLOT_HELP[slot]}</p>
        </div>
        <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" aria-expanded={editing}
          aria-label={`${editing ? 'Done editing' : 'Edit'} ${SLOT_LABELS[slot]}`} onClick={onToggleEdit}>
          {editing ? 'Done' : 'Edit'}
        </button>
      </header>

      {!editing && (
        <ul className="nr-summary" aria-label={`${SLOT_LABELS[slot]} rules`}>
          {summaryChips(slot, req, agreement).map((c) => (
            <li key={c.key} className={c.warn ? 'is-warn' : ''} title={c.warn}>{c.text}{c.warn ? ' (check)' : ''}</li>
          ))}
          {!found && <li className="is-none">Nothing set yet</li>}
        </ul>
      )}

      {editing && <div className="nr-rows">
        <Row id="size" label="File size (KB)" htmlFor={`${uid}-min`} hint={null}>
          <div className="nr-pair">
            <input id={`${uid}-min`} className="tool-input" type="number" inputMode="decimal" min={0} step="any" placeholder="Smallest"
              aria-label={`${SLOT_LABELS[slot]}: smallest file size in KB`}
              value={value.minKb ?? ''} onChange={(e) => update({ minKb: toNumber(e.target.value), ...(e.target.value.trim() ? {} : { minKbExclusive: undefined }) }, 'minKb')} />
            <span aria-hidden="true">to</span>
            <input id={`${uid}-max`} className="tool-input" type="number" inputMode="decimal" min={0} step="any" placeholder="Largest"
              aria-label={`${SLOT_LABELS[slot]}: largest file size in KB`}
              value={value.maxKb ?? ''} onChange={(e) => update({ maxKb: toNumber(e.target.value), ...(e.target.value.trim() ? {} : { maxKbExclusive: undefined }) }, 'maxKb')} />
            <span className="nr-unit">KB</span>
          </div>
          <div className="nr-hints">
            {value.minKb !== undefined && <label className="editor-check"><input type="checkbox" checked={Boolean(value.minKbExclusive)}
              onChange={(event) => update({ minKbExclusive: event.target.checked || undefined }, 'minKb')} /> Strictly greater than the smallest size</label>}
            {value.maxKb !== undefined && <label className="editor-check"><input type="checkbox" checked={Boolean(value.maxKbExclusive)}
              onChange={(event) => update({ maxKbExclusive: event.target.checked || undefined }, 'maxKb')} /> Strictly less than the largest size</label>}
            {hint(value.minKb !== undefined && !edited.has(`${slot}.maxKb`) ? 'minKb' : 'maxKb', value.minKb !== undefined || value.maxKb !== undefined)}
          </div>
        </Row>

        {!isDoc && (
          <>
            <Row id="pixels" label="Size in pixels" htmlFor={`${uid}-w`} hint={hint('pixels', value.widthPx !== undefined && value.heightPx !== undefined)}>
              <div className="nr-pair">
                <input id={`${uid}-w`} className="tool-input" type="number" inputMode="numeric" min={0} placeholder="Width"
                  aria-label={`${SLOT_LABELS[slot]}: width in pixels`}
                  value={value.widthPx ?? ''} onChange={(e) => update({ widthPx: toNumber(e.target.value), heightPx: value.heightPx }, 'pixels')} />
                <span aria-hidden="true">x</span>
                <input className="tool-input" type="number" inputMode="numeric" min={0} placeholder="Height"
                  aria-label={`${SLOT_LABELS[slot]}: height in pixels`}
                  value={value.heightPx ?? ''} onChange={(e) => update({ heightPx: toNumber(e.target.value), widthPx: value.widthPx }, 'pixels')} />
                <span className="nr-unit">px</span>
              </div>
            </Row>

            <Row id="physical" label="Printed size" htmlFor={`${uid}-pw`} hint={hint('physical', Boolean(phys && phys.width > 0 && phys.height > 0))}>
              <div className="nr-pair">
                <input id={`${uid}-pw`} className="tool-input" type="number" inputMode="decimal" min={0} step="any" placeholder="Width"
                  aria-label={`${SLOT_LABELS[slot]}: printed width`}
                  value={phys?.width || ''} onChange={(e) => setPhysical({ width: toNumber(e.target.value) ?? 0 })} />
                <span aria-hidden="true">x</span>
                <input className="tool-input" type="number" inputMode="decimal" min={0} step="any" placeholder="Height"
                  aria-label={`${SLOT_LABELS[slot]}: printed height`}
                  value={phys?.height || ''} onChange={(e) => setPhysical({ height: toNumber(e.target.value) ?? 0 })} />
                <select className="tool-select nr-select" aria-label={`${SLOT_LABELS[slot]}: printed size unit`}
                  value={phys?.unit ?? 'cm'} onChange={(e) => setPhysical({ unit: e.target.value as PhysicalSize['unit'] })}>
                  <option value="cm">cm</option>
                  <option value="mm">mm</option>
                  <option value="in">inch</option>
                </select>
              </div>
            </Row>
          </>
        )}

        <Row id="formats" label="File type" hint={hint('formats', Boolean(value.formats?.length))}>
          <div className="editor-chips" role="group" aria-label={`${SLOT_LABELS[slot]}: allowed file types`}>
            {FORMAT_OPTIONS.filter((o) => !isDoc || o.value !== 'png').map((o) => (
              <button key={o.value} type="button" className={`tool-chip ${value.formats?.includes(o.value) ? 'is-active' : ''}`}
                aria-pressed={Boolean(value.formats?.includes(o.value))} onClick={() => toggleFormat(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
        </Row>

        {!isDoc && (
          <>
            <Row id="dpi" label="Resolution (DPI)" htmlFor={`${uid}-dpi`} hint={hint('dpi', value.dpi !== undefined)}>
              <input id={`${uid}-dpi`} className="tool-input nr-narrow" type="number" inputMode="numeric" min={0} placeholder="Not stated"
                value={value.dpi ?? ''} onChange={(e) => update({ dpi: toNumber(e.target.value) }, 'dpi')} />
            </Row>
            <Row id="background" label="Background" htmlFor={`${uid}-bg`} hint={hint('background', value.background !== undefined)}>
              <select id={`${uid}-bg`} className="tool-select nr-select" value={value.background ?? ''}
                onChange={(e) => update({ background: (e.target.value || undefined) as ImageRequirement['background'] }, 'background')}>
                <option value="">Not stated</option>
                <option value="white">White</option>
                <option value="light">Light colour</option>
                <option value="any">Any</option>
              </select>
            </Row>
            <Row id="colorMode" label="Colour" htmlFor={`${uid}-color`} hint={hint('colorMode', value.colorMode !== undefined)}>
              <select id={`${uid}-color`} className="tool-select nr-select" value={value.colorMode ?? ''}
                onChange={(e) => update({ colorMode: (e.target.value || undefined) as ImageRequirement['colorMode'] }, 'colorMode')}>
                <option value="">Not stated</option>
                <option value="color">Colour photo</option>
                <option value="grayscale">Black and white</option>
                <option value="any">Any</option>
              </select>
            </Row>
          </>
        )}
      </div>}

      <NotesList notes={value.notes} onRemove={(index) => {
        const rest = (value.notes ?? []).filter((_, i) => i !== index);
        update({ notes: rest.length ? rest : undefined }, 'notes');
      }} />

      <div className="nr-card__links">
        {(value.minKbExclusive || value.maxKbExclusive) && <p className="editor-hint">Use the Application Kit below to keep the strict size limit.</p>}
        {slot !== 'documents' && !value.minKbExclusive && !value.maxKbExclusive && (
          <Link className="link" href={KB_COMPRESSOR_PATH}>
            Open Compress to KB{value.maxKb !== undefined ? ` (aim for ${value.maxKb} KB)` : ''}
          </Link>
        )}
        {slot === 'documents' && !value.minKbExclusive && !value.maxKbExclusive && (
          <Link
            className="link"
            href={value.maxKb !== undefined
              ? `${PDF_COMPRESSOR_PATH}?kb=${value.maxKb}${value.kbUnit === 1000 ? '&unit=1000' : ''}`
              : PDF_COMPRESSOR_PATH}
          >
            Compress a PDF{value.maxKb !== undefined ? ` to ${value.maxKb} KB` : ''}
          </Link>
        )}
      </div>
    </section>
  );
}

const ALL_SLOTS: SlotKey[] = ['photo', 'signature', 'thumb', 'documents'];
const SUMMARY_FIELDS: FieldKey[] = ['pixels', 'physical', 'dpi', 'formats', 'background', 'colorMode'];

function slotFound(slot: SlotKey, req: FormRequirements) {
  return (slot === 'documents' ? ['minKb', 'maxKb', 'formats'] as FieldKey[] : ['minKb', 'maxKb', 'pixels', 'physical', 'dpi', 'formats', 'background', 'colorMode'] as FieldKey[])
    .some((f) => fieldText(slot, f, req) !== undefined);
}

/** Short readable pieces such as "20-50 KB", "200 x 230 px", "JPG". */
function summaryChips(slot: SlotKey, req: FormRequirements, agreement: Map<string, Agreement> | null) {
  const warnFor = (field: FieldKey) => {
    const a = agreement?.get(`${slot}.${field}`);
    if (!a || a.kind === 'agree') return undefined;
    return a.kind === 'differ' ? `The other reader found ${a.other}` : 'Only one reader found this';
  };
  const chips: Array<{ key: string; text: string; warn?: string }> = [];
  const min = fieldText(slot, 'minKb', req);
  const max = fieldText(slot, 'maxKb', req);
  const r = req[slot];
  if (r && (r.minKbExclusive || r.maxKbExclusive)) chips.push({ key: 'kb', text: sizeRuleText(r), warn: warnFor('minKb') ?? warnFor('maxKb') });
  else if (r?.minKb !== undefined && r.maxKb !== undefined) chips.push({ key: 'kb', text: `${r.minKb}-${r.maxKb} KB`, warn: warnFor('minKb') ?? warnFor('maxKb') });
  else if (max) chips.push({ key: 'kb', text: `Up to ${max}`, warn: warnFor('maxKb') });
  else if (min) chips.push({ key: 'kb', text: `At least ${min}`, warn: warnFor('minKb') });
  for (const field of SUMMARY_FIELDS) {
    if (slot === 'documents' && field !== 'formats') continue;
    const text = fieldText(slot, field, req);
    if (text) chips.push({ key: field, text: field === 'background' ? `${text} background` : text, warn: warnFor(field) });
  }
  return chips;
}

export function NoticeCards(props: ResultsProps) {
  const [open, setOpen] = React.useState<Set<SlotKey>>(new Set());
  const [added, setAdded] = React.useState<Set<SlotKey>>(new Set());
  const toggle = (slot: SlotKey) => setOpen((prev) => { const n = new Set(prev); if (n.has(slot)) n.delete(slot); else n.add(slot); return n; });
  const visible = ALL_SLOTS.filter((s) => slotFound(s, props.req) || added.has(s));
  const missing = ALL_SLOTS.filter((s) => !visible.includes(s));
  return (
    <div className="nr-cards-wrap">
      <div className="nr-cards">
        {visible.map((slot) => (
          <SlotCard key={slot} slot={slot} {...props} editing={open.has(slot)} onToggleEdit={() => toggle(slot)} />
        ))}
      </div>
      {missing.length > 0 && (
        <p className="nr-missing">
          Not in the notice: {missing.map((slot, i) => (
            <React.Fragment key={slot}>
              {i > 0 && ', '}{SLOT_LABELS[slot]} (<button type="button" className="nr-linkbtn" aria-label={`Add rules for ${SLOT_LABELS[slot]}`}
                onClick={() => { setAdded((p) => new Set(p).add(slot)); setOpen((p) => new Set(p).add(slot)); }}>add rules</button>)
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
