'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, RotateCw, Upload, X } from 'lucide-react';
import { formatBytes, triggerBlobDownload } from '@/lib/image-engine/download';
import type { PageChoice, PdfJob, PdfReply } from '@/lib/pdf/organize';
import styles from './PdfOrganizer.module.css';

type Row = PageChoice & { selected: boolean };
const WINDOW_SIZE = 20;
const rowId = (page: Row) => page.source + '-' + page.index;

function Preview({ file, index, turn }: { file: File; index: number; turn: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('Loading page…');

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const canvas = ref.current!;
    setStatus('Loading page…');
    async function draw() {
      const { openPdf } = await import('@/lib/pdf/pdfjs');
      if (cancelled) return;
      const { doc, destroy } = await openPdf(new Uint8Array(await file.arrayBuffer()));
      if (cancelled) { destroy(); return; }
      dispose = destroy;
      const page = await doc.getPage(index + 1);
      if (cancelled) return;
      const rotation = (page.rotate + turn) % 360;
      const base = page.getViewport({ scale: 1, rotation });
      const viewport = page.getViewport({ scale: Math.min(2, 900 / Math.max(base.width, base.height)), rotation });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const render = page.render({ canvas, viewport });
      dispose = () => { render.cancel(); destroy(); };
      await render.promise;
      if (!cancelled) setStatus('');
    }
    void draw().catch(() => { if (!cancelled) setStatus('Preview unavailable. Check the downloaded page before using it.'); });
    return () => { cancelled = true; dispose?.(); canvas.width = canvas.height = 0; };
  }, [file, index, turn]);

  return (
    <>
      {status && <p role="status">{status}</p>}
      <canvas hidden={!!status} ref={ref} className={styles.preview} role="img" aria-label={'Preview of page ' + (index + 1)} />
    </>
  );
}

export function PdfOrganizer() {
  const input = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [start, setStart] = useState(0);
  const [split, setSplit] = useState(false);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<Blob>();
  const [filename, setFilename] = useState('organized');
  const selected = rows.filter(p => p.selected);
  const extension = split ? '.zip' : '.pdf';

  useEffect(() => () => { worker.current?.terminate(); }, []);

  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    setBusy('');
  }

  function update(next: Row[]) {
    setRows(next);
    setError('');
    setResult(undefined);
  }

  function run(job: PdfJob) {
    if (worker.current) return;
    setBusy(job.action === 'inspect' ? 'Checking documents…' : 'Creating files…');
    setError('');
    setResult(undefined);
    const fail = () => {
      cancel();
      setError('Could not start or finish PDF processing. Try a smaller document or reload this page.');
    };
    try {
      const active = new Worker(new URL('../../lib/pdf/organize-worker.ts', import.meta.url), { type: 'module' });
      worker.current = active;
      active.onmessage = ({ data }: MessageEvent<PdfReply>) => {
        if (active !== worker.current) return;
        cancel();
        if ('error' in data) setError(job.action === 'inspect' ? data.error + ' No new files were added.' : data.error);
        else if ('result' in data) setResult(data.result);
        else {
          const added = data.counts.flatMap((count, offset) =>
            Array.from({ length: count }, (_, index) => ({ source: files.length + offset, index, turn: 0, selected: true })));
          setFiles([...files, ...job.files]);
          update([...rows, ...added]);
        }
      };
      active.onerror = () => { if (worker.current === active) fail(); };
      active.postMessage(job);
    } catch { fail(); }
  }

  function add(list: FileList | null) {
    if (!list?.length || worker.current) return;
    setResult(undefined);
    const picked = Array.from(list);
    if ([...files, ...picked].reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) {
      setError('Choose up to 100 MiB in total to limit memory use.');
      return;
    }
    setPreview('');
    run({ action: 'inspect', files: picked });
  }

  function remove(source: number) {
    setStart(0);
    setPreview('');
    setFiles(files.filter((_, i) => i !== source));
    update(rows.filter(p => p.source !== source).map(p => p.source > source ? { ...p, source: p.source - 1 } : p));
  }

  function move(from: number, to: number) {
    const next = rows.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setStart(Math.floor(to / WINDOW_SIZE) * WINDOW_SIZE);
    update(next);
  }

  function download() {
    const base = filename.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim().replace(/\.(zip|pdf)$/i, '').replace(/^\.+|\.+$/g, '');
    if (result) triggerBlobDownload(result, (base || 'organized') + extension);
  }

  return (
    <div className={'tool-panel ' + styles.panel}>
      <div
        className={files.length ? styles.bar : 'tool-dropzone' + (dragging ? ' is-drag' : '')}
        onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
      >
        <input hidden ref={input} type="file" multiple disabled={!!busy} data-testid="file-input" accept="application/pdf,.pdf"
          onChange={e => { add(e.target.files); e.target.value = ''; }} />
        <div className={files.length ? styles.bar : 'tool-dropzone__content'}>
          <button type="button" className={files.length ? 'tool-btn tool-btn--secondary' : 'tool-btn tool-btn--primary'} disabled={!!busy} onClick={() => input.current?.click()}>
            <Upload size={18} aria-hidden />{files.length ? 'Add PDFs' : 'Choose PDFs'}
          </button>
          {files.length ? (
            <button type="button" className="tool-btn tool-btn--secondary" disabled={!!busy}
              onClick={() => { setFiles([]); update([]); setStart(0); setPreview(''); setFilename('organized'); setSplit(false); }}>Reset</button>
          ) : <p className="tool-dropzone__hint">or drop PDFs here · Up to 100 MiB total</p>}
        </div>
      </div>
      {error && <p role="alert" className="pdfc-invalid">{error}</p>}
      <p className="editor-hint">Use plain PDFs only. Keep signed originals. The new files omit clickable links and may lose bookmarks, tags, attachments and metadata.</p>
      {files.length > 0 && (
        <>
          <div>
            {files.map((file, i) => (
              <div className={styles.bar} key={i}>
                <strong className={styles.title}>{i + 1}. {file.name}</strong>
                <span>{formatBytes(file.size)}</span>
                <button className="tool-btn tool-btn--secondary" disabled={!!busy} aria-label={'Remove file ' + (i + 1)} onClick={() => remove(i)}><X size={16} aria-hidden /></button>
              </div>
            ))}
          </div>
          <div className={styles.bar}>
            <h2 className={styles.title} aria-live="polite">{selected.length} of {rows.length} selected</h2>
            <button className="tool-btn tool-btn--secondary" disabled={!!busy} onClick={() => update(rows.map(p => ({ ...p, selected: selected.length !== rows.length })))}>
              {selected.length === rows.length ? 'Clear selection' : 'Select all'}
            </button>
          </div>
          {rows.length > WINDOW_SIZE && (
            <div className={styles.bar}>
              <label className={styles.title} htmlFor="pdf-page-group">Show positions</label>
              <select id="pdf-page-group" className="tool-select" value={start}
                onChange={e => { setStart(Number(e.target.value)); setPreview(''); }}>
                {Array.from({ length: Math.ceil(rows.length / WINDOW_SIZE) }, (_, i) => (
                  <option key={i} value={i * WINDOW_SIZE}>
                    {i * WINDOW_SIZE + 1}–{Math.min(rows.length, (i + 1) * WINDOW_SIZE)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <ol key={start} className={styles.pages} aria-label="Page order" start={start + 1}>
            {rows.slice(start, start + WINDOW_SIZE).map((page, offset) => {
              const position = start + offset;
              const id = rowId(page);
              const label = 'File ' + (page.source + 1) + ' · Page ' + (page.index + 1);
              const change = (patch: Partial<Row>) => update(rows.map(p => p === page ? { ...p, ...patch } : p));
              return (
                <li key={id}>
                  <div className={styles.bar}>
                    <label className={'editor-check ' + styles.title}>
                      <input type="checkbox" checked={page.selected} disabled={!!busy} onChange={() => change({ selected: !page.selected })} />
                      {label}{page.turn > 0 && ' · +' + page.turn + '°'}
                    </label>
                    <div className={styles.controls}>
                      <button className="tool-btn tool-btn--secondary" aria-expanded={preview === id} aria-label={'Preview ' + label}
                        onClick={() => setPreview(preview === id ? '' : id)}>{preview === id ? 'Hide' : 'Preview'}</button>
                      <button className="tool-btn tool-btn--secondary" disabled={!!busy} title="Rotate clockwise" aria-label={'Rotate ' + label} onClick={() => change({ turn: (page.turn + 90) % 360 })}><RotateCw aria-hidden size={17} /></button>
                      <button className="tool-btn tool-btn--secondary" disabled={!!busy || position === 0} title="Move earlier" aria-label={'Move ' + label + ' earlier'} onClick={() => move(position, position - 1)}><ArrowUp aria-hidden size={17} /></button>
                      <button className="tool-btn tool-btn--secondary" disabled={!!busy || position === rows.length - 1} title="Move later" aria-label={'Move ' + label + ' later'} onClick={() => move(position, position + 1)}><ArrowDown aria-hidden size={17} /></button>
                    </div>
                  </div>
                  {preview === id && <Preview file={files[page.source]} index={page.index} turn={page.turn} />}
                </li>
              );
            })}
          </ol>
          <div className={styles.bar} role="group" aria-label="Export format">
            {[false, true].map(value => (
              <button key={String(value)} className={'tool-chip' + (value === split ? ' is-active' : '')} aria-pressed={value === split} disabled={!!busy}
                onClick={() => { setSplit(value); setResult(undefined); }}>{value ? 'Separate PDFs (ZIP)' : 'One PDF'}</button>
            ))}
          </div>
          <label className={styles.bar}>
            File name
            <input className={'tool-input ' + styles.title} value={filename} maxLength={100} onChange={e => setFilename(e.target.value)} />
            {extension}
          </label>
          {!busy && (result ? (
            <div className={styles.bar}>
              <button className="tool-btn tool-btn--primary" onClick={download}><Download aria-hidden size={18} />Download {split ? 'ZIP' : 'PDF'}</button>
              <p role="status">{selected.length} {selected.length === 1 ? 'page' : 'pages'} · {formatBytes(result.size)}</p>
            </div>
          ) : (
            <button disabled={!selected.length} className="tool-btn tool-btn--primary"
              onClick={() => run({ action: split ? 'split' : 'join', files, pages: selected })}>
              {split ? 'Create ZIP' : 'Create PDF'}
            </button>
          ))}
        </>
      )}
      {busy && <div className={styles.bar}><span role="status">{busy}</span><button className="tool-btn tool-btn--secondary" onClick={cancel}>Cancel</button></div>}
    </div>
  );
}
