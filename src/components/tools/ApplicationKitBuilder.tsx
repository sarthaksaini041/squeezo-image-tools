'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Archive, CheckCircle2, Download, FileText, Fingerprint, Loader2,
  PenLine, Plus, RefreshCw, RotateCcw, Search, Settings2, Trash2, UserRound,
} from 'lucide-react';
import { PASSPORT_PRESETS } from '@/data/passport-presets';
import { formatBytes, triggerBlobDownload } from '@/lib/image-engine/download';
import { trackEvent } from '@/lib/analytics';
import { targetFromRequirement } from '@/lib/photo-check/target';
import type { CropAdjust } from '@/lib/photo-check/geometry';
import { DEFAULT_SIGNATURE_INK, DEFAULT_THUMB_INK, type InkOptions } from '@/lib/kit/ink-defaults';
import type { PhotoSession, SlotOutput } from '@/lib/kit/process';
import { downloadFilesAsZip, prepareInkSource, preparePhoto, processDocument, renderInk, renderPhoto } from '@/lib/kit/lazy';
import {
  KIT_PRESETS, describeRule, emptyManualRequirements, findKitPreset, groupKitPresets, kitFilename, requiredSlots,
  sanitizeRequirements, searchKitPresets, type KitPreset,
} from '@/lib/kit/presets';
import {
  loadRequirements, NOTICE_READER_PATH, type DocumentRequirement, type FormRequirements, type ImageRequirement, type RequirementSlot,
} from '@/lib/requirements/types';
import { filenameProblem, ruleProblem } from '@/lib/kit/validation';
import { RuleEditor } from './kit/RuleEditor';
import { PickFileButton } from './photo-check/PickFileButton';

type Mode = 'preset' | 'notice' | 'manual';
type Step = 1 | 2 | 3;

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif';
const DOC_ACCEPT = `${IMAGE_ACCEPT},application/pdf,.pdf`;

const SLOT_INFO: Record<RequirementSlot, { title: string; icon: React.ReactNode; capture: 'user' | 'environment'; hint: string; noun: string }> = {
  photo: { title: 'Photo', noun: 'photo', icon: <UserRound size={20} aria-hidden="true" />, capture: 'user', hint: 'A clear photo of your face in daylight, in front of a plain wall.' },
  signature: { title: 'Signature', noun: 'signature', icon: <PenLine size={20} aria-hidden="true" />, capture: 'environment', hint: 'Sign with a dark pen on plain white paper and photograph it in daylight.' },
  thumb: { title: 'Left thumb impression', noun: 'thumb impression', icon: <Fingerprint size={20} aria-hidden="true" />, capture: 'environment', hint: 'Press your left thumb on a stamp pad, then on plain white paper. Photograph it in daylight.' },
};

interface ImageSlotState {
  status: 'empty' | 'working' | 'done' | 'error';
  busy?: string;
  fileName?: string;
  error?: string;
  output?: SlotOutput;
  url?: string;
  photo?: { session: PhotoSession; adjust: CropAdjust; makeBg: boolean; backgroundOk: boolean };
  ink?: { canvas: HTMLCanvasElement; opts: InkOptions; assumedSize: boolean };
}

interface DocState {
  id: number;
  file: File;
  fileName: string;
  status: 'working' | 'done' | 'error';
  progress: number;
  output?: SlotOutput;
  error?: string;
}

const EMPTY_SLOT: ImageSlotState = { status: 'empty' };
const NO_ADJUST: CropAdjust = { zoom: 1, dx: 0, dy: 0 };
let nextDocId = 1;

const ruleKey = (rule: unknown) => JSON.stringify(rule ?? null);

export function ApplicationKitBuilder() {
  const [step, setStep] = useState<Step>(1);
  const [mode, setMode] = useState<Mode>('preset');
  const [req, setReq] = useState<FormRequirements | null>(null);
  const [presetId, setPresetId] = useState<string | undefined>();
  const [notice, setNotice] = useState<FormRequirements | null>(null);
  const [wantedNotice, setWantedNotice] = useState(false);
  const [query, setQuery] = useState('');
  const [slots, setSlots] = useState<Record<RequirementSlot, ImageSlotState>>({ photo: EMPTY_SLOT, signature: EMPTY_SLOT, thumb: EMPTY_SLOT });
  const [docs, setDocs] = useState<DocState[]>([]);
  const [adjustOpen, setAdjustOpen] = useState<RequirementSlot | null>(null);
  const [zipping, setZipping] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const runs = useRef<Record<RequirementSlot, number>>({ photo: 0, signature: 0, thumb: 0 });
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const [names, setNames] = useState<Record<string, string>>({});
  const [pendingAdjust, setPendingAdjust] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);

  // Notice rules, saved by the Notice Reader in this tab.
  useEffect(() => {
    const saved = loadRequirements();
    const wanted = new URLSearchParams(window.location.search).get('from') === 'notice';
    setWantedNotice(wanted);
    if (saved) {
      const clean = sanitizeRequirements(saved);
      setNotice(clean);
      if (wanted) {
        setMode('notice');
        setReq(clean);
      }
    } else if (wanted) {
      setMode('notice');
    }
  }, []);

  useEffect(() => () => {
    for (const slot of ['photo', 'signature', 'thumb'] as const) runs.current[slot]++;
    for (const slot of Object.values(slotsRef.current)) if (slot.url) URL.revokeObjectURL(slot.url);
  }, []);

  const passport = presetId ? PASSPORT_PRESETS.find((p) => p.id === findKitPreset(presetId)?.passportId) : undefined;
  const photoRuleKey = ruleKey(req?.photo);
  const photoTarget = useMemo(
    () => (req?.photo ? targetFromRequirement(req.photo, req.title ?? 'Photo', passport).target : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photoRuleKey, req?.title, passport?.id],
  );
  const photoTargetRef = useRef(photoTarget);
  photoTargetRef.current = photoTarget;
  const reqRef = useRef(req);
  reqRef.current = req;

  const patchSlot = useCallback((slot: RequirementSlot, patch: Partial<ImageSlotState> | ((s: ImageSlotState) => ImageSlotState)) => {
    setSlots((all) => ({ ...all, [slot]: typeof patch === 'function' ? patch(all[slot]) : { ...all[slot], ...patch } }));
  }, []);

  const setOutput = useCallback((slot: RequirementSlot, output: SlotOutput, extra: Partial<ImageSlotState>) => {
    const url = URL.createObjectURL(output.blob);
    setSlots((all) => {
      if (all[slot].url) URL.revokeObjectURL(all[slot].url as string);
      return { ...all, [slot]: { ...all[slot], status: 'done', busy: undefined, error: undefined, output, url, ...extra } };
    });
  }, []);

  // ---------------------------------------------------------------- photo
  const renderPhotoSlot = useCallback(async (id: number, session: PhotoSession, adjust: CropAdjust, makeBg: boolean, fileName?: string) => {
    const target = photoTargetRef.current;
    if (!target) return;
    patchSlot('photo', { status: 'working', busy: makeBg ? 'Making the background plain…' : 'Fitting your photo…', fileName: fileName ?? slotsRef.current.photo.fileName });
    try {
      const render = await renderPhoto(session, target, {
        adjust, makeBackground: makeBg,
        onStatus: (message) => { if (runs.current.photo === id) patchSlot('photo', { busy: message }); },
      });
      if (runs.current.photo !== id) return;
      const backgroundOk = render.checks.find((c) => c.id === 'background')?.status !== 'fail' && render.checks.find((c) => c.id === 'background')?.status !== 'warn';
      setOutput('photo', render, { photo: { session, adjust, makeBg, backgroundOk } });
    } catch (reason) {
      if (runs.current.photo === id) patchSlot('photo', { status: 'error', busy: undefined, error: reason instanceof Error ? reason.message : 'This photo could not be processed.' });
    }
  }, [patchSlot, setOutput]);

  const addPhoto = useCallback(async (file: File) => {
    const target = photoTargetRef.current;
    if (!target) return;
    const id = ++runs.current.photo;
    patchSlot('photo', { status: 'working', busy: 'Opening your photo…', fileName: file.name, error: undefined });
    try {
      const session = await preparePhoto(file, target, (message) => { if (runs.current.photo === id) patchSlot('photo', { busy: message }); });
      if (runs.current.photo !== id) return;
      await renderPhotoSlot(id, session, NO_ADJUST, false, file.name);
      trackEvent({ name: 'files_added', tool: 'application-kit', count: 1 });
    } catch (reason) {
      if (runs.current.photo === id) patchSlot('photo', { status: 'error', busy: undefined, error: reason instanceof Error ? reason.message : 'This photo could not be read.' });
    }
  }, [patchSlot, renderPhotoSlot]);

  // ---------------------------------------------------------------- signature and thumb
  const renderInkSlot = useCallback(async (id: number, slot: 'signature' | 'thumb', canvas: HTMLCanvasElement, opts: InkOptions, fileName?: string) => {
    patchSlot(slot, { status: 'working', busy: 'Cleaning up the page…', fileName: fileName ?? slotsRef.current[slot].fileName });
    try {
      const result = await renderInk(canvas, reqRef.current?.[slot], slot, opts);
      if (runs.current[slot] !== id) return;
      setOutput(slot, result, { ink: { canvas, opts, assumedSize: result.assumedSize } });
    } catch (reason) {
      if (runs.current[slot] === id) patchSlot(slot, { status: 'error', busy: undefined, error: reason instanceof Error ? reason.message : 'This file could not be processed.' });
    }
  }, [patchSlot, setOutput]);

  const addInk = useCallback(async (slot: 'signature' | 'thumb', file: File) => {
    const id = ++runs.current[slot];
    patchSlot(slot, { status: 'working', busy: 'Opening your picture…', fileName: file.name, error: undefined });
    try {
      const canvas = await prepareInkSource(file);
      if (runs.current[slot] !== id) return;
      await renderInkSlot(id, slot, canvas, slot === 'thumb' ? DEFAULT_THUMB_INK : DEFAULT_SIGNATURE_INK, file.name);
      trackEvent({ name: 'files_added', tool: 'application-kit', count: 1 });
    } catch (reason) {
      if (runs.current[slot] === id) patchSlot(slot, { status: 'error', busy: undefined, error: reason instanceof Error ? reason.message : 'This picture could not be read.' });
    }
  }, [patchSlot, renderInkSlot]);

  const addToSlot = (slot: RequirementSlot, files: File[]) => {
    if (ruleProblem(slot, req?.[slot])) return;
    const file = files[0];
    if (!file) return;
    if (slot === 'photo') void addPhoto(file);
    else void addInk(slot, file);
  };

  const removeSlot = (slot: RequirementSlot) => {
    runs.current[slot]++;
    setSlots((all) => {
      if (all[slot].url) URL.revokeObjectURL(all[slot].url as string);
      return { ...all, [slot]: EMPTY_SLOT };
    });
    setAdjustOpen((open) => (open === slot ? null : open));
  };

  // Changing a rule re-fits the files that are already added.
  const ruleKeys = { photo: ruleKey(photoTarget), signature: ruleKey(req?.signature), thumb: ruleKey(req?.thumb) };
  const lastKeys = useRef(ruleKeys);
  useEffect(() => {
    const previous = lastKeys.current;
    const changed = (['photo','signature','thumb'] as const).filter(slot => previous[slot] !== ruleKeys[slot]);
    for (const slot of changed) {
      if (!req?.[slot]) removeSlot(slot);
      else if (slotsRef.current[slot].output) {
        runs.current[slot]++;
        patchSlot(slot, { status: 'working', busy: 'Updating file…', output: undefined });
      }
    }
    const timer = window.setTimeout(() => {
      lastKeys.current = ruleKeys;
      const current = slotsRef.current;
      if (previous.photo !== ruleKeys.photo && current.photo.photo && photoTargetRef.current && !ruleProblem('photo', req?.photo)) {
        const id = ++runs.current.photo;
        void renderPhotoSlot(id, current.photo.photo.session, current.photo.photo.adjust, current.photo.photo.makeBg);
      }
      for (const slot of ['signature', 'thumb'] as const) {
        const ink = current[slot].ink;
        if (previous[slot] !== ruleKeys[slot] && ink && req?.[slot] && !ruleProblem(slot, req?.[slot])) void renderInkSlot(++runs.current[slot], slot, ink.canvas, ink.opts);
      }
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleKeys.photo, ruleKeys.signature, ruleKeys.thumb]);

  const adjustPhoto = (patch: Partial<{ adjust: CropAdjust; makeBg: boolean }>) => {
    const photo = slotsRef.current.photo.photo;
    if (!photo) return;
    const next = { adjust: patch.adjust ?? photo.adjust, makeBg: patch.makeBg ?? photo.makeBg };
    patchSlot('photo', (s) => (s.photo ? { ...s, photo: { ...s.photo, ...next } } : s));
    const id = ++runs.current.photo;
    setPendingAdjust(n => n + 1);
    window.setTimeout(() => { setPendingAdjust(n => n - 1); if (runs.current.photo === id) void renderPhotoSlot(id, photo.session, next.adjust, next.makeBg); }, patch.makeBg !== undefined ? 0 : 300);
  };

  const adjustInk = (slot: 'signature' | 'thumb', opts: InkOptions) => {
    const ink = slotsRef.current[slot].ink;
    if (!ink) return;
    patchSlot(slot, (s) => (s.ink ? { ...s, ink: { ...s.ink, opts } } : s));
    const id = ++runs.current[slot];
    setPendingAdjust(n => n + 1);
    window.setTimeout(() => { setPendingAdjust(n => n - 1); if (runs.current[slot] === id) void renderInkSlot(id, slot, ink.canvas, opts); }, 300);
  };

  // ---------------------------------------------------------------- documents
  const addDocuments = (files: File[]) => {
    const added = files.map((file): DocState => ({ id: nextDocId++, file, fileName: file.name, status: 'working', progress: 0 }));
    setDocs(all => [...all, ...added]);
    trackEvent({ name: 'files_added', tool: 'application-kit', count: files.length });
  };

  // Keep the originals in memory for rule changes. Only one PDF decoder runs at a time.
  const documentRules = ruleKey(req?.documents);
  const previousRules = useRef(documentRules);
  useEffect(() => {
    if (previousRules.current === documentRules) return;
    previousRules.current = documentRules;
    setDocs(all => all.map(d => ({ ...d, output: undefined, error: undefined, progress: 0, status: 'working' })));
  }, [documentRules]);

  const nextDocument = docs.find(d => d.status === 'working');
  useEffect(() => {
    if (!nextDocument || ruleProblem('documents', reqRef.current?.documents)) return;
    let active = true;
    const update = (patch: Partial<DocState>) => {
      if (active) setDocs(all => all.map(d => d.id === nextDocument.id ? { ...d, ...patch } : d));
    };
    const timer = window.setTimeout(async () => {
      try {
        const output = await processDocument(nextDocument.file, reqRef.current?.documents, progress => update({ progress }));
        update({ status: 'done', progress: 1, output });
      } catch (reason) {
        update({ status: 'error', error: reason instanceof Error ? reason.message : 'This document could not be processed.' });
      }
    }, 100);
    return () => { active = false; window.clearTimeout(timer); };
  }, [nextDocument?.id, documentRules]);

  const removeDoc = (id: number) => setDocs(all => all.filter(d => d.id !== id));

  // ---------------------------------------------------------------- requirements
  const choosePreset = (preset: KitPreset) => {
    setPresetId(preset.id);
    setReq(structuredClone(preset.requirements));
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === 'notice') {
      setPresetId(undefined);
      setReq(notice ? structuredClone(notice) : null);
    } else if (next === 'manual') {
      setPresetId(undefined);
      setReq(req?.source === 'manual' ? req : emptyManualRequirements());
    } else {
      setReq(presetId ? structuredClone(findKitPreset(presetId)?.requirements ?? null) : null);
    }
  };

  const updateRule = (slot: RequirementSlot | 'documents', rule: ImageRequirement | DocumentRequirement | undefined) => {
    setReq((current) => (current ? { ...current, [slot]: rule } : current));
  };

  const activeSlots = req ? requiredSlots(req) : [];
  const issues = [...activeSlots, 'documents' as const].flatMap(slot => {
    const problem = ruleProblem(slot, req?.[slot]);
    return problem ? [`${slot === 'documents' ? 'Documents' : SLOT_INFO[slot].title} — ${problem}`] : [];
  });
  const canContinue = Boolean(req && !issues.length && (activeSlots.length > 0 || req.documents));

  const go = (next: Step) => {
    setStep(next);
    requestAnimationFrame(() => {
      topRef.current?.querySelector<HTMLElement>('.pc-step__title')?.focus({ preventScroll: true });
      topRef.current?.scrollIntoView({ block: 'start' });
    });
  };

  // ---------------------------------------------------------------- download
  const entries = useMemo(() => {
    const out: Array<{ key: string; label: string; filename: string; slot?: RequirementSlot; docId?: number; output?: SlotOutput; ok: boolean; problems: string[] }> = [];
    for (const slot of activeSlots) {
      const s = slots[slot];
      out.push({ key: slot, label: SLOT_INFO[slot].title, filename: kitFilename(slot), slot, output: s.status === 'done' ? s.output : undefined, ok: s.status === 'done' && Boolean(s.output?.ok), problems: s.output ? s.output.problems : [s.status === 'error' ? (s.error ?? 'Not processed') : 'Not added yet'] });
    }
    docs.forEach((d, index) => {
      out.push({ key: `doc-${d.id}`, label: d.fileName, filename: kitFilename('document', index + 1), docId: d.id, output: d.output, ok: Boolean(d.output?.ok), problems: d.output ? d.output.problems : [d.status === 'error' ? (d.error ?? 'Not processed') : 'Still working'] });
    });
    if (req?.documents && docs.length === 0) {
      out.push({ key: 'documents', label: 'Required document', filename: kitFilename('document'), ok: false, problems: ['Add at least one PDF or picture.'] });
    }
    const named = out.map(entry => {
      const extension = entry.filename.slice(entry.filename.lastIndexOf('.'));
      const stem = names[entry.key] ?? entry.filename.slice(0, -extension.length);
      return { ...entry, stem, extension, filename: stem + extension };
    });
    const filenames = named.filter(entry => entry.output).map(entry => entry.filename);
    return named.map(entry => ({ ...entry, nameError: entry.output && filenameProblem(entry.filename, filenames) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, docs, req, names]);

  const processed = entries.some(e => e.output);
  const ready = entries.filter(e => e.ok && e.output);
  const invalidName = entries.some(e => e.nameError);
  const allOk = entries.length > 0 && entries.every((e) => e.ok);
  const working = pendingAdjust > 0 || Object.values(slots).some((s) => s.status === 'working') || docs.some((d) => d.status === 'working');

  const downloadZip = async () => {
    setZipError(null);
    setZipping(true);
    try {
      const files = ready.flatMap((e) => (e.output ? [{ filename: e.filename, blob: e.output.blob }] : []));
      await downloadFilesAsZip(files, 'application-kit.zip');
      trackEvent({ name: 'file_download', tool: 'application-kit', format: 'zip' });
    } catch {
      setZipError('The ZIP could not be created. Download the files one by one instead.');
    } finally {
      setZipping(false);
    }
  };

  const groups = useMemo(() => groupKitPresets(searchKitPresets(query)), [query]);
  const stepNames = ['Choose your form', 'Add your files', 'Download'];

  return (
    <div className="kit space-y-5" ref={topRef}>
      <ol className="kit-steps" aria-label="Progress">
        {stepNames.map((name, index) => {
          const n = (index + 1) as Step;
          const state = n === step ? 'current' : n < step ? 'done' : 'todo';
          const reachable = n === 1 || (n === 2 && canContinue) || (n === 3 && canContinue && processed && !working);
          return (
            <li key={name} className={`kit-steps__item is-${state}`} aria-current={n === step ? 'step' : undefined}>
              <button type="button" onClick={() => reachable && go(n)} disabled={!reachable} aria-label={`Step ${n}: ${name}`}>
                <span className="kit-steps__num">{state === 'done' ? <CheckCircle2 size={16} aria-hidden="true" /> : n}</span>
                <span className="kit-steps__name">{name}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <section className="pc-step" aria-labelledby="kit-form-heading" data-testid="kit-step-1">
          <h2 id="kit-form-heading" className="pc-step__title" tabIndex={-1}>Which form are you filling?</h2>
          <div className="kit-modes" role="group" aria-label="Where do the rules come from?">
            <button type="button" className={`kit-mode ${mode === 'preset' ? 'is-active' : ''}`} aria-pressed={mode === 'preset'} onClick={() => switchMode('preset')} data-testid="kit-mode-preset">
              <strong>Pick my exam or form</strong><span>SSC, IBPS, SBI, RRB, UPSC, NTA, GATE, passport and visa</span>
            </button>
            <button type="button" className={`kit-mode ${mode === 'notice' ? 'is-active' : ''}`} aria-pressed={mode === 'notice'} onClick={() => switchMode('notice')} data-testid="kit-mode-notice">
              <strong>Use rules from my notice</strong><span>{notice ? `Saved: ${notice.title ?? 'your notice'}` : 'Read a notice first'}</span>
            </button>
            <button type="button" className={`kit-mode ${mode === 'manual' ? 'is-active' : ''}`} aria-pressed={mode === 'manual'} onClick={() => switchMode('manual')} data-testid="kit-mode-manual">
              <strong>Enter the rules myself</strong><span>Type the pixel size and KB range</span>
            </button>
          </div>

          {mode === 'preset' && (
            <div className="kit-presets">
              <label className="kit-search">
                <Search size={18} aria-hidden="true" />
                <span className="sr-only">Search exams and forms</span>
                <input type="search" placeholder="Search: SSC, IBPS, passport…" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="kit-search" />
              </label>
              <div className="kit-preset-list" role="listbox" aria-label="Exams and forms">
                {groups.length === 0 && <p className="editor-hint">Nothing matches. Try another word, or enter the rules yourself.</p>}
                {groups.map(({ group, presets }) => (
                  <div key={group} role="group" aria-label={group}>
                    <h3 className="kit-preset-group">{group}</h3>
                    {presets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        role="option"
                        aria-selected={presetId === preset.id}
                        className={`kit-preset ${presetId === preset.id ? 'is-active' : ''}`}
                        onClick={() => choosePreset(preset)}
                        data-testid={`kit-preset-${preset.id}`}
                      >
                        <span>{preset.label}</span>
                        <small>{preset.requirements.photo ? 'Photo' : ''}{preset.requirements.signature ? 'Signature' : ''}{preset.requirements.thumb ? ' + thumb' : ''}</small>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'notice' && !notice && (
            <div className="pc-note pc-note--warn" role="status" data-testid="kit-no-notice">
              {wantedNotice ? 'No saved rules were found in this browser tab. ' : 'You have not read a notice yet. '}
              <Link href={NOTICE_READER_PATH}>Read your notice with the Form Notice Reader</Link>, and the rules come here automatically. Or pick a form, or enter the rules yourself.
            </div>
          )}

          {req && (
            <div className="kit-rules" data-testid="kit-rules">
              <div className="kit-rules__head">
                <h3>{req.title ?? 'Your rules'}</h3>
                {req.livePhotoCapture && <p>Complete live photo capture in the official application. This kit only prepares separately uploaded files.</p>}
                <p>
                  {req.source === 'preset' && findKitPreset(presetId) ? `Source: ${findKitPreset(presetId)?.sourceName}, checked ${findKitPreset(presetId)?.lastVerified}. ` : ''}
                  {req.source === 'manual' ? 'Tick what your form asks for and type the limits.' : 'Check these against your form. Change anything that is different.'}
                  {req.sourceUrl && <> <a href={req.sourceUrl} target="_blank" rel="noopener noreferrer">Open the official page</a></>}
                </p>
              </div>
              {(['photo', 'signature', 'thumb'] as const).map((slot) => {
                const rule = req[slot];
                return (
                  <details key={slot} className="kit-rule" open={mode === 'manual' && Boolean(rule)}>
                    <summary>
                      <label className="kit-rule__toggle" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={Boolean(rule)} onChange={(e) => updateRule(slot, e.target.checked ? {} : undefined)} aria-label={`${SLOT_INFO[slot].title} is needed`} data-testid={`kit-need-${slot}`} />
                      </label>
                      <span className="kit-rule__title">{SLOT_INFO[slot].icon} {SLOT_INFO[slot].title}</span>
                      <span className="kit-rule__summary">{rule ? describeRule(rule) : 'Not needed'}</span>
                      {rule && <Settings2 size={16} aria-hidden="true" className="kit-rule__edit" />}
                    </summary>
                    {rule && (
                      <div className="kit-rule__body">
                        <RuleEditor id={`kit-${slot}`} rule={rule} showPixels showBackground={slot === 'photo'} onChange={(next) => updateRule(slot, next as ImageRequirement)} />
                        {rule.notes?.map((note) => <p key={note} className="editor-hint">{note}</p>)}
                      </div>
                    )}
                  </details>
                );
              })}
              <details className="kit-rule">
                <summary>
                  <label className="kit-rule__toggle" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={Boolean(req.documents)} onChange={(e) => updateRule('documents', e.target.checked ? {} : undefined)} aria-label="Documents are needed" />
                  </label>
                  <span className="kit-rule__title"><FileText size={20} aria-hidden="true" /> Documents (PDF)</span>
                  <span className="kit-rule__summary">{req.documents ? describeRule(req.documents) : 'Not needed'}</span>
                  {req.documents && <Settings2 size={16} aria-hidden="true" className="kit-rule__edit" />}
                </summary>
                {req.documents && (
                  <div className="kit-rule__body">
                    <RuleEditor id="kit-docs" rule={req.documents} showPixels={false} onChange={(next) => updateRule('documents', next as DocumentRequirement)} />
                    {req.documents.notes?.map((note) => <p key={note} className="editor-hint">{note}</p>)}
                  </div>
                )}
              </details>
              <p className="editor-hint">
                If the KB unit is unknown, the kit aims to satisfy both definitions where possible. Check the exact bytes before uploading.
                Sizes marked as defaults are not official rules, so check your notice.
              </p>
            </div>
          )}

          {issues.length > 0 && <p role="alert" className="tool-alert-error">{issues.join(' ')}</p>}
          <div className="editor-actions kit-actions">
            <button type="button" className="tool-btn tool-btn--primary pc-bigbtn" disabled={!canContinue} onClick={() => go(2)} data-testid="kit-next-1">
              Next: add your files <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {step === 2 && req && (
        <section className="pc-step" aria-labelledby="kit-files-heading" data-testid="kit-step-2">
          <h2 id="kit-files-heading" className="pc-step__title" tabIndex={-1}>Add your files</h2>
          <p className="editor-hint">Each file is fitted to the rules automatically. Everything stays on this device.</p>
          <div className="kit-slots">
            {(['photo', 'signature', 'thumb'] as const).map((slot) => {
              const rule = req[slot];
              if (!rule) {
                if (slot === 'thumb' && !req.thumb) {
                  return (
                    <button key={slot} type="button" className="kit-add-slot" onClick={() => updateRule(slot, {})} data-testid={`kit-add-${slot}`}>
                      <Plus size={18} aria-hidden="true" /> Add {SLOT_INFO[slot].noun} (only if your form asks for it)
                    </button>
                  );
                }
                return (
                  <button key={slot} type="button" className="kit-add-slot" onClick={() => updateRule(slot, {})} data-testid={`kit-add-${slot}`}>
                    <Plus size={18} aria-hidden="true" /> Add {SLOT_INFO[slot].noun} (this form has no rules for it yet)
                  </button>
                );
              }
              const state = slots[slot];
              return (
                <ImageSlotCard
                  key={slot}
                  slot={slot}
                  rule={rule}
                  state={state}
                  adjustOpen={adjustOpen === slot}
                  onToggleAdjust={() => setAdjustOpen(adjustOpen === slot ? null : slot)}
                  onFiles={(files) => addToSlot(slot, files)}
                  onRemove={() => removeSlot(slot)}
                  onRuleChange={(next) => updateRule(slot, next as ImageRequirement)}
                  onAdjustPhoto={adjustPhoto}
                  onAdjustInk={(opts) => adjustInk(slot as 'signature' | 'thumb', opts)}
                />
              );
            })}

            <div className="kit-slot" data-testid="kit-slot-documents">
              <div className="kit-slot__head">
                <span className="kit-slot__icon"><FileText size={20} aria-hidden="true" /></span>
                <div>
                  <h3>Documents</h3>
                  <p>{req.documents ? describeRule(req.documents) : 'Optional. Marksheets, certificates, ID proofs.'}</p>
                </div>
              </div>
              <p className="editor-hint">Pictures become one-page PDFs. PDFs that already fit are kept as they are.</p>
              <div className="kit-slot__buttons">
                <PickFileButton accept={DOC_ACCEPT} multiple label={docs.length ? 'Add more documents' : 'Add documents'} onFiles={addDocuments} testId="kit-doc-input" />
                <PickFileButton accept="image/*" capture="environment" label="Scan with camera" onFiles={addDocuments} />
              </div>
              {docs.length > 0 && (
                <ul className="kit-docs">
                  {docs.map((doc, index) => (
                    <li key={doc.id} className={`kit-doc is-${doc.status === 'done' && doc.output?.ok ? 'ok' : doc.status}`} data-testid={`kit-doc-${index + 1}`}>
                      <div className="kit-doc__main">
                        <strong>{kitFilename('document', index + 1)}</strong>
                        <span>{doc.fileName}</span>
                        {doc.status === 'working' && <span role="status"><Loader2 className="pc-spin" size={14} aria-hidden="true" /> Working… {Math.round(doc.progress * 100)}%</span>}
                        {doc.status === 'done' && doc.output && <span>{formatBytes(doc.output.bytes)} · {doc.output.pages} {doc.output.pages === 1 ? 'page' : 'pages'}</span>}
                      </div>
                      {doc.status === 'done' && doc.output?.ok && <span className="kit-tick"><CheckCircle2 size={18} aria-hidden="true" /> Ready</span>}
                      {doc.output && !doc.output.ok && <p role="alert" className="kit-problem"><AlertTriangle size={16} aria-hidden="true" /> {doc.output.problems.join(' ')}</p>}
                      {doc.status === 'error' && <p role="alert" className="kit-problem"><AlertTriangle size={16} aria-hidden="true" /> {doc.error}</p>}
                      <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm kit-iconbtn" onClick={() => removeDoc(doc.id)} aria-label={`Remove ${doc.fileName}`} title="Remove"><Trash2 size={15} aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {issues.length > 0 && <p role="alert" className="tool-alert-error">{issues.join(' ')}</p>}
          <div className="editor-actions kit-actions">
            <button type="button" className="tool-btn tool-btn--secondary" onClick={() => go(1)}><ArrowLeft size={16} aria-hidden="true" /> Rules</button>
            <button type="button" className="tool-btn tool-btn--primary pc-bigbtn" onClick={() => go(3)} disabled={working || !processed || !canContinue} data-testid="kit-next-2">
              {issues.length ? 'Check the rules' : working ? 'Working…' : 'Next: download'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {step === 3 && req && (
        <section className="pc-step" aria-labelledby="kit-download-heading" data-testid="kit-step-3">
          <h2 id="kit-download-heading" className="pc-step__title" tabIndex={-1}>Your application kit</h2>
          {req.livePhotoCapture && <p className="editor-hint">Live photo capture is still required in the official application. The ZIP does not replace it.</p>}
          <div className={`pc-summary ${allOk ? 'pc-summary--good' : 'pc-summary--warn'}`} role="status" data-testid="kit-summary">
            {allOk ? <CheckCircle2 size={22} aria-hidden="true" /> : <AlertTriangle size={22} aria-hidden="true" />}
            <div>
              <strong>{allOk ? 'All files passed the automated checks' : `${entries.filter((e) => e.ok).length} of ${entries.length} files are ready`}</strong>
              <span>{allOk ? 'Check every file against the official notice. The portal makes the final decision.' : 'Fix the files marked below, or download the rest and add them later.'}</span>
            </div>
          </div>
          <ul className="kit-checklist" aria-label="Files in your kit">
            {entries.map((entry) => (
              <li key={entry.key} className={`kit-check ${entry.ok ? 'is-ok' : 'is-bad'}`} data-testid={`kit-check-${entry.key}`}>
                <span className="kit-check__icon">{entry.ok ? <CheckCircle2 size={20} aria-hidden="true" /> : <AlertTriangle size={20} aria-hidden="true" />}</span>
                <div className="kit-check__body" style={{ overflowWrap: 'anywhere', gridTemplateColumns: 'minmax(0, 1fr)' }}>
                  <strong>{entry.label}</strong>
                  <span>
                    {entry.output
                      ? `${entry.filename} · ${entry.output.width ? `${entry.output.width} × ${entry.output.height} px · ` : ''}${formatBytes(entry.output.bytes)}${entry.output.bytes ? ` (${entry.output.bytes.toLocaleString('en-US')} bytes)` : ''}`
                      : entry.filename}
                  </span>
                  {entry.output && (
                    <details>
                      <summary className="flex min-h-11 items-center cursor-pointer underline">Rename file</summary>
                      <label className="editor-field">
                        <span>File name without {entry.extension}</span>
                        <input className="tool-input" value={entry.stem} maxLength={80} autoComplete="off"
                          aria-label={`File name for ${entry.label}`} aria-invalid={Boolean(entry.nameError)} disabled={zipping}
                          onChange={event => setNames({ ...names, [entry.key]: event.target.value })} />
                      </label>
                    </details>
                  )}
                  {entry.nameError && <em role="alert">{entry.nameError}</em>}
                  {!entry.ok && entry.problems.map((p) => <em key={p}>{p}</em>)}
                </div>
                {entry.output && (
                  <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={Boolean(entry.nameError)} onClick={() => entry.output && triggerBlobDownload(entry.output.blob, entry.filename)} aria-label={`Download ${entry.filename}`}>
                    <Download size={14} aria-hidden="true" /> Download
                  </button>
                )}
              </li>
            ))}
          </ul>
          {zipError && <div role="alert" className="tool-alert-error pc-alert">{zipError}</div>}
          <div className="editor-actions kit-actions">
            <button type="button" className="tool-btn tool-btn--secondary" onClick={() => go(2)}><ArrowLeft size={16} aria-hidden="true" /> Back to files</button>
            <button type="button" className="tool-btn tool-btn--primary pc-bigbtn" onClick={() => void downloadZip()} disabled={zipping || invalidName || ready.length === 0 || working} data-testid="kit-zip">
              <Archive size={18} aria-hidden="true" /> {zipping ? 'Packing…' : allOk ? 'Download all as ZIP' : 'Download passing files as ZIP'}
            </button>
          </div>
          <p className="editor-hint">{invalidName ? 'Correct the file names above to download the ZIP.' : <>The ZIP contains {ready.map(e => e.filename).join(', ') || 'no files yet'}. Only files that pass the checks are included. You can download other files individually for review.</>}</p>
        </section>
      )}
    </div>
  );
}

// -------------------------------------------------------------------- image slot card

interface ImageSlotCardProps {
  slot: RequirementSlot;
  rule: ImageRequirement;
  state: ImageSlotState;
  adjustOpen: boolean;
  onToggleAdjust: () => void;
  onFiles: (files: File[]) => void;
  onRemove: () => void;
  onRuleChange: (rule: ImageRequirement) => void;
  onAdjustPhoto: (patch: Partial<{ adjust: CropAdjust; makeBg: boolean }>) => void;
  onAdjustInk: (opts: InkOptions) => void;
}

function ImageSlotCard({ slot, rule, state, adjustOpen, onToggleAdjust, onFiles, onRemove, onRuleChange, onAdjustPhoto, onAdjustInk }: ImageSlotCardProps) {
  const info = SLOT_INFO[slot];
  const output = state.output;
  const done = state.status === 'done' && output;
  const ok = Boolean(done && output.ok);
  const hasRules = Boolean(rule.widthPx || rule.maxKb || rule.minKb);
  const adjust = state.photo?.adjust ?? NO_ADJUST;
  return (
    <div className={`kit-slot ${ok ? 'is-ok' : done ? 'is-bad' : ''}`} data-testid={`kit-slot-${slot}`}>
      <div className="kit-slot__head">
        <span className="kit-slot__icon">{info.icon}</span>
        <div>
          <h3>{info.title}</h3>
          <p>{describeRule(rule)}</p>
        </div>
      </div>

      {state.status === 'empty' && (
        <>
          <p className="editor-hint">{info.hint}</p>
          {!hasRules && <p className="pc-note">No size rules yet. {slot === 'photo' ? 'The photo will be 413 × 531 px.' : 'The size follows the shape of your picture.'} Open the rules below to set them.</p>}
          {!ruleProblem(slot, rule) && <div className="kit-slot__buttons">
            <PickFileButton accept={IMAGE_ACCEPT} label={`Choose ${info.noun}`} variant="primary" onFiles={onFiles} testId={`kit-input-${slot}`} />
            <PickFileButton accept="image/*" capture={info.capture} label="Use camera" onFiles={onFiles} />
          </div>}
        </>
      )}

      {state.status === 'working' && <div role="status" className="pc-busy"><Loader2 className="pc-spin" size={18} aria-hidden="true" /> {state.busy ?? 'Working…'}</div>}
      {state.status === 'error' && (
        <>
          <p role="alert" className="kit-problem"><AlertTriangle size={16} aria-hidden="true" /> {state.error}</p>
          <div className="kit-slot__buttons"><PickFileButton accept={IMAGE_ACCEPT} label="Try another file" variant="primary" onFiles={onFiles} /></div>
        </>
      )}

      {done && state.url && (
        <div className="kit-slot__result">
          <div className="kit-thumb" style={slot === 'photo' ? undefined : { background: '#fff' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={state.url} alt={`${info.title} as it will be uploaded`} />
          </div>
          <div className="kit-slot__facts">
            <p className="kit-facts" data-testid={`kit-facts-${slot}`}>
              <strong>{output.width} × {output.height} px</strong>
              <span>{formatBytes(output.bytes)} ({output.bytes.toLocaleString('en-US')} bytes)</span>
              {state.fileName && <small>{state.fileName}</small>}
            </p>
            {ok ? (
              <p className="kit-tick" role="status"><CheckCircle2 size={18} aria-hidden="true" /> Checks passed</p>
            ) : (
              <ul className="kit-problems" role="alert">
                {output.problems.map((p) => <li key={p}><AlertTriangle size={16} aria-hidden="true" /> {p}</li>)}
              </ul>
            )}
            {state.ink?.assumedSize && <p className="editor-hint">No pixel size in the rules, so the size follows your picture.</p>}
            <div className="kit-slot__buttons">
              {slot === 'photo' && state.photo && !state.photo.backgroundOk && !state.photo.makeBg && (
                <button type="button" className="tool-btn tool-btn--primary tool-btn--sm" onClick={() => onAdjustPhoto({ makeBg: true })} data-testid="kit-make-bg">Make background plain</button>
              )}
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={onToggleAdjust} aria-expanded={adjustOpen} data-testid={`kit-adjust-${slot}`}>
                <Settings2 size={14} aria-hidden="true" /> Adjust
              </button>
              <PickFileButton accept={IMAGE_ACCEPT} label="Replace" compact icon={RefreshCw} onFiles={onFiles} />
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm kit-iconbtn" onClick={onRemove} aria-label={`Remove ${info.title}`} title="Remove"><Trash2 size={15} aria-hidden="true" /></button>
            </div>
          </div>
        </div>
      )}

      {done && adjustOpen && slot === 'photo' && state.photo && (
        <div className="kit-adjust" data-testid="kit-adjust-panel">
          <SliderField label="Zoom" value={Math.round(adjust.zoom * 100)} min={80} max={130} unit="%" onChange={(v) => onAdjustPhoto({ adjust: { ...adjust, zoom: v / 100 } })} />
          <SliderField label="Move left or right" value={Math.round(adjust.dx * 100)} min={-20} max={20} unit="%" onChange={(v) => onAdjustPhoto({ adjust: { ...adjust, dx: v / 100 } })} />
          <SliderField label="Move up or down" value={Math.round(adjust.dy * 100)} min={-20} max={20} unit="%" onChange={(v) => onAdjustPhoto({ adjust: { ...adjust, dy: v / 100 } })} />
          <label className="editor-check"><input type="checkbox" checked={state.photo.makeBg} onChange={(e) => onAdjustPhoto({ makeBg: e.target.checked })} /> Make the background plain</label>
          <button type="button" className="editor-reset" onClick={() => onAdjustPhoto({ adjust: NO_ADJUST })}><RotateCcw size={12} aria-hidden="true" /> Reset to automatic</button>
        </div>
      )}
      {done && adjustOpen && slot !== 'photo' && state.ink && (
        <div className="kit-adjust" data-testid="kit-adjust-panel">
          <SliderField label="Clean up the paper" value={state.ink.opts.cleanup} min={0} max={100} unit="" onChange={(v) => onAdjustInk({ ...state.ink!.opts, cleanup: v })} />
          <SliderField label="Ink darkness" value={state.ink.opts.contrast} min={0} max={100} unit="" onChange={(v) => onAdjustInk({ ...state.ink!.opts, contrast: v })} />
        </div>
      )}

      <details className="kit-slot__rules">
        <summary>Size rules for this file</summary>
        <RuleEditor id={`kit-slot-${slot}`} rule={rule} showPixels showBackground={slot === 'photo'} onChange={(next) => onRuleChange(next as ImageRequirement)} />
      </details>
    </div>
  );
}

function SliderField({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  const id = React.useId();
  return (
    <div className="editor-field">
      <div className="editor-field__head"><label htmlFor={id}>{label}</label><output htmlFor={id}>{value}{unit}</output></div>
      <input id={id} type="range" className="editor-range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
