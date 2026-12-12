'use client';

import React, { useEffect, useState } from 'react';
import type { DocumentRequirement, ImageRequirement } from '@/lib/requirements/types';

type Rule = ImageRequirement | DocumentRequirement;

interface RuleEditorProps {
  id: string;
  rule: Rule;
  /** Pixel size fields; documents have none. */
  showPixels: boolean;
  /** Background choice; only the photo has one. */
  showBackground?: boolean;
  onChange: (rule: Rule) => void;
}

const parse = (value: string): number | undefined => {
  if (!value.trim()) return undefined;
  const n = Number(value);
  return /^(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) && Number.isFinite(n) && n > 0 ? n : NaN;
};

function NumberField({ id, label, value, decimal, onValue }: {
  id: string; label: string; value: number | undefined; decimal?: boolean; onValue: (value: number | undefined) => void;
}) {
  // Keep the text being typed (such as "1.") separate from the number it stands for.
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    setDraft((current) => (Object.is(parse(current), value) ? current : value === undefined ? '' : String(value)));
  }, [value]);
  return (
    <label className="editor-field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        className="tool-input"
        inputMode={decimal ? 'decimal' : 'numeric'}
        placeholder="none"
        value={draft}
        aria-invalid={value !== undefined && (!Number.isFinite(value) || (!decimal && !Number.isInteger(value)))}
        onChange={(event) => {
          setDraft(event.target.value);
          onValue(parse(event.target.value));
        }}
      />
    </label>
  );
}

/** Compact fields for one rule: pixel size, KB range and background. Empty means "no rule". */
export function RuleEditor({ id, rule, showPixels, showBackground, onChange }: RuleEditorProps) {
  const image = rule as ImageRequirement;
  const set = (patch: Partial<ImageRequirement>) => onChange({ ...rule, ...patch });

  return (
    <div className="kit-rule-fields" data-strict-bounds={rule.minKbExclusive || rule.maxKbExclusive || undefined}>
      {showPixels && <NumberField id={`${id}-w`} label="Width (px)" value={image.widthPx} onValue={(v) => set({ widthPx: v })} />}
      {showPixels && <NumberField id={`${id}-h`} label="Height (px)" value={image.heightPx} onValue={(v) => set({ heightPx: v })} />}
      <NumberField id={`${id}-min`} label="Smallest file (KB)" decimal value={rule.minKb} onValue={(v) => set({ minKb: v, ...(v === undefined ? { minKbExclusive: undefined } : {}) })} />
      <NumberField id={`${id}-max`} label="Largest file (KB)" decimal value={rule.maxKb} onValue={(v) => set({ maxKb: v, ...(v === undefined ? { maxKbExclusive: undefined } : {}) })} />
      {(rule.minKb !== undefined || rule.maxKb !== undefined) && (
        <label className="editor-field">
          <span>Bytes per KB</span>
          <select className="tool-select" value={rule.kbUnit ?? ''} onChange={e => set({ kbUnit: e.target.value === '1000' ? 1000 : e.target.value === '1024' ? 1024 : undefined })}>
            <option value="">Unknown</option>
            <option value="1000">1,000 bytes</option>
            <option value="1024">1,024 bytes</option>
          </select>
        </label>
      )}
      {rule.minKb !== undefined && <label className="editor-check"><input type="checkbox" checked={Boolean(rule.minKbExclusive)}
        onChange={(e) => set({ minKbExclusive: e.target.checked || undefined })} /> Strictly greater than smallest size</label>}
      {rule.maxKb !== undefined && <label className="editor-check"><input type="checkbox" checked={Boolean(rule.maxKbExclusive)}
        onChange={(e) => set({ maxKbExclusive: e.target.checked || undefined })} /> Strictly less than largest size</label>}
      {showBackground && (
        <label className="editor-field" htmlFor={`${id}-bg`}>
          <span>Background</span>
          <select id={`${id}-bg`} className="tool-select" value={image.background === 'light' ? 'light' : 'white'} onChange={(e) => set({ background: e.target.value as ImageRequirement['background'] })}>
            <option value="white">Plain white</option>
            <option value="light">Plain light grey</option>
          </select>
        </label>
      )}
    </div>
  );
}
