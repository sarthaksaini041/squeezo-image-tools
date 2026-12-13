'use client';

import { ContinueEditing, useImageSession } from './shared/SessionWorkspace';

import { useEffect, useRef, useState } from 'react';
import { Archive, Copy, Download, ImagePlus, Loader2, X } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { backgroundRemovalExamples } from '@/data/background-removal';
import { downloadFilesAsZip, replaceFileExtension, triggerBlobDownload } from '@/lib/image-engine/download';
import { MAX_DIMENSION, MAX_PIXELS } from '@/lib/image-engine/magic-bytes';
import type { DetectedFormat } from '@/lib/image-engine/types';
import { cutoutExportDimensions, exportCutout, inspectTransparency, type Background, type ExportFormat, type Matte, type Stroke } from '@/lib/background-removal/cutout';
import type { MaskResult, Quality, WorkerRequest, WorkerResponse } from '@/lib/background-removal/protocol';
import { HQ_MODEL, supportsHighQuality } from '@/lib/background-removal/high-quality';
import { DropZone } from './shared/DropZone';
import { CutoutEditor } from './shared/CutoutEditor';

type ImageJob = {
  id: string;
  file: File;
  status: 'queued' | 'processing' | 'ready' | 'error' | 'cancelled';
  result?: MaskResult | (Omit<MaskResult, 'quality'> & { quality: 'original' });
  requestedQuality?: Quality;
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

// An opaque mask multiplies the original alpha by one, not by itself. The editor
// and all exports already composite against the source, including soft pixels.
async function originalMask(file: File) {
  let width: number, height: number;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    ({ width, height } = bitmap);
    bitmap.close();
  } catch {
    // Match the preview and export fallbacks. Read oriented dimensions without
    // allocating an extra full-resolution canvas or retaining the image.
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('This browser could not open the image. Try a PNG or WebP.'));
        img.src = url;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
    } finally {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
      URL.revokeObjectURL(url);
    }
  }
  if (!width || !height || width * height > MAX_PIXELS || Math.max(width, height) > MAX_DIMENSION) {
    throw new Error('This image is too large to edit. Resize it to under 50 megapixels and try again.');
  }
  return { width, height, quality: 'original' as const, mask: { width: 1, height: 1, bytes: new Uint8ClampedArray([255]) } };
}

export function BackgroundRemover() {
  const [keepAlpha, setKeepAlpha] = useState(false);
  const workspace = useImageSession();
  const [images, setImages] = useState<ImageJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [failure, setError] = useState<string | { id: string; strokes: Stroke[]; message: string }>('');
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [checking, setChecking] = useState(false);
  const transferBusy = saving || copying || checking;
  const [inspection, setInspection] = useState<{ id: string; strokes: Stroke[]; message: string } | null>(null);
  const [canCopy, setCanCopy] = useState(false);
  const [copyResult, setCopyResult] = useState<{
    imageId: string; strokes: Stroke[]; background: Background; kind: 'success' | 'error'; message: string;
  } | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const focusRetryAfterCancel = useRef(false);
  const followRetry = useRef(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (running || !focusRetryAfterCancel.current) return;
    focusRetryAfterCancel.current = false;
    if (document.activeElement === document.body) retryButton.current?.focus();
  }, [running]);
  const [background, setBackground] = useState<Background>('transparent');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [hqSupported, setHqSupported] = useState(false);
  const [quality, setQuality] = useState<Quality>('standard');
  // Transfer actions stay focusable while busy; this synchronous lock rejects repeat activations.
  const transferRef = useRef(false);
  const sampleRef = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const followSample = useRef<{ keyboard: boolean; scrollY: number } | null>(null);
  const [sampleReady, setSampleReady] = useState(false);
  useEffect(() => { setSampleReady(true); }, []);
  const sampleButtonRef = useRef<HTMLButtonElement>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const removalFocus = useRef<{ nextId?: string } | null>(null);
  useEffect(() => {
    const pending = removalFocus.current;
    if (!pending) return;
    removalFocus.current = null;
    const target = pending.nextId ? removeButtons.current.get(pending.nextId) : sampleButtonRef.current;
    target?.focus();
  }, [images]);
  const workerRef = useRef<Worker | null>(null);
  const batchRef = useRef<AbortController | null>(null);
  const activeImage = images.find((image) => image.id === selectedId && image.status === 'ready');
  useEffect(() => {
    const pending = followSample.current;
    if (!pending) return;
    if (activeImage) {
      followSample.current = null;
      // Don't follow the sample if the person navigated away while it ran.
      if (document.activeElement !== document.body || Math.abs(window.scrollY - pending.scrollY) > 1) return;
      const preview = previewRef.current;
      if (pending.keyboard) preview?.focus();
      // Replacing the sample button can leave the before/after controls behind the sticky header.
      preview?.querySelector('.cutout-compare')?.scrollIntoView({ block: 'nearest' });
    } else if (!running && images.length > 0) {
      followSample.current = null;
    }
  }, [activeImage, running, images.length]);
  const dimensions = activeImage?.result && cutoutExportDimensions(activeImage.result.width, activeImage.result.height);
  const visibleCopyResult = activeImage && copyResult && copyResult.imageId === activeImage.id &&
    copyResult.strokes === activeImage.strokes && copyResult.background === background ? copyResult : null;
  // A trim or frame can finish after the user has undone an edit.
  const error = typeof failure === 'string' ? failure
    : failure.id === activeImage?.id && failure.strokes === activeImage.strokes ? failure.message : '';
  const checkMessage = inspection && activeImage?.id === inspection.id && activeImage.strokes === inspection.strokes
    ? inspection.message : '';
  const readyImages = images.filter((image) => image.status === 'ready');
  const hasRetry = images.some((image) => image.status === 'cancelled' || image.status === 'error');

  useEffect(() => {
    if (!followRetry.current) return;
    if (running) {
      if (document.activeElement === document.body) cancelButton.current?.focus({ preventScroll: true });
      return;
    }
    followRetry.current = false;
    if (document.activeElement === document.body) {
      (hasRetry ? retryButton.current : previewRef.current)?.focus();
    }
  }, [running, hasRetry]);

  function terminateWorker() {
    workerRef.current?.terminate();
    workerRef.current = null;
  }

  useEffect(() => () => {
    batchRef.current?.abort();
    sampleRef.current?.abort();
    workerRef.current?.terminate();
  }, []);

  useEffect(() => {
    setCanCopy(window.isSecureContext && typeof navigator.clipboard?.write === 'function' &&
      typeof ClipboardItem === 'function' && (typeof ClipboardItem.supports !== 'function' || ClipboardItem.supports('image/png')));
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

  function runWorker(file: File, requestedQuality: Quality, signal: AbortSignal) {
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
      worker.postMessage({ file, quality: requestedQuality } satisfies WorkerRequest);
    });
  }

  function updateImage(id: string, update: (image: ImageJob) => ImageJob) {
    setImages((previous) => previous.map((image) => image.id === id ? update(image) : image));
  }

  async function processImages(batch: ImageJob[]) {
    if (!batch.length || batchRef.current) return;
    const controller = new AbortController();
    batchRef.current = controller;
    const requestedQuality = hqSupported ? quality : 'standard';
    setRunning(true);
    setError('');
    try {
      for (const [index, image] of batch.entries()) {
        if (controller.signal.aborted) break;
        updateImage(image.id, (previous) => ({ ...previous, status: 'processing', error: undefined }));
        setStatus(batch.length === 1 ? 'Opening image…' : `Opening image ${index + 1} of ${batch.length}…`);
        try {
          const result = keepAlpha ? await originalMask(image.file) : await runWorker(image.file, requestedQuality, controller.signal);
          if (controller.signal.aborted) break;
          updateImage(image.id, (previous) => ({ ...previous, status: 'ready', result, requestedQuality }));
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
    if (batchRef.current || transferRef.current) return;
    const incoming = files.slice(0, maxBatch - images.length).map<ImageJob>((file) => ({
      id: String(++nextId), file, status: 'queued', strokes: [], redo: [],
    }));
    if (!incoming.length) return;
    setImages((previous) => [...previous, ...incoming]);
    void processImages(incoming);
  }

  async function trySample(keyboard: boolean) {
    if (sampleRef.current || images.length) return;
    const controller = new AbortController();
    sampleRef.current = controller;
    const scrollY = window.scrollY;
    setLoadingSample(true);
    setError('');
    try {
      const response = await fetch(keepAlpha ? cutout.path : original.path, { signal: controller.signal });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!controller.signal.aborted) {
        if (document.activeElement === document.body || document.activeElement === sampleButtonRef.current) {
          followSample.current = { keyboard, scrollY };
        }
        addImages([new File([blob], keepAlpha ? 'coffee-cutout.webp' : 'coffee-beans.webp', { type: 'image/webp' })]);
      }
    } catch {
      if (!controller.signal.aborted) setError('The sample could not load. Try again or choose your own image.');
    } finally {
      if (sampleRef.current === controller) {
        sampleRef.current = null;
        if (!controller.signal.aborted) setLoadingSample(false);
      }
    }
  }

  function selectImage(id: string) {
    setSelectedId(id);
    if (window.matchMedia('(max-width: 767px)').matches) {
      previewRef.current?.scrollIntoView({ block: 'start' });
    }
  }

  function cancel() {
    followRetry.current = false;
    followSample.current = null;
    const batch = batchRef.current;
    batchRef.current = null;
    batch?.abort();
    setImages((previous) => previous.map((image) => (
      image.status === 'processing' || image.status === 'queued' ? { ...image, status: 'cancelled' } : image
    )));
    setRunning(false);
    setStatus('');
  }

  async function save(outputs: ImageJob[], zip: boolean, variant: Matte | 'trim' | 'square' | 'transparent-square' = false) {
    const trimmed = variant === 'trim';
    const square = variant === 'square' || variant === 'transparent-square';
    const matte = trimmed || square ? false : variant;
    if (transferRef.current || !outputs.length) return;
    transferRef.current = true;
    setSaving(true);
    setError('');
    try {
      const entries = [];
      for (const image of outputs) {
        if (!image.result) continue;
        entries.push({
          filename: square ? replaceFileExtension(image.file.name, 'png', variant === 'transparent-square' ? '-transparent-square-cutout' : '-square-cutout') : trimmed ? replaceFileExtension(image.file.name, 'png', '-trimmed-cutout') : matte ? replaceFileExtension(image.file.name, 'png', typeof matte === 'object' ? `-${matte.color ? 'hard-edge' : 'stencil'}-${matte.cutoff}` : matte === 'inverse' ? '-background-mask' : matte === 'alpha' ? '-alpha-mask' : '-mask') : replaceFileExtension(image.file.name, format === 'jpeg' ? 'jpg' : format, '-cutout'),
          blob: await exportCutout(image.file, image.result.mask, image.strokes, background, matte || trimmed || square ? 'png' : format, matte, square ? variant : trimmed),
        });
      }
      if (zip) await downloadFilesAsZip(entries, 'squeezo-cutouts.zip');
      else if (entries[0]) triggerBlobDownload(entries[0].blob, entries[0].filename);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not save the images.';
      setError((trimmed || square) && !zip
        ? { id: outputs[0].id, strokes: outputs[0].strokes, message }
        : message);
    } finally {
      transferRef.current = false;
      setSaving(false);
    }
  }

  async function checkTransparency({ id, result, file, strokes }: ImageJob) {
    if (!result || transferRef.current) return;
    transferRef.current = true;
    setChecking(true);
    try {
      const { clear, partial, opaque, trim } = await inspectTransparency(file, result.mask, strokes);
      const note = !opaque && !partial ? 'Nothing is visible. Try Undo or Restore in Refine edges. '
        : !clear && !partial ? 'Every pixel is opaque. Use Erase in Refine edges to clear an area. ' : '';
      const count = (n: number) => n.toLocaleString('en-US');
      const placement = !trim ? ' Nothing to trim.' :
        !trim.left && !trim.top && !trim.right && !trim.bottom ? ' No fully transparent margins to trim.' :
        ` Trimmed PNG: ${trim.width} × ${trim.height} px. To align it on the full export, place its top left at X ${trim.left}, Y ${trim.top} px. Right margin: ${trim.right} px. Bottom: ${trim.bottom} px.`;
      setInspection({ id, strokes, message: note + 'Full PNG: ' + count(clear) + ' transparent, ' +
        count(partial) + ' partially transparent, ' + count(opaque) + ' opaque pixels.' + placement });
    } catch {
      setInspection({ id, strokes, message: 'Could not check transparency. Try a smaller image.' });
    } finally {
      transferRef.current = false;
      setChecking(false);
    }
  }

  async function copyPng(image: ImageJob) {
    if (!canCopy || transferRef.current || !image.result) return;
    const { mask } = image.result;
    const transfer = { imageId: image.id, strokes: image.strokes, background };
    transferRef.current = true;
    setCopyResult(null);
    setCopying(true);
    // Start the clipboard write in the click handler, before waiting for the PNG.
    // Safari in particular requires that the write retains the user gesture.
    const png = Promise.resolve().then(() => exportCutout(image.file, mask, transfer.strokes, transfer.background, 'png'));
    void png.catch(() => {}); // The browser can reject the write before it reads the PNG.
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      setCopyResult({ ...transfer, kind: 'success', message: 'PNG copied. Paste it into another app.' });
    } catch {
      setCopyResult({ ...transfer, kind: 'error', message: 'Could not copy the PNG. Download the image instead.' });
    } finally {
      // A denied write can settle before the encoder. Do not start a concurrent export.
      await png.catch(() => {});
      transferRef.current = false;
      setCopying(false);
    }
  }

  function remove(id: string) {
    const removed = images.find(image => image.id === id);
    if (removed) workspace?.release(removed.file);
    const remaining = images.filter((image) => image.id !== id);
    if (document.activeElement === removeButtons.current.get(id)) {
      const index = images.findIndex((image) => image.id === id);
      removalFocus.current = { nextId: (remaining[index] ?? remaining[index - 1])?.id };
    }
    // Reuse the inference session between images, but release it when the user clears the workspace.
    if (remaining.length === 0) {
      terminateWorker();
      // A new Keep batch should not inherit a flattened export.
      if (keepAlpha) {
        setBackground('transparent');
        if (format === 'jpeg') setFormat('png');
      }
    }
    setImages(remaining);
    if (id === selectedId) setSelectedId(remaining.find((image) => image.status === 'ready')?.id ?? null);
  }

  return (
    <div className="cutout-workspace">
      <div>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={keepAlpha} disabled={!sampleReady || loadingSample || images.length > 0}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setKeepAlpha(checked);
              // A previous batch may have left an opaque fill or JPG selected.
              if (checked) {
                setBackground('transparent');
                if (format === 'jpeg') setFormat('png');
              }
            }} />
          Keep existing transparency
        </label>
        {keepAlpha && <p className="m-0 text-sm">No automatic removal or model download. Opaque images stay opaque; fully transparent images stay blank. Add a cutout or try the transparent sample. Remove all images to switch modes.</p>}
      </div>
      {hqSupported && !keepAlpha && (
        <fieldset className="cutout-quality">
          <legend>Edge detail</legend>
          <div className="segmented">
            <button type="button" aria-pressed={quality === 'standard'} disabled={running}
              onClick={() => chooseQuality('standard')}>Standard</button>
            <button type="button" aria-pressed={quality === 'high'} disabled={running}
              onClick={() => chooseQuality('high')}>High</button>
          </div>
          <p>{quality === 'high'
            ? `High may download about ${hqMegabytes} MB when you process a photo. A cached model can be reused.`
            : 'Fast and light. Good for simple subjects on plain backgrounds.'}</p>
        </fieldset>
      )}
      <div className={images.length === 0 ? 'cutout-start' : 'cutout-add'}>
        <DropZone
          accept={supportedFormats}
          allowedFormats={allowedFormats}
          formatHint="JPG, PNG, WebP, AVIF"
          sizeHint={'8\u00a0images max · 100\u00a0MB/file'}
          compact={images.length > 0}
          maxFiles={Math.max(1, maxBatch - images.length)}
          disabled={!sampleReady || running || loadingSample || transferBusy || images.length >= maxBatch}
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
                  <img src={cutout.path}
                    srcSet={`/examples/background-cutout-176.webp 176w, /examples/background-cutout-288.webp 288w, /examples/background-cutout-352.webp 352w, ${cutout.path} 432w`}
                    sizes="(max-width: 767px) calc(50vw - 19px), (max-width: 1151px) 23vw, 248px" alt={cutout.alt} width={cutout.width} height={cutout.height} />
                </div>
              </figure>
            </div>
            <button type="button" ref={sampleButtonRef} disabled={!sampleReady || loadingSample} aria-busy={!sampleReady || loadingSample} className="tool-btn tool-btn--secondary" onClick={(event) => void trySample(event.detail === 0)}>
              {!sampleReady ? 'Loading editor…' : loadingSample ? 'Opening sample…' : 'Try a sample'}
            </button>
          </div>
        )}
      </div>
      {running && (
        <div className="cutout-progress">
          <span role="status"><Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" />{status}</span>
          <button ref={cancelButton} type="button" className="tool-btn tool-btn--secondary" onClick={(event) => {
            focusRetryAfterCancel.current = event.detail === 0 && document.activeElement === event.currentTarget;
            cancel();
          }}>Cancel</button>
        </div>
      )}
      {error && <p role="alert" className="tool-alert-error rounded-lg p-3 break-words">{error}</p>}
      {activeImage?.result && (
        <section className="cutout-result focus-visible:outline-2 focus-visible:outline-offset-2" ref={previewRef} tabIndex={-1} aria-label="Cutout preview">
          <CutoutEditor
            key={activeImage.id}
            onSaveMask={(variant) => void save([activeImage], false, variant)}
            transferBusy={transferBusy}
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
            {activeImage.result.quality === 'original' && <p className="m-0 text-sm">Using the original transparency. Refine edges can erase pixels or undo your edits, not recover missing image data.</p>}
            {activeImage.requestedQuality === 'high' && activeImage.result.quality === 'standard' && (
              <p className="m-0 text-sm" role="status">High detail could not load for this image, so the standard model was used.</p>
            )}
            <fieldset disabled={transferBusy}>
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
              <Select id="cutout-format" disabled={transferBusy} value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="jpeg" disabled={background === 'transparent'}>JPG</option>
              </Select>
            </div>
            {dimensions && <p className="m-0 text-sm" style={{ color: 'var(--muted)' }} data-testid="cutout-output-size">Export size: {dimensions.width} × {dimensions.height} px</p>}
            {background === 'transparent' && format === 'png' && (
              <div>
                <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
                  onClick={() => void checkTransparency(activeImage)}>Check transparency</button>
                <p className="m-0 text-sm" role="status">{checking ? 'Checking full PNG…' : checkMessage}</p>
              </div>
            )}
            {background === 'transparent' && (
              <details>
                <summary>Trim transparent margins</summary>
                <p className="my-2 text-sm">Save a separate PNG cropped to the outermost visible pixels, including faint edges. Download image and all masks keep the full export frame.</p>
                <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
                  onClick={() => void save([activeImage], false, 'trim')}>Download trimmed PNG</button>
                <p className="my-2 text-sm">Need a square icon? Center the trimmed cutout with at least 10% transparent padding on each side, up to 1024 × 1024 px. Small subjects stay at their original size.</p>
                <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
                  onClick={() => void save([activeImage], false, 'transparent-square')}>Download transparent square PNG</button>
              </details>
            )}
            <details>
              <summary>Frame the subject on a white square</summary>
              <p className="my-2 text-sm">Center the visible cutout with at least 10% margin on every side. Saves a separate white PNG, up to 1024 × 1024 px, without enlarging the subject or changing your other downloads.</p>
              <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
                onClick={() => void save([activeImage], false, 'square')}>Download square PNG</button>
            </details>
            <div className="cutout-downloads">
              <ContinueEditing source={activeImage.file} disabled={transferBusy || running} lossless
                output={async () => ({
                  blob: await exportCutout(activeImage.file, activeImage.result!.mask, activeImage.strokes, background, 'png'),
                  filename: replaceFileExtension(activeImage.file.name, 'png', '-cutout'),
                })} />
              <button type="button" className="tool-btn tool-btn--primary" aria-disabled={transferBusy}
                onClick={() => void save([activeImage], false)}>
                <Download size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'Download image'}
              </button>
              {canCopy && (
                <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
                  onClick={() => void copyPng(activeImage)}>
                  <Copy size={16} aria-hidden="true" /> {copying ? 'Copying…' : 'Copy PNG'}
                </button>
              )}
              {readyImages.length > 1 && (
                <button type="button" className="tool-btn tool-btn--secondary" disabled={running} aria-disabled={transferBusy || running}
                  onClick={() => void save(readyImages, true)}>
                  <Archive size={16} aria-hidden="true" /> Download ZIP
                </button>
              )}
            </div>
            <span role="status" className={visibleCopyResult?.kind === 'error' ? 'text-sm text-amber-800' : visibleCopyResult ? 'text-sm' : 'sr-only'}>{visibleCopyResult?.message}</span>
          </div>
        </section>
      )}
      {images.length > 0 && (
        <section className="cutout-files" aria-label="Selected images">
          <div className="cutout-file-toolbar">
            <strong>{readyImages.length} of {images.length} ready</strong>
            {!running && !transferBusy && hasRetry && (
              <button ref={retryButton} className="tool-btn tool-btn--secondary" type="button" onClick={(event) => {
                followRetry.current = event.detail === 0 && document.activeElement === event.currentTarget;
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
                  {image.status !== 'ready' && <span>{image.error ?? { queued: 'Waiting', processing: keepAlpha ? 'Opening image…' : 'Removing background…', error: 'Could not process', cancelled: 'Cancelled' }[image.status]}</span>}
                </div>
                <div className="cutout-file-actions">
                  {image.status === 'ready' && images.length > 1 && (
                    <button type="button" className="tool-btn tool-btn--secondary" aria-pressed={image.id === selectedId} disabled={transferBusy}
                      onClick={() => selectImage(image.id)}><ImagePlus size={16} aria-hidden="true" /> Edit</button>
                  )}
                  <button type="button" className="tool-btn tool-btn--secondary" disabled={running || transferBusy}
                    ref={(node) => { if (node) removeButtons.current.set(image.id, node); else removeButtons.current.delete(image.id); }}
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
