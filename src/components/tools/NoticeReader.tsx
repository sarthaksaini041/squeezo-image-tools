'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, FileText, Image as ImageIcon, Lock, Sparkles, Type } from 'lucide-react';
import { hasExplicitSizeBoundary, KIT_BUILDER_PATH, saveRequirements, type FormRequirements, type KbUnit } from '@/lib/requirements/types';
import { parseNotice } from '@/lib/notice/parse';
import { sanitizeRequirements, hasAnyRule } from '@/lib/notice/sanitize';
import { compareRequirements, FIELD_LABELS, SLOT_LABELS, type Agreement } from '@/lib/notice/compare';
import { EXAMPLE_NOTICE } from '@/lib/notice/example';
import {
  NOTICE_API_URL, NOTICE_IMAGE_LIMIT_BYTES, NOTICE_TEXT_LIMIT, NoticeApiError, readNoticeWithAi, screenshotToDataUrl,
} from '@/lib/notice/api';
import { trackEvent } from '@/lib/analytics';
import { NoticeCards } from './NoticeResults';

type Mode = 'text' | 'pdf' | 'image';
type PageText = { page: number; text: string };

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const AI_ENABLED = Boolean(NOTICE_API_URL);

interface Analysis {
  engine: 'ai' | 'parser';
  agreement: Map<string, Agreement> | null;
  differences: Array<{ slot: keyof typeof SLOT_LABELS; field: keyof typeof FIELD_LABELS; first: string; second: string }>;
  message?: string;
}

/** A generic AI summary must not erase exact endpoint, advisory or portal-only semantics. */
function needsVerbatimNotice(req: FormRequirements): boolean {
  return hasExplicitSizeBoundary(req) || Boolean(req.livePhotoCapture) ||
    [req.photo, req.signature, req.thumb, req.documents].some((rule) =>
      rule?.notes?.some((note) => note.startsWith('Preferred dimensions:')));
}

export function NoticeReader() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PDF input
  const [pdfName, setPdfName] = useState('');
  const [pdfPages, setPdfPages] = useState<PageText[]>([]);
  const [autoPages, setAutoPages] = useState<number[]>([]);
  const [pageChoice, setPageChoice] = useState<'auto' | 'pick'>('auto');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [pdfText, setPdfText] = useState('');

  // Screenshot input
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);

  // Result
  const [req, setReq] = useState<FormRequirements | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const resultRef = useRef<HTMLDivElement>(null);
  const runId = useRef(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => {
    runId.current++;
    request.current?.abort();
  }, []);
  useEffect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  }, [shot]);

  function invalidateInput() {
    runId.current++;
    request.current?.abort();
    setBusy(null);
    setUseAi(false);
    resetResult();
  }

  const selectedPageNumbers = pageChoice === 'auto' ? autoPages : [...picked].sort((a, b) => a - b);

  const rebuildPdfText = useCallback((pages: PageText[], numbers: number[]) => {
    const set = new Set(numbers);
    setPdfText(pages.filter((p) => set.has(p.page)).map((p) => p.text).join('\n\n'));
  }, []);

  const resetResult = () => { setReq(null); setAnalysis(null); setEdited(new Set()); setError(null); };

  async function onPdfChosen(file: File | undefined) {
    if (!file) return;
    setUseAi(false);
    resetResult();
    setPdfPages([]); setAutoPages([]); setPicked(new Set()); setPdfText('');
    if (file.size > MAX_PDF_BYTES) { setError('This PDF is larger than 50 MB. Upload only the pages with the photo and signature rules.'); return; }
    setPdfName(file.name);
    setBusy('Reading the PDF text in your browser…');
    try {
      const { openPdf, extractPageTexts, pagesMentioningUploadRules } = await import('@/lib/pdf/pdfjs');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { doc, destroy } = await openPdf(bytes);
      try {
        const all = Array.from({ length: doc.numPages }, (_, i) => i + 1);
        const texts = await extractPageTexts(doc, all, (done, total) => setBusy(`Reading page ${done} of ${total}…`));
        if (!texts.some((t) => t.text.length > 20)) {
          setError('This PDF has no selectable text. It is probably a scan. Type the rules into the Paste text box.');
          setPdfPages([]);
          return;
        }
        const found = pagesMentioningUploadRules(texts);
        setPdfPages(texts);
        setAutoPages(found);
        setPageChoice(found.length ? 'auto' : 'pick');
        rebuildPdfText(texts, found);
        if (!found.length) setError('No page mentions KB sizes, so please choose the pages yourself.');
      } finally {
        destroy();
      }
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(code === 'password'
        ? 'This PDF is password protected. Remove the password in your PDF viewer, then try again.'
        : 'This PDF could not be read. Try another copy, or paste the text instead.');
    } finally {
      setBusy(null);
    }
  }

  function setChoice(choice: 'auto' | 'pick') {
    invalidateInput();
    setPageChoice(choice);
    rebuildPdfText(pdfPages, choice === 'auto' ? autoPages : [...picked]);
  }

  function togglePage(page: number) {
    invalidateInput();
    const next = new Set(picked);
    if (next.has(page)) next.delete(page); else next.add(page);
    setPicked(next);
    rebuildPdfText(pdfPages, [...next]);
  }

  async function onShotChosen(file: File | undefined) {
    if (!file) return;
    setUseAi(false);
    invalidateInput();
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError('Choose a JPG, PNG or WebP screenshot.'); setShot(null); return; }
    setShot({ file, url: URL.createObjectURL(file) });
  }

  const sourceText = mode === 'text' ? text : mode === 'pdf' ? pdfText : '';
  const canRead = !busy && (
    mode === 'image' ? Boolean(shot) && AI_ENABLED && useAi : sourceText.trim().length > 0
  );

  async function read() {
    if (!canRead) return;
    const id = ++runId.current;
    const controller = new AbortController();
    request.current = controller;
    setUseAi(false);
    resetResult();
    setBusy('Reading the notice…');
    trackEvent({ name: 'files_added', tool: 'form-notice-reader', format: mode, count: 1 });
    const started = performance.now();
    try {
      let local = parseNotice(sourceText);
      let ai: FormRequirements | null = null;
      let message: string | undefined;

      if (mode === 'image') {
        const image = await screenshotToDataUrl(shot!.file);
        if (controller.signal.aborted) return;
        const result = await readNoticeWithAi({ image }, controller.signal);
        ai = result.requirements;
        if (result.transcript) local = parseNotice(result.transcript);
      } else if (useAi && AI_ENABLED && needsVerbatimNotice(local)) {
        message = 'Using the in-browser reading to keep the notice’s exact wording. Nothing was sent to the AI service.';
      } else if (useAi && AI_ENABLED) {
        let sendText = sourceText.trim();
        if (sendText.length > NOTICE_TEXT_LIMIT) {
          sendText = sendText.slice(0, NOTICE_TEXT_LIMIT);
          message = 'Your text is long, so only the first 20,000 characters were sent to the AI. Paste just the photo and signature section for the best result.';
        }
        try {
          ai = (await readNoticeWithAi({ text: sendText }, controller.signal)).requirements;
        } catch (e) {
          if (e instanceof NoticeApiError) message = `${e.message} Showing the in-browser reading instead.`;
          else throw e;
        }
      }
      if (id !== runId.current) return;

      const keepLocal = needsVerbatimNotice(local);
      const primary = ai && hasAnyRule(ai) && !keepLocal ? ai : null;
      if (primary) {
        const { map, differences } = compareRequirements(primary, local);
        setReq(primary);
        setAnalysis({ engine: 'ai', agreement: map, differences, message });
      } else {
        setReq({ ...local, title: 'From your pasted notice' });
        setAnalysis({
          engine: 'parser', agreement: null, differences: [],
          message: ai
            ? (keepLocal ? 'Showing the transcript reading to preserve the exact rules.' : 'The AI found no file rules, so this is the in-browser reading.')
            : message,
        });
      }
      trackEvent({ name: 'process_success', tool: 'form-notice-reader', format: primary ? 'ai' : 'parser', durationMs: Math.round(performance.now() - started) });
      setTimeout(() => resultRef.current?.focus(), 50);
    } catch (e) {
      if (id !== runId.current) return;
      trackEvent({ name: 'process_error', tool: 'form-notice-reader', errorType: (e as Error)?.name });
      setError(e instanceof NoticeApiError
        ? e.message
        : 'Something went wrong while reading this notice. Try pasting the text instead.');
    } finally {
      if (id === runId.current) setBusy(null);
    }
  }

  const onChange = (next: FormRequirements, key: string) => {
    setReq(next);
    setEdited((prev) => new Set(prev).add(key));
  };

  const setKbUnit = (unit: KbUnit | undefined) => {
    if (!req) return;
    const next: FormRequirements = { ...req };
    for (const slot of ['photo', 'signature', 'thumb', 'documents'] as const) {
      const value = next[slot];
      if (!value) continue;
      const copy = { ...value };
      if (unit) copy.kbUnit = unit; else delete copy.kbUnit;
      (next as unknown as Record<string, unknown>)[slot] = copy;
    }
    setReq(next);
  };

  const currentUnit: KbUnit | undefined = (() => {
    if (!req) return undefined;
    const units = (['photo', 'signature', 'thumb', 'documents'] as const)
      .map((s) => req[s]?.kbUnit).filter((u): u is KbUnit => u !== undefined);
    return units.length && units.every((u) => u === units[0]) ? units[0] : undefined;
  })();

  function buildKit() {
    if (!req) return;
    const clean = sanitizeRequirements(req, req.source, req.title);
    if (!hasAnyRule(clean)) return;
    if (!saveRequirements(clean)) {
      setError('This tab could not save the rules. Enable session storage or copy the values into the kit manually.');
      return;
    }
    router.push(`${KIT_BUILDER_PATH}?from=notice`);
  }

  const modes: Array<{ id: Mode; label: string; icon: React.ReactNode }> = [
    { id: 'text', label: 'Paste text', icon: <Type size={16} aria-hidden="true" /> },
    { id: 'pdf', label: 'Upload PDF', icon: <FileText size={16} aria-hidden="true" /> },
    { id: 'image', label: 'Screenshot', icon: <ImageIcon size={16} aria-hidden="true" /> },
  ];

  const noFileRules = req && !hasAnyRule(req);
  const nothingFound = noFileRules && !req?.livePhotoCapture;
  const aiUsed = analysis?.engine === 'ai';

  return (
    <div className="nr">
      <div className="nr-input tool-panel">
        <div className="segmented nr-modes" role="group" aria-label="How do you want to add the notice?">
          {modes.map((m) => (
            <button key={m.id} type="button" disabled={Boolean(busy)} aria-pressed={mode === m.id} onClick={() => { if (m.id !== mode) { setMode(m.id); invalidateInput(); } }}>
              {m.icon}<span>{m.label}</span>
            </button>
          ))}
        </div>

        {mode === 'text' && (
          <div className="nr-field">
            <div className="nr-field__head">
              <label htmlFor="nr-text">Paste the photo, signature and document section of the notice</label>
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { setText(EXAMPLE_NOTICE); invalidateInput(); }}>
                Try an example
              </button>
            </div>
            <textarea
              id="nr-text" className="tool-input nr-textarea" rows={9} value={text} spellCheck={false}
              placeholder={'Example: "Photograph: 200 x 230 pixels, 20 KB to 50 KB, JPG. Signature: 140 x 60 pixels, 10 KB to 20 KB."'}
              onChange={(e) => { setText(e.target.value); invalidateInput(); }}
            />
            <span className="nr-count" aria-live="off">{text.length.toLocaleString('en-IN')} characters</span>
          </div>
        )}

        {mode === 'pdf' && (
          <div className="nr-field">
            <label htmlFor="nr-pdf">Notice PDF</label>
            <input id="nr-pdf" className="nr-file" type="file" accept="application/pdf,.pdf" disabled={Boolean(busy)}
              onChange={(e) => { void onPdfChosen(e.target.files?.[0]); e.target.value = ''; }} />
            <p className="nr-hint-line">The text is read inside your browser. The PDF itself is never uploaded.</p>
            {pdfPages.length > 0 && (
              <>
                <div className="nr-pagechoice" role="radiogroup" aria-label="Which pages should be read?">
                  <label className="editor-check">
                    <input type="radio" name="nr-pages" checked={pageChoice === 'auto'} disabled={!autoPages.length} onChange={() => setChoice('auto')} />
                    Find the pages for me{autoPages.length ? ` (${autoPages.length} found: ${autoPages.slice(0, 8).join(', ')}${autoPages.length > 8 ? '…' : ''})` : ' (none found)'}
                  </label>
                  <label className="editor-check">
                    <input type="radio" name="nr-pages" checked={pageChoice === 'pick'} onChange={() => setChoice('pick')} />
                    I will choose the pages
                  </label>
                </div>
                {pageChoice === 'pick' && (
                  <div className="nr-pages" role="group" aria-label={`Pages of ${pdfName}`}>
                    {pdfPages.map((p) => (
                      <button key={p.page} type="button" className={`tool-chip ${picked.has(p.page) ? 'is-active' : ''}`}
                        aria-pressed={picked.has(p.page)} onClick={() => togglePage(p.page)}
                        title={p.text.slice(0, 120)}>
                        {p.page}{autoPages.includes(p.page) ? ' *' : ''}
                      </button>
                    ))}
                  </div>
                )}
                {pageChoice === 'pick' && autoPages.length > 0 && <p className="nr-hint-line">* mentions KB sizes</p>}
                <label htmlFor="nr-pdftext">Text taken from the selected pages (you can edit it)</label>
                <textarea id="nr-pdftext" className="tool-input nr-textarea" rows={7} value={pdfText} spellCheck={false}
                  onChange={(e) => { setPdfText(e.target.value); invalidateInput(); }} />
              </>
            )}
          </div>
        )}

        {mode === 'image' && (
          <div className="nr-field">
            {!AI_ENABLED ? (
              <div className="tool-alert-warn nr-note" role="note">
                <AlertTriangle size={17} aria-hidden="true" />
                <p>Reading a screenshot needs the AI service, which is not switched on for this site. Please paste the text, or upload the notice PDF, instead.</p>
              </div>
            ) : (
              <>
                <label htmlFor="nr-shot">Screenshot of the notice section</label>
                <input id="nr-shot" className="nr-file" type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)}
                  onChange={(e) => { void onShotChosen(e.target.files?.[0]); e.target.value = ''; }} />
                <p className="nr-hint-line">Crop to just the photo and signature section. Large screenshots are shrunk to under {Math.round(NOTICE_IMAGE_LIMIT_BYTES / 1_000_000)} MB first.</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {shot && <img className="nr-shot" src={shot.url} alt="The screenshot you chose" />}
              </>
            )}
          </div>
        )}

        {AI_ENABLED && (
          <label className="editor-check nr-ai-toggle">
            <input type="checkbox" checked={useAi} disabled={Boolean(busy)} onChange={(e) => setUseAi(e.target.checked)} />
            <span><Sparkles size={14} aria-hidden="true" /> {mode === 'image' ? 'Send this notice screenshot to the AI service to read it' : 'Also use AI to read the notice text'}</span>
          </label>
        )}

        {AI_ENABLED && <p className="editor-hint">AI sharing is optional and applies only to this reading. The reader uses your browser by default.</p>}
        <p className="nr-privacy">
          <Lock size={14} aria-hidden="true" />
          <span>
            {busy && request.current && useAi === false ? 'Checking the selected notice. Sharing preferences reset after each request.'
              : AI_ENABLED && useAi
              ? (mode === 'image' ? 'Remove personal details, photos and signatures first. Choosing Find the upload rules sends the screenshot to the AI service.' : 'Remove names and personal details first. The AI service receives up to 20,000 characters of the text shown above. Your original PDF stays on this device.')
              : mode === 'image' && AI_ENABLED
                ? 'Nothing is sent unless you choose to use the AI service and click Find the upload rules.'
                : 'Everything is read inside your browser. Nothing is uploaded.'}
          </span>
        </p>

        <button type="button" className="tool-btn tool-btn--primary nr-read" disabled={!canRead} onClick={() => void read()}>
          {busy ? 'Working…' : 'Find the upload rules'}
        </button>
      </div>

      {busy && <p role="status" className="nr-status">{busy}</p>}
      {error && <p role="alert" className="tool-alert-error nr-error">{error}</p>}

      {req && analysis && (
        <div className="nr-results" ref={resultRef} tabIndex={-1} aria-label="Rules found in the notice">
          <div className="nr-results__head">
            <div role="status">
              <h2>What we found</h2>
              <p>
                {nothingFound
                  ? 'We could not find any photo, signature or document rules in this text. Check that you copied the upload section.'
                  : aiUsed ? 'Read by AI and double-checked by the in-browser reader.' : 'Read by the in-browser reader.'}
              </p>
            </div>
            <button type="button" className="tool-btn tool-btn--primary nr-build-top" disabled={noFileRules ?? true} onClick={buildKit}>
              Build my application kit
            </button>
          </div>

          <p className="nr-confirm" role="note"><AlertTriangle size={15} aria-hidden="true" /> Confirm these numbers with the official notice before you upload.</p>

          {analysis.message && <p className="tool-alert-warn nr-note" role="status">{analysis.message}</p>}

          {analysis.differences.length > 0 && (
            <div className="tool-alert-warn nr-note nr-diff" role="alert">
              <strong>The two readers disagree on {analysis.differences.length} {analysis.differences.length === 1 ? 'value' : 'values'}. Please check:</strong>
              <ul>
                {analysis.differences.map((d) => (
                  <li key={`${d.slot}.${d.field}`}>
                    {SLOT_LABELS[d.slot]}, {FIELD_LABELS[d.field].toLowerCase()}: AI says {d.first}, browser reader says {d.second}.
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details className="nr-unit-pick">
            <summary>How the notice counts 1 KB: {currentUnit ? `1 KB = ${currentUnit} bytes` : 'not stated (Kit checks both where possible)'}</summary>
            <div className="editor-chips" role="group" aria-label="KB definition">
              {([[undefined, 'Not stated'], [1024, '1 KB = 1024 bytes'], [1000, '1 KB = 1000 bytes']] as Array<[KbUnit | undefined, string]>).map(([unit, label]) => (
                <button key={label} type="button" className={`tool-chip ${currentUnit === unit ? 'is-active' : ''}`}
                  aria-pressed={currentUnit === unit} onClick={() => setKbUnit(unit)}>{label}</button>
              ))}
            </div>
            <p className="editor-hint">If the notice is silent, the Kit uses the safer overlap where possible. Verify the portal’s byte limits before uploading.</p>
          </details>

          {req.livePhotoCapture && (
            <p className="nr-confirm" role="note">Live photo required: use the camera step in the official application. A saved photo or an Application Kit export cannot replace this step.</p>
          )}

          <NoticeCards req={req} onChange={onChange} agreement={analysis.agreement} edited={edited} aiUsed={aiUsed} />

          <div className="nr-actions">
            <button type="button" className="tool-btn tool-btn--primary" disabled={noFileRules ?? true} onClick={buildKit}>
              Build my application kit
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
