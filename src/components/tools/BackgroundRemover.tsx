'use client';

import { useEffect, useRef, useState } from 'react';
import { Archive, Download, ImagePlus, Loader2, X } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { backgroundRemovalExamples } from '@/data/background-removal';
import { downloadFilesAsZip, replaceFileExtension, triggerBlobDownload } from '@/lib/image-engine/download';
import type { DetectedFormat } from '@/lib/image-engine/types';
import { exportCutout, type Background, type ExportFormat, type Stroke } from '@/lib/background-removal/cutout';
import type { MaskResult, Quality, WorkerRequest, WorkerResponse } from '@/lib/background-removal/protocol';
import { HQ_MODEL, supportsHighQuality } from '@/lib/background-removal/high-quality';
import { DropZone } from './shared/DropZone';
import { CutoutEditor } from './shared/CutoutEditor';

type ImageJob = {
  id: string;
  file: File;
  status: 'queued' | 'processing' | 'ready' | 'error' | 'cancelled';
  result?: MaskResult;
  error?: string;
  strokes: Stroke[];
  redo: Stroke[];
};

const allowedFormats: DetectedFormat[] = ['jpeg', 'png', 'webp', 'avif'];
const maxBatch = 8;
const { original, cutout } = backgroundRemovalExamples;
const initialColor = '#ffffff';
const supportedFormats = 'image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif';
const QUALITY_KEY = 'squeezo:cutout-quality';
const hqMegabytes = Math.round(HQ_MODEL.bytes / 1_000_000);
let nextId = 0;

export function BackgroundRemover() {
  const [images, setImages] = useState<ImageJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [background, setBackground] = useState<Background>('transparent');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [hqSupported, setHqSupported] = useState(false);
  const [quality, setQuality] = useState<Quality>('standard');
  const [hqFellBack, setHqFellBack] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const batchRef = useRef<AbortController | null>(null);
  const activeImage = images.find((image) => image.id === selectedId && image.status === 'ready');
  const readyImages = images.filter((image) => image.status === 'ready');
  const hasRetry = images.some((image) => image.status === 'cancelled' || image.status === 'error');

  function terminateWorker() {
    workerRef.current?.terminate();
    workerRef.current = null;
  }

  useEffect(() => () => {
    batchRef.current?.abort();
    workerRef.current?.terminate();
  }, []);

  useEffect(() => {
    let active = true;
    void supportsHighQuality().then((supported) => {
      if (!active || !supported) return;
      setHqSupported(true);
      let saved: string | null = null;
      try { saved = localStorage.getItem(QUALITY_KEY); } catch { /* storage blocked */ }
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
      setQuality(saved === 'standard' || saved === 'high' ? saved : saveData ? 'standard' : 'high');
    });
    return () => { active = false; };
  }, []);

  function chooseQuality(next: Quality) {
    setQuality(next);
    try { localStorage.setItem(QUALITY_KEY, next); } catch { /* storage blocked */ }
  }

  function runWorker(file: File, signal: AbortSignal) {
    return new Promise<MaskResult>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Cancelled', 'AbortError'));
        return;
      }
      const worker = (workerRef.current ??= new Worker(
        new URL('../../lib/background-removal/segment.worker.ts', import.meta.url),
        { type: 'module' },
      ));

      const finish = () => {
        window.clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        worker.onmessage = null;
        worker.onerror = null;
      };
      const abort = () => {
        finish();
        terminateWorker();
        reject(new DOMException('Cancelled', 'AbortError'));
      };
      const expire = () => {
        finish();
        terminateWorker();
        reject(new Error('Background removal took too long. Try again or choose a smaller image.'));
      };
      // Restarted on every progress message, so a slow one-time model download is not cut off.
      let timeout = window.setTimeout(expire, 120_000);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        if (message.type === 'status') {
          setStatus(message.message);
          window.clearTimeout(timeout);
          timeout = window.setTimeout(expire, 120_000);
          return;
        }
        finish();
        if (message.type === 'result') resolve(message);
        else if (message.type === 'error') {
          if (message.restartWorker) terminateWorker();
          reject(new Error(message.message));
        }
      };
      worker.onerror = (event) => {
        event.preventDefault();
        finish();
        terminateWorker();
        reject(new Error('This browser could not start the background remover. Try a current browser.'));
      };
      worker.postMessage({ file, quality: hqSupported ? quality : 'standard' } satisfies WorkerRequest);
    });
  }

  function updateImage(id: string, update: (image: ImageJob) => ImageJob) {
    setImages((previous) => previous.map((image) => image.id === id ? update(image) : image));
  }

  async function processImages(batch: ImageJob[]) {
    if (!batch.length || batchRef.current) return;
    const controller = new AbortController();
    batchRef.current = controller;
    setRunning(true);
    setError('');
    try {
      for (const [index, image] of batch.entries()) {
        if (controller.signal.aborted) break;
        updateImage(image.id, (previous) => ({ ...previous, status: 'processing', error: undefined }));
        setStatus(batch.length === 1 ? 'Opening image…' : `Opening image ${index + 1} of ${batch.length}…`);
        try {
          const result = await runWorker(image.file, controller.signal);
          if (controller.signal.aborted) break;
          updateImage(image.id, (previous) => ({ ...previous, status: 'ready', result }));
          setHqFellBack(hqSupported && quality === 'high' && result.quality === 'standard');
          setSelectedId((previous) => previous ?? image.id);
        } catch (reason) {
          if (controller.signal.aborted) break;
          updateImage(image.id, (previous) => ({
            ...previous, status: 'error', error: reason instanceof Error ? reason.message : 'Background removal failed.',
          }));
        }
      }
    } finally {
      if (batchRef.current === controller) {
        batchRef.current = null;
        setRunning(false);
        setStatus('');
      }
    }
  }

  function addImages(files: File[]) {
    if (batchRef.current || saving) return;
    const incoming = files.slice(0, maxBatch - images.length).map<ImageJob>((file) => ({
      id: String(++nextId), file, status: 'queued', strokes: [], redo: [],
    }));
    if (!incoming.length) return;
    setImages((previous) => [...previous, ...incoming]);
    void processImages(incoming);
  }

  async function trySample() {
    if (loadingSample || images.length) return;
    setLoadingSample(true);
    setError('');
    try {
      const response = await fetch(original.path);
      if (!response.ok) throw new Error();
      addImages([new File([await response.blob()], 'coffee-beans.webp', { type: 'image/webp' })]);
    } catch {
      setError('The sample could not load. Try again or choose your own image.');
    } finally {
      setLoadingSample(false);
    }
  }

  function selectImage(id: string) {
    setSelectedId(id);
    if (window.matchMedia('(max-width: 767px)').matches) {
      previewRef.current?.scrollIntoView({ block: 'start' });
    }
  }

  function cancel() {
    const batch = batchRef.current;
    batchRef.current = null;
    batch?.abort();
    setImages((previous) => previous.map((image) => (
      image.status === 'processing' || image.status === 'queued' ? { ...image, status: 'cancelled' } : image
    )));
    setRunning(false);
    setStatus('');
  }

  async function save(outputs: ImageJob[], zip: boolean) {
    if (saving || !outputs.length) return;
    setSaving(true);
    setError('');
    try {
      const entries = [];
      for (const image of outputs) {
        if (!image.result) continue;
        entries.push({
          filename: replaceFileExtension(image.file.name, format === 'jpeg' ? 'jpg' : format, '-cutout'),
          blob: await exportCutout(image.file, image.result.mask, image.strokes, background, format),
        });
      }
      if (zip) await downloadFilesAsZip(entries, 'squeezo-cutouts.zip');
      else if (entries[0]) triggerBlobDownload(entries[0].blob, entries[0].filename);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the images.');
    } finally {
      setSaving(false);
    }
  }

  function remove(id: string) {
    const remaining = images.filter((image) => image.id !== id);
    setImages(remaining);
    if (id === selectedId) setSelectedId(remaining.find((image) => image.status === 'ready')?.id ?? null);
  }

  return (
    <div className="cutout-workspace">
      {hqSupported && (
        <fieldset className="cutout-quality">
          <legend>Edge detail</legend>
          <div className="segmented">
            <button type="button" aria-pressed={quality === 'standard'} disabled={running}
              onClick={() => chooseQuality('standard')}>Standard</button>
            <button type="button" aria-pressed={quality === 'high'} disabled={running}
              onClick={() => chooseQuality('high')}>High</button>
          </div>
          <p>{hqFellBack && quality === 'high'
            ? 'High detail could not load on this device, so the standard model was used.'
            : quality === 'high'
              ? `Sharper hair and fine edges. Downloads a ${hqMegabytes} MB model once, then works offline.`
              : 'Fast and light. Good for simple subjects on plain backgrounds.'}</p>
        </fieldset>
      )}
      <div className={images.length === 0 ? 'cutout-start' : 'cutout-add'}>
        <DropZone
          accept={supportedFormats}
          allowedFormats={allowedFormats}
          formatHint="JPG, PNG, WebP, AVIF · Up to 8 images"
          compact={images.length > 0}
          maxFiles={Math.max(1, maxBatch - images.length)}
          disabled={running || loadingSample || saving || images.length >= maxBatch}
          onFilesAccepted={addImages}
        />
        {images.length === 0 && (
          <div className="cutout-example">
            <div className="cutout-example-photos">
              <figure>
                <figcaption>Original</figcaption>
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={original.path} alt={original.alt} width={original.width} height={original.height} />
                </div>
              </figure>
              <figure>
                <figcaption>Cutout</figcaption>
                <div className="tool-checkerboard">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cutout.path} alt={cutout.alt} width={cutout.width} height={cutout.height} />
                </div>
              </figure>
            </div>
            <button type="button" disabled={loadingSample} className="tool-btn tool-btn--secondary" onClick={() => void trySample()}>
              {loadingSample ? 'Opening sample…' : 'Try a sample'}
            </button>
          </div>
        )}
      </div>
      {running && (
        <div className="cutout-progress">
          <span role="status"><Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" />{status}</span>
          <button type="button" className="tool-btn tool-btn--secondary" onClick={cancel}>Cancel</button>
        </div>
      )}
      {error && <p role="alert" className="tool-alert-error rounded-lg p-3 break-words">{error}</p>}
      {activeImage?.result && (
        <div className="cutout-result" ref={previewRef}>
          <CutoutEditor
            key={activeImage.id}
            file={activeImage.file}
            mask={activeImage.result.mask}
            width={activeImage.result.width}
            height={activeImage.result.height}
            background={background}
            strokes={activeImage.strokes}
            redo={activeImage.redo}
            onStroke={(stroke) => updateImage(activeImage.id, (image) => ({ ...image, strokes: [...image.strokes, stroke], redo: [] }))}
            onUndo={() => updateImage(activeImage.id, (image) => ({
              ...image, strokes: image.strokes.slice(0, -1), redo: [...image.redo, image.strokes.at(-1)!],
            }))}
            onRedo={() => updateImage(activeImage.id, (image) => ({
              ...image, strokes: [...image.strokes, image.redo.at(-1)!], redo: image.redo.slice(0, -1),
            }))}
          />
          <div className="cutout-export">
            <fieldset>
              <legend>Background</legend>
              <div className="cutout-options">
                <button type="button" className="tool-chip" aria-pressed={background === 'transparent'}
                  onClick={() => { setBackground('transparent'); if (format === 'jpeg') setFormat('png'); }}>Transparent</button>
                <button type="button" className="tool-chip" aria-pressed={background === initialColor}
                  onClick={() => setBackground(initialColor)}>White</button>
                <input className="cutout-color" type="color" aria-label="Custom background color" title="Custom background color"
                  value={background === 'transparent' ? initialColor : background}
                  onChange={(event) => setBackground(event.target.value)} />
              </div>
            </fieldset>
            <div className="cutout-format">
              <label htmlFor="cutout-format">Download format</label>
              <Select id="cutout-format" value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="jpeg" disabled={background === 'transparent'}>JPG</option>
              </Select>
            </div>
            <div className="cutout-downloads">
              <button type="button" className="tool-btn tool-btn--primary" disabled={saving}
                onClick={() => void save([activeImage], false)}>
                <Download size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'Download image'}
              </button>
              {readyImages.length > 1 && (
                <button type="button" className="tool-btn tool-btn--secondary" disabled={saving || running}
                  onClick={() => void save(readyImages, true)}>
                  <Archive size={16} aria-hidden="true" /> Download ZIP
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {images.length > 0 && (
        <section className="cutout-files" aria-label="Selected images">
          <div className="cutout-file-toolbar">
            <strong>{readyImages.length} of {images.length} ready</strong>
            {!running && !saving && hasRetry && (
              <button className="tool-btn tool-btn--secondary" type="button" onClick={() => {
                const retry = images.filter((image) => image.status === 'error' || image.status === 'cancelled');
                setImages((previous) => previous.map((image) => retry.includes(image) ? { ...image, status: 'queued' } : image));
                void processImages(retry);
              }}>Retry unfinished</button>
            )}
          </div>
          <ul>
            {images.map((image) => (
              <li key={image.id} data-testid="cutout-file">
                <div className="cutout-file-name">
                  <strong title={image.file.name}>{image.file.name}</strong>
                  {image.status !== 'ready' && <span>{image.error ?? { queued: 'Waiting', processing: 'Removing background…', error: 'Could not process', cancelled: 'Cancelled' }[image.status]}</span>}
                </div>
                <div className="cutout-file-actions">
                  {image.status === 'ready' && images.length > 1 && (
                    <button type="button" className="tool-btn tool-btn--secondary" aria-pressed={image.id === selectedId}
                      onClick={() => selectImage(image.id)}><ImagePlus size={16} aria-hidden="true" /> Edit</button>
                  )}
                  <button type="button" className="tool-btn tool-btn--secondary" disabled={running || saving}
                    aria-label={`Remove ${image.file.name}`} onClick={() => remove(image.id)}><X size={16} aria-hidden="true" /></button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
