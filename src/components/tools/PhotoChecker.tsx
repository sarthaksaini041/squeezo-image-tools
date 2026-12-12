'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Download, Loader2, RotateCcw, ScanFace, Wand2 } from 'lucide-react';
import { Select } from '@/components/ui';
import { PASSPORT_PRESETS } from '@/data/passport-presets';
import { formatBytes, triggerBlobDownload } from '@/lib/image-engine/download';
import { trackEvent } from '@/lib/analytics';
import type { PhotoAnalysis } from '@/lib/photo-check/analyze';
import { summarizeChecks, type CheckResult, type CheckSummary } from '@/lib/photo-check/checks';
import type { DetectedFace } from '@/lib/photo-check/face-detector';
import { guideLayout } from '@/lib/photo-check/guides';
import {
  targetFromCustom, targetFromPassportPreset, targetFromRequirement, type PhotoTarget,
} from '@/lib/photo-check/target';
import { ruleProblem } from '@/lib/kit/validation';
import { analyzeCanvas, detectFaces, loadImageCanvas, renderPhoto } from '@/lib/kit/lazy';
import { KIT_BUILDER_PATH, loadRequirements, NOTICE_READER_PATH, type FormRequirements } from '@/lib/requirements/types';
import type { DetectedFormat } from '@/lib/image-engine/types';
import { DropZone } from './shared/DropZone';
import { CheckList } from './photo-check/CheckList';
import { FaceOverlay, OverlayLegend } from './photo-check/FaceOverlay';
import { PickFileButton } from './photo-check/PickFileButton';

const EDITOR_INPUTS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'heic', 'heif'];

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif';

interface Loaded {
  canvas: HTMLCanvasElement;
  name: string;
  bytes: number;
  previewUrl: string;
  faces: DetectedFace[];
  format: DetectedFormat;
}

interface Fixed {
  blob: Blob;
  url: string;
  bytes: number;
  width: number;
  height: number;
  checks: CheckResult[];
  summary: CheckSummary;
  filled: boolean;
  reached: boolean;
  analysis: PhotoAnalysis;
}

async function previewOf(canvas: HTMLCanvasElement): Promise<string> {
  const k = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(canvas.width * k));
  small.height = Math.max(1, Math.round(canvas.height * k));
  small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height);
  const blob = await new Promise<Blob | null>((resolve) => small.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error('The preview could not be created.');
  return URL.createObjectURL(blob);
}

function Preview({ url, alt, width, height, children }: { url: string; alt: string; width: number; height: number; children?: React.ReactNode }) {
  return (
    <div className="pc-preview" style={{ aspectRatio: `${width} / ${height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} />
      {children}
    </div>
  );
}

const positiveNumber = (value: string) => {
  const n = Number(value);
  return value.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined;
};

export function PhotoChecker() {
  const [choice, setChoice] = useState<string>(`preset:${PASSPORT_PRESETS[0].id}`);
  const [notice, setNotice] = useState<FormRequirements | null>(null);
  const [customW, setCustomW] = useState('413');
  const [customH, setCustomH] = useState('531');
  const [customMin, setCustomMin] = useState('');
  const [customMax, setCustomMax] = useState('50');
  const [customBg, setCustomBg] = useState<'white' | 'light' | 'colour'>('white');
  const [customColour, setCustomColour] = useState('#dbeafe');

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [analysis, setAnalysis] = useState<PhotoAnalysis | null>(null);
  const [fixed, setFixed] = useState<Fixed | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [makeBg, setMakeBg] = useState(true);
  const runId = useRef(0);
  const loadedRef = useRef<Loaded | null>(null);
  const fixedRef = useRef<Fixed | null>(null);

  useEffect(() => {
    const saved = loadRequirements();
    if (!saved?.photo) return;
    setNotice(saved);
    if (new URLSearchParams(window.location.search).get('from') === 'notice') setChoice('notice');
  }, []);

  useEffect(() => {
    loadedRef.current = loaded;
    return () => { if (loaded) URL.revokeObjectURL(loaded.previewUrl); };
  }, [loaded]);
  useEffect(() => {
    fixedRef.current = fixed;
    return () => { if (fixed) URL.revokeObjectURL(fixed.url); };
  }, [fixed]);

  const { target, assumed, invalid } = useMemo<{ target: PhotoTarget | null; assumed: string[]; invalid?: string }>(() => {
    if (choice === 'custom') {
      const widthPx = positiveNumber(customW);
      const heightPx = positiveNumber(customH);
      if (!widthPx || !heightPx || !Number.isInteger(widthPx) || !Number.isInteger(heightPx) || widthPx > 6000 || heightPx > 6000) return { target: null, assumed: [], invalid: 'Enter a width and height between 1 and 6000 pixels.' };
      const minKb = customMin.trim() ? positiveNumber(customMin) : undefined;
      const maxKb = customMax.trim() ? positiveNumber(customMax) : undefined;
      if ((customMin.trim() && !minKb) || (customMax.trim() && !maxKb)) return { target: null, assumed: [], invalid: 'Enter the file size limits as plain numbers, or leave them empty.' };
      if (minKb && maxKb && minKb > maxKb) return { target: null, assumed: [], invalid: 'The minimum size cannot be bigger than the maximum.' };
      return {
        target: targetFromCustom({ widthPx, heightPx, minKb, maxKb, kbUnit: 1024, background: customBg, colourHex: customColour }),
        assumed: ['Head size and eye line use general ID-photo guidance, not an official rule.'],
      };
    }
    if (choice === 'notice' && notice) {
      const problem = ruleProblem('photo', notice.photo);
      if (problem) return { target: null, assumed: [], invalid: problem };
      const built = targetFromRequirement(notice.photo, notice.title ?? 'Rules from my notice');
      return { target: built.target, assumed: [...built.assumed, 'Head size and eye line use general ID-photo guidance, because notices rarely state them.'] };
    }
    const id = choice.replace('preset:', '');
    const preset = PASSPORT_PRESETS.find((p) => p.id === id) ?? PASSPORT_PRESETS[0];
    return { target: targetFromPassportPreset(preset), assumed: [] };
  }, [choice, notice, customW, customH, customMin, customMax, customBg, customColour]);

  const sourcePreset = PASSPORT_PRESETS.find(p => p.id === target?.id);
  const targetKey = target ? JSON.stringify([target.id, target.widthPx, target.heightPx, target.minBytes, target.maxBytes, target.background, target.head]) : '';
  const targetRef = useRef<PhotoTarget | null>(null);
  targetRef.current = target;
  const analyzedKey = useRef('');

  // Re-run the checks when the target changes. Face detection is kept, so this is quick.
  useEffect(() => {
    const current = loadedRef.current;
    if (!current || analyzedKey.current === targetKey) return;
    setBusy(null);
    if (!target) {
      runId.current++;
      analyzedKey.current = '';
      setFixed(null);
      setAnalysis(null);
      return;
    }
    analyzedKey.current = targetKey;
    const id = ++runId.current;
    setFixed(null);
    void (async () => {
      try {
        const result = await analyzeCanvas(current.canvas, target, { bytes: current.bytes, format: current.format }, undefined, current.faces);
        if (id === runId.current) setAnalysis(result);
      } catch {
        if (id === runId.current) setError('The checks could not be run. Try another photo.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const handleFile = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file || !targetRef.current) return;
    const id = ++runId.current;
    setError(null);
    setFixed(null);
    setAnalysis(null);
    setLoaded(null);
    setBusy('Opening your photo…');
    try {
      const { canvas, format } = await loadImageCanvas(file);
      const faces = await detectFaces(canvas, (message) => { if (id === runId.current) setBusy(message); });
      if (id !== runId.current) return;
      setBusy('Checking the photo…');
      const previewUrl = await previewOf(canvas);
      const active = targetRef.current;
      if (!active) { URL.revokeObjectURL(previewUrl); return; }
      const result = await analyzeCanvas(canvas, active, { bytes: file.size, format }, undefined, faces);
      if (id !== runId.current) { URL.revokeObjectURL(previewUrl); return; }
      analyzedKey.current = JSON.stringify([active.id, active.widthPx, active.heightPx, active.minBytes, active.maxBytes, active.background, active.head]);
      setMakeBg(result.checks.find((c) => c.id === 'background')?.status !== 'pass');
      setLoaded({ canvas, name: file.name, bytes: file.size, previewUrl, faces, format });
      setAnalysis(result);
      trackEvent({ name: 'files_added', tool: 'photo-checker', count: 1 });
    } catch (reason) {
      if (id === runId.current) setError(reason instanceof Error ? reason.message : 'This photo could not be read. Try a complete JPG, PNG or HEIC file.');
    } finally {
      if (id === runId.current) setBusy(null);
    }
  }, []);

  const fix = async () => {
    if (!loaded || !analysis || !target || busy) return;
    const id = ++runId.current;
    setError(null);
    setBusy('Fixing your photo…');
    try {
      const render = await renderPhoto({ canvas: loaded.canvas, analysis }, target, {
        makeBackground: makeBg,
        onStatus: (message) => { if (id === runId.current) setBusy(message); },
      });
      if (id !== runId.current) return;
      const url = URL.createObjectURL(render.blob);
      const afterAnalysis = render.analysis;
      setFixed({
        blob: render.blob, url, bytes: render.bytes, width: render.width ?? target.widthPx, height: render.height ?? target.heightPx,
        checks: afterAnalysis.checks, summary: summarizeChecks(afterAnalysis.checks), filled: render.filled,
        reached: (target.maxBytes === undefined || render.bytes <= target.maxBytes) && (target.minBytes === undefined || render.bytes >= target.minBytes), analysis: afterAnalysis,
      });
      trackEvent({ name: 'process_success', tool: 'photo-checker', format: 'jpeg' });
    } catch (reason) {
      if (id === runId.current) setError(reason instanceof Error ? reason.message : 'The photo could not be fixed. Try another photo.');
    } finally {
      if (id === runId.current) setBusy(null);
    }
  };

  const reset = () => {
    runId.current++;
    setLoaded(null);
    setAnalysis(null);
    setFixed(null);
    setError(null);
    setBusy(null);
  };

  const download = () => {
    if (!fixed || !target) return;
    triggerBlobDownload(fixed.blob, `photo-${fixed.width}x${fixed.height}.jpg`);
    trackEvent({ name: 'file_download', tool: 'photo-checker', format: 'jpeg' });
  };

  const summary = analysis ? summarizeChecks(analysis.checks) : null;
  const beforeLayout = analysis?.measure && target ? guideLayout(analysis.measure, analysis.frameW, analysis.frameH, target, 'plan') : null;
  const afterLayout = fixed?.analysis.measure && target ? guideLayout(fixed.analysis.measure, fixed.analysis.frameW, fixed.analysis.frameH, target, 'frame') : null;
  const hasFace = Boolean(analysis?.measure);
  const problemCount = summary ? summary.warn + summary.fail : 0;

  return (
    <div className="pc space-y-5">
      <section className="pc-step" aria-labelledby="pc-target-heading">
        <h2 id="pc-target-heading" className="pc-step__title"><span className="pc-step__num">1</span> What is this photo for?</h2>
        <label htmlFor="pc-target" className="sr-only">Photo rules to check against</label>
        <Select id="pc-target" value={choice} onChange={(event) => setChoice(event.target.value)} data-testid="pc-target">
          {notice && <option value="notice">From my notice{notice.title ? `: ${notice.title}` : ''}</option>}
          <optgroup label="Passport & visa photos">
            {PASSPORT_PRESETS.map((p) => <option key={p.id} value={`preset:${p.id}`}>{p.name}</option>)}
          </optgroup>
          <option value="custom">My own size and file limit</option>
        </Select>
        {!notice && (
          <p className="editor-hint">
            Filling an exam form? <Link href={NOTICE_READER_PATH}>Read your notice</Link> and the rules appear here automatically.
          </p>
        )}

        {choice === 'custom' && (
          <div className="pc-custom">
            <label className="editor-field"><span>Width (px)</span><input className="tool-input" inputMode="numeric" value={customW} onChange={(e) => setCustomW(e.target.value)} /></label>
            <label className="editor-field"><span>Height (px)</span><input className="tool-input" inputMode="numeric" value={customH} onChange={(e) => setCustomH(e.target.value)} /></label>
            <label className="editor-field"><span>Smallest file (KB)</span><input className="tool-input" inputMode="decimal" placeholder="none" value={customMin} onChange={(e) => setCustomMin(e.target.value)} /></label>
            <label className="editor-field"><span>Largest file (KB)</span><input className="tool-input" inputMode="decimal" placeholder="none" value={customMax} onChange={(e) => setCustomMax(e.target.value)} /></label>
            <label className="editor-field">
              <span>Background</span>
              <Select value={customBg} onChange={(e) => setCustomBg(e.target.value as typeof customBg)}>
                <option value="white">Plain white</option>
                <option value="light">Plain light grey</option>
                <option value="colour">Another colour</option>
              </Select>
            </label>
            {customBg === 'colour' && (
              <label className="editor-field"><span>Colour</span><input type="color" className="editor-color" value={customColour} onChange={(e) => setCustomColour(e.target.value)} aria-label="Background colour" /></label>
            )}
          </div>
        )}

        {invalid && <p role="alert" className="pc-note pc-note--warn">{invalid}</p>}
        {target && (
          <dl className="pc-rules" data-testid="pc-rules">
            <div><dt>Size</dt><dd>{target.widthPx} × {target.heightPx} px</dd></div>
            <div><dt>File</dt><dd>JPG{target.minKb && target.maxKb ? `, ${target.minKb} to ${target.maxKb} KB` : target.maxKb ? `, up to ${target.maxKb} KB` : target.minKb ? `, at least ${target.minKb} KB` : ', no size limit'}</dd></div>
            <div><dt>Background</dt><dd>{target.backgroundText}</dd></div>
            <div><dt>Head</dt><dd>{Math.round(target.head.min * 100)}% to {Math.round(target.head.max * 100)}% of the height{target.genericFaceRules ? ' (general guidance)' : ''}</dd></div>
          </dl>
        )}
        {assumed.map((text) => <p key={text} className="pc-note">{text}</p>)}
        {sourcePreset && <p className="editor-hint">
          <a href={sourcePreset.officialSourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{sourcePreset.officialSourceName}</a>
          {' · '}Last checked {sourcePreset.lastVerifiedDate}. Confirm the latest rules before uploading.
        </p>}
      </section>

      <section className="pc-step" aria-labelledby="pc-photo-heading">
        <h2 id="pc-photo-heading" className="pc-step__title"><span className="pc-step__num">2</span> Add your photo</h2>
        {!loaded && (
          <>
            <DropZone
              accept={ACCEPT}
              multiple={false}
              allowedFormats={EDITOR_INPUTS}
              formatHint="Drop a front-facing photo here (JPG, PNG, WebP or HEIC)"
              disabled={!target || Boolean(busy)}
              onFilesAccepted={(files) => void handleFile(files)}
            />
            <div className="pc-camera">
              <PickFileButton accept="image/*" capture="user" label="Take a selfie now" disabled={!target || Boolean(busy)} onFiles={(files) => void handleFile(files)} testId="pc-camera-input" />
            </div>
            <p className="editor-hint">Stand in front of a plain wall in daylight, look straight at the camera, and keep your whole head and shoulders in view.</p>
          </>
        )}
        {busy && (
          <div role="status" className="pc-busy" data-testid="pc-busy"><Loader2 className="pc-spin" size={18} aria-hidden="true" /> {busy}</div>
        )}
        {error && <div role="alert" className="tool-alert-error pc-alert"><AlertTriangle size={18} aria-hidden="true" /> {error}</div>}
      </section>

      {loaded && analysis && target && (
        <section className="pc-step" aria-labelledby="pc-results-heading" data-testid="pc-results">
          <h2 id="pc-results-heading" className="pc-step__title"><span className="pc-step__num">3</span> {fixed ? 'Your fixed photo' : 'What the checker found'}</h2>

          {!fixed && (
            <>
              <div className={`pc-summary ${problemCount === 0 ? 'pc-summary--good' : summary && summary.fail ? 'pc-summary--bad' : 'pc-summary--warn'}`} role="status" data-testid="pc-summary">
                <ScanFace size={22} aria-hidden="true" />
                <div>
                  <strong>{summary?.pass} of {summary?.total} checks passed</strong>
                  <span>
                    {problemCount === 0 ? 'Your photo looks ready. You can still save it at the exact size.' :
                      summary && summary.fixable > 0 ? `${summary.fixable} of the problems can be fixed automatically.` : 'These problems need a new photo.'}
                  </span>
                </div>
              </div>

              <div className="pc-results">
                <div className="pc-results__photo">
                  <Preview url={loaded.previewUrl} alt={`Your photo with guides: ${loaded.name}`} width={analysis.frameW} height={analysis.frameH}>
                    {analysis.measure && beforeLayout && (
                      <FaceOverlay width={analysis.frameW} height={analysis.frameH} measure={analysis.measure} crop={beforeLayout.crop} spec={beforeLayout} />
                    )}
                  </Preview>
                  {hasFace && <OverlayLegend hasCrop hasSpec />}
                </div>
                <div className="pc-results__checks">
                  <CheckList checks={analysis.checks} />
                </div>
              </div>

              <div className="pc-fixbar">
                {hasFace ? (
                  <>
                    <label className="editor-check">
                      <input type="checkbox" checked={makeBg} onChange={(e) => setMakeBg(e.target.checked)} data-testid="pc-make-bg" />
                      Make the background plain {target.background.kind === 'colour' ? target.backgroundHex : target.backgroundHex === '#ffffff' ? 'white' : 'light grey'} (loads a 4.6 MB on-device model the first time)
                    </label>
                    {analysis.faces.length > 1 && <p className="pc-note pc-note--warn">More than one face was found. The fix uses the largest face.</p>}
                    <div className="pc-fixbar__buttons pc-actions">
                      <button type="button" className="tool-btn tool-btn--primary pc-bigbtn" onClick={() => void fix()} disabled={Boolean(busy)} data-testid="pc-fix">
                        <Wand2 size={18} aria-hidden="true" /> Fix it for me
                      </button>
                      <button type="button" className="tool-btn tool-btn--secondary" onClick={reset} disabled={Boolean(busy)}>
                        <RotateCcw size={16} aria-hidden="true" /> Try another photo
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="pc-fixbar__buttons">
                    <p className="pc-note pc-note--warn">No face was found, so the photo cannot be fixed automatically. Use a clear, front-facing photo.</p>
                    <button type="button" className="tool-btn tool-btn--primary" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Try another photo</button>
                  </div>
                )}
              </div>
            </>
          )}

          {fixed && (
            <>
              <div className={`pc-summary ${fixed.summary.fail || fixed.summary.warn ? 'pc-summary--warn' : 'pc-summary--good'}`} role="status" data-testid="pc-after-summary">
                <ScanFace size={22} aria-hidden="true" />
                <div>
                  <strong>{fixed.summary.pass} of {fixed.summary.total} checks passed after the fix</strong>
                  <span>{fixed.width} × {fixed.height} px · {formatBytes(fixed.bytes)}{fixed.reached ? '' : ' · outside the size limit'}</span>
                </div>
              </div>
              {fixed.filled && <p className="pc-note pc-note--warn">The photo was too tight, so the edges were filled with the background colour. A photo with more space around the head works better.</p>}
              <div className="pc-compare">
                <figure>
                  <Preview url={loaded.previewUrl} alt="Your original photo" width={analysis.frameW} height={analysis.frameH} />
                  <figcaption>Before</figcaption>
                </figure>
                <figure>
                  <Preview url={fixed.url} alt="Your fixed photo with guides" width={fixed.width} height={fixed.height}>
                    {fixed.analysis.measure && afterLayout && (
                      <FaceOverlay width={fixed.width} height={fixed.height} measure={fixed.analysis.measure} spec={afterLayout} />
                    )}
                  </Preview>
                  <figcaption>After</figcaption>
                </figure>
              </div>
              <OverlayLegend hasSpec />
              <div className="pc-fixbar__buttons pc-actions">
                <button type="button" className="tool-btn tool-btn--primary pc-bigbtn" onClick={download} data-testid="pc-download">
                  <Download size={18} aria-hidden="true" /> Download photo
                </button>
                <button type="button" className="tool-btn tool-btn--secondary" onClick={() => setFixed(null)}>Back to the checks</button>
                <button type="button" className="tool-btn tool-btn--secondary" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Another photo</button>
              </div>
              <CheckList checks={fixed.checks} label="Checks on the fixed photo" />
              <p className="editor-hint">
                Need a signature and documents too? <Link href={KIT_BUILDER_PATH}>Build your whole application kit <ArrowRight size={14} aria-hidden="true" style={{ display: 'inline' }} /></Link>
              </p>
            </>
          )}
        </section>
      )}

      <p className="editor-hint">Your photo stays on this device. The face model (about 0.5 MB) and its code (about 1.3 MB) load from Squeezo once and are then cached.</p>
    </div>
  );
}
