'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileText, Upload, X } from 'lucide-react';
// The PDF engine (pdf-lib, pdf.js) loads only when a file is compressed, keeping the page light.
import type { CompressPdfResult } from '@/lib/pdf/compress';
import { triggerBlobDownload } from '@/lib/image-engine/download';
import { trackEvent } from '@/lib/analytics';

type KbUnit = 1000 | 1024;
type PresetId = '100' | '200' | '300' | '500' | '1mb' | 'custom';

const PRESETS: Array<{ id: Exclude<PresetId, 'custom'>; kb: (unit: KbUnit) => number }> = [
  { id: '100', kb: () => 100 },
  { id: '200', kb: () => 200 },
  { id: '300', kb: () => 300 },
  { id: '500', kb: () => 500 },
  { id: '1mb', kb: (unit) => unit },
];

const MAX_INPUT_BYTES = 100 * 1024 * 1024;

const sizeUnit = (unit: KbUnit) => unit === 1000 ? 'KB' : 'KiB';
const bigUnit = (unit: KbUnit) => unit === 1000 ? 'MB' : 'MiB';
const formatBytes = (bytes: number) => `${bytes.toLocaleString('en-US')} bytes`;

function formatKb(bytes: number, unit: KbUnit) {
  const kb = bytes / unit;
  return kb >= 100 ? kb.toFixed(0) : kb.toFixed(1);
}

function formatSize(bytes: number, unit: KbUnit) {
  if (bytes >= unit * unit) return `${(bytes / (unit * unit)).toFixed(2)} ${bigUnit(unit)}`;
  return `${formatKb(bytes, unit)} ${sizeUnit(unit)}`;
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.name === 'PdfCompressError') return error.message;
  if ((error as Error)?.name === 'AbortError') return 'Cancelled.';
  return 'Something went wrong while compressing this file. Try a smaller PDF or another browser.';
}

function PagePreview({ blob }: { blob: Blob }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    setFailed(false);
    (async () => {
      try {
        const { openPdf } = await import('@/lib/pdf/pdfjs');
        const { doc, destroy } = await openPdf(new Uint8Array(await blob.arrayBuffer()));
        cleanup = destroy;
        const page = await doc.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, 520 / base.width) * (window.devicePixelRatio > 1 ? 1.5 : 1) });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; cleanup?.(); };
  }, [blob]);

  return failed
    ? <p className="editor-hint">The preview could not be drawn, but the file downloads normally.</p>
    : <canvas ref={canvasRef} className="pdfc-preview" role="img" aria-label="Preview of the first page of the PDF" />;
}

export function PdfCompressor() {
  const [file, setFile] = useState<File | null>(null);
  const [unit, setUnit] = useState<KbUnit>(1024);
  const [preset, setPreset] = useState<PresetId>('200');
  const [custom, setCustom] = useState('');
  const [grayscale, setGrayscale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ data: CompressPdfResult; targetBytes: number; unit: KbUnit; name: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // A link such as ?kb=200 (from the notice reader) chooses the target.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kb = Number(params.get('kb'));
    const linkUnit: KbUnit = params.get('unit') === '1000' ? 1000 : 1024;
    if (!Number.isFinite(kb) || kb < 1 || kb > 102_400) return;
    setUnit(linkUnit);
    const match = PRESETS.find((p) => p.kb(linkUnit) === kb);
    if (match) setPreset(match.id);
    else { setPreset('custom'); setCustom(String(Math.round(kb * 100) / 100)); }
  }, []);

  const targetKb = preset === 'custom' ? Number(custom) : (PRESETS.find((p) => p.id === preset)?.kb(unit) ?? 200);
  const targetValid = Number.isFinite(targetKb) && targetKb >= 5 && targetKb <= 102_400 &&
    (preset !== 'custom' || /^\d+(?:\.\d{1,2})?$/.test(custom));
  // Treat the displayed maximum as inclusive. Round a fractional byte down, never over it.
  const targetBytes = Math.floor(Math.round(targetKb * 100) * unit / 100);
  const targetLabel = `${targetKb} ${sizeUnit(unit)}`;

  function choose(files: FileList | File[] | null | undefined) {
    const picked = files?.[0];
    if (!picked) return;
    setResult(null);
    setError(null);
    setFile(null);
    if (picked.size > MAX_INPUT_BYTES) { setError('This file is larger than 100 MiB. Split it into smaller parts first.'); return; }
    if (!/\.(pdf|jpe?g|png)$/i.test(picked.name) && !/^(application\/pdf|image\/(jpeg|png))$/.test(picked.type)) {
      setError('Choose a PDF, JPG or PNG file.');
      return;
    }
    setFile(picked);
  }

  async function run() {
    if (!file || !targetValid) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true); setError(null); setResult(null); setProgress(0);
    const started = performance.now();
    try {
      const { compressPdfToTarget } = await import('@/lib/pdf/compress');
      const data = await compressPdfToTarget(file, {
        targetBytes, grayscale, signal: controller.signal, onProgress: setProgress,
      });
      setResult({ data, targetBytes, unit, name: file.name });
      trackEvent({ name: 'process_success', tool: 'compress-pdf-to-kb', format: data.mode, durationMs: Math.round(performance.now() - started), count: data.pageCount });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setError(describeError(e));
        trackEvent({ name: 'process_error', tool: 'compress-pdf-to-kb', errorType: (e as Error)?.name });
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function download() {
    if (!result) return;
    const base = result.name.replace(/\.[^.]+$/, '') || 'document';
    const originalName = /\.pdf$/i.test(result.name) ? result.name : `${base}.pdf`;
    triggerBlobDownload(result.data.blob, result.data.originalUnchanged ? originalName : `${base}-compressed.pdf`);
    trackEvent({ name: 'file_download', tool: 'compress-pdf-to-kb', format: 'pdf' });
  }

  const data = result?.data;
  const rUnit = result?.unit ?? unit;

  return (
    <div className="pdfc">
      <div className="pdfc-panel tool-panel">
        <div className="pdfc-step">
          <h2 className="pdfc-step__title"><span>1</span> Choose your file</h2>
          <div
            className={`tool-dropzone ${dragging ? 'is-drag' : ''}`}
            onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) choose(e.dataTransfer.files); }}
          >
            <input ref={inputRef} type="file" hidden accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" data-testid="file-input"
              disabled={busy} onChange={(e) => { choose(e.target.files); e.target.value = ''; }} />
            <div className="tool-dropzone__content">
              <span className="tool-dropzone__icon"><Upload size={20} aria-hidden="true" /></span>
              <button type="button" className="tool-btn tool-btn--primary tool-dropzone__button" disabled={busy}
                onClick={() => inputRef.current?.click()}>
                {file ? 'Choose a different file' : 'Choose a PDF'}
              </button>
              <p className="tool-dropzone__hint">
                <span className="tool-dropzone__drag-hint">or drop here · </span>
                PDF, or a JPG/PNG photo of a document
              </p>
            </div>
          </div>
          {file && (
            <p className="pdfc-file" role="status">
              <FileText size={16} aria-hidden="true" />
              <span className="pdfc-file__name">{file.name}</span>
              <strong>{formatSize(file.size, unit)}</strong>
              <button type="button" className="nr-icon-btn" aria-label="Remove this file" disabled={busy}
                onClick={() => { setFile(null); setResult(null); setError(null); }}>
                <X size={14} aria-hidden="true" />
              </button>
            </p>
          )}
        </div>

        <div className="pdfc-step">
          <h2 className="pdfc-step__title"><span>2</span> Pick the size limit</h2>
          <div className="editor-field">
            <span className="editor-field__label" id="pdfc-target-label">Maximum file size</span>
            <div className="editor-chips" role="group" aria-labelledby="pdfc-target-label">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className={`tool-chip ${preset === p.id ? 'is-active' : ''}`}
                  aria-pressed={preset === p.id} disabled={busy} onClick={() => { setPreset(p.id); setResult(null); }}>{p.id === '1mb' ? `1 ${bigUnit(unit)}` : `${p.id} ${sizeUnit(unit)}`}</button>
              ))}
              <button type="button" className={`tool-chip ${preset === 'custom' ? 'is-active' : ''}`}
                aria-pressed={preset === 'custom'} disabled={busy} onClick={() => { setPreset('custom'); setResult(null); }}>Other</button>
            </div>
          </div>
          {preset === 'custom' && (
            <div className="editor-field">
              <label htmlFor="pdfc-custom">Size limit in {sizeUnit(unit)}</label>
              <div className="pdfc-custom">
                <input id="pdfc-custom" className="tool-input" type="number" inputMode="decimal" min={5} step="any" placeholder="e.g. 150"
                  disabled={busy} value={custom} onChange={(e) => { setCustom(e.target.value); setResult(null); }} />
                <span className="nr-unit">{sizeUnit(unit)}</span>
              </div>
              {custom !== '' && !targetValid && <p role="alert" className="pdfc-invalid">Enter 5 to 102,400 {sizeUnit(unit)} with up to two decimal places.</p>}
            </div>
          )}
          <div className="editor-field">
            <span className="editor-field__label" id="pdfc-unit-label">Which byte limit does your form use?</span>
            <div className="editor-chips" role="group" aria-labelledby="pdfc-unit-label">
              <button type="button" className={`tool-chip ${unit === 1024 ? 'is-active' : ''}`} aria-pressed={unit === 1024} disabled={busy} onClick={() => { setUnit(1024); setResult(null); }}>1 KiB = 1,024 bytes</button>
              <button type="button" className={`tool-chip ${unit === 1000 ? 'is-active' : ''}`} aria-pressed={unit === 1000} disabled={busy} onClick={() => { setUnit(1000); setResult(null); }}>1 KB = 1,000 bytes</button>
            </div>
            <p className="editor-hint">Some forms write KB for either unit. Follow the form’s byte limit when it gives one. If the unit is unclear, the 1,000-byte option sets the smaller limit. {targetValid && <strong>Maximum: {formatBytes(targetBytes)}.</strong>}</p>
          </div>
          <label className="editor-check">
            <input type="checkbox" checked={grayscale} disabled={busy} onChange={(e) => { setGrayscale(e.target.checked); setResult(null); }} />
            <span><strong>Black and white</strong> (applies if pages are redrawn)</span>
          </label>
        </div>

        <div className="pdfc-step">
          <h2 className="pdfc-step__title"><span>3</span> Compress</h2>
          <p className="editor-hint">Keep the original for signed or interactive PDFs. If a PDF needs rewriting, digital signatures can become invalid and form fields, links or attachments may be lost. This tool does not check whether a PDF is signed.</p>
          <div className="pdfc-run">
            <button type="button" className="tool-btn tool-btn--primary" disabled={!file || busy || !targetValid} onClick={() => void run()}>
              {busy ? 'Compressing…' : targetValid ? `Compress to ${targetLabel} or less` : 'Compress'}
            </button>
            {busy && <button type="button" className="tool-btn tool-btn--secondary" onClick={() => abortRef.current?.abort()}>Cancel</button>}
          </div>
          {busy && (
            <div className="pdfc-progress" role="status">
              <progress max={1} value={progress} aria-label="Compression progress" />
              <span>{Math.round(progress * 100)}%. Working on your device; this can take a minute for long PDFs.</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="tool-alert-error pdfc-alert">
          <AlertCircle size={17} aria-hidden="true" /><span>{error}</span>
        </div>
      )}

      {data && result && (
        <div className="pdfc-result" role="status">
          {data.reachedTarget ? (
            <p className="tool-alert-success pdfc-alert">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>
                {data.originalUnchanged
                  ? `Your PDF already fits the ${formatBytes(result.targetBytes)} limit. Download the unchanged original.${grayscale ? ' Black and white was not applied.' : ''}`
                  : `Done. Your PDF is ${formatBytes(data.bytes)}, within the ${formatBytes(result.targetBytes)} limit.`}
              </span>
            </p>
          ) : (
            <div className="tool-alert-warn pdfc-alert pdfc-alert--stack">
              <strong>This PDF did not fit the {formatBytes(result.targetBytes)} limit.</strong>
              <span>
                The smallest we could make it is {formatBytes(data.bytes)} ({data.pageCount} {data.pageCount === 1 ? 'page' : 'pages'}).
                {!grayscale && ' Turn on Black and white and try again.'}
                {data.pageCount > 1 && ' If the form allows it, upload fewer pages.'}
                {' '}You can also try a larger limit, or download this smaller version if the form accepts it.
              </span>
            </div>
          )}

          <div className="pdfc-stats">
            <div><span>Before</span><strong>{formatSize(file?.size ?? 0, rUnit)}</strong></div>
            <div><span>After</span><strong>{formatSize(data.bytes, rUnit)}</strong><small>{data.bytes.toLocaleString('en-US')} bytes</small></div>
            <div><span>Pages</span><strong>{data.pageCount}</strong></div>
            <div>
              <span>Text</span>
              <strong>{data.mode === 'lossless' ? 'Unchanged' : 'Not selectable'}</strong>
              <small>{data.mode === 'lossless' ? 'Existing text was not redrawn' : 'Pages became pictures'}</small>
            </div>
          </div>

          {data.mode === 'rasterized' && (
            <p className="editor-hint">
              Pages were redrawn at {data.dpi} DPI with JPEG quality {Math.round((data.quality ?? 0) * 100)}%
              {grayscale ? ' in black and white' : ''}.
              {(data.dpi ?? 150) < 100 ? ' Check that small print is still readable.' : ''}
            </p>
          )}

          <div className="pdfc-preview-wrap">
            <PagePreview blob={data.blob} />
          </div>

          <div className="pdfc-download">
            <button type="button" className="tool-btn tool-btn--primary" onClick={download}>
              <Download size={16} aria-hidden="true" /> {data.originalUnchanged ? 'Download original PDF' : 'Download PDF'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
