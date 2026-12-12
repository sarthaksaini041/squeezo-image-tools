'use client';

import { ContinueEditing, useImageSession } from './SessionWorkspace';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import {
  downloadFilesAsZip,
  formatBytes,
  replaceFileExtension,
  runImageTask,
  triggerBlobDownload,
  type DetectedFormat,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { Select } from '@/components/ui';
import { DropZone } from './DropZone';

export const EDITOR_FORMATS = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' },
  png: { mime: 'image/png', ext: 'png', label: 'PNG' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
} as const;
export type EditorFormat = keyof typeof EDITOR_FORMATS;

export const EDITOR_INPUTS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'heic', 'heif'];
export const EDITOR_INPUT_HINT = 'JPG, PNG, WebP, HEIC, AVIF, GIF or BMP';
export const MAX_EDITOR_SIDE = 16384;

export interface SourceImage {
  file?: File;
  id: string;
  name: string;
  format: DetectedFormat;
  canvas: HTMLCanvasElement;
}

/** Decodes any supported file (HEIC included) into an upright canvas. */
export async function fileToCanvas(file: File, format: DetectedFormat): Promise<HTMLCanvasElement> {
  let blob: Blob = file;
  if (format === 'heic' || format === 'heif') {
    blob = (await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false })).blob;
  }
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function canvasToBlob(canvas: HTMLCanvasElement, format: EditorFormat, quality = 0.92) {
  const encode = (mime: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
  let blob = await encode(EDITOR_FORMATS[format].mime);
  let used: EditorFormat = format;
  if (!blob || blob.type !== EDITOR_FORMATS[format].mime) {
    blob = await encode('image/png');
    used = 'png';
  }
  if (!blob) throw new Error('Could not create the image.');
  return { blob, format: used };
}

/** Returns a copy of `canvas` flattened on white, for JPG output. */
export function flattenForJpeg(canvas: HTMLCanvasElement, background = '#ffffff') {
  const out = makeCanvas(canvas.width, canvas.height);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

export function defaultFormatFor(format: DetectedFormat): EditorFormat {
  return format === 'png' || format === 'gif' ? 'png' : format === 'webp' ? 'webp' : 'jpeg';
}

const PREVIEW_MAX_SIDE = 1400;

/** Returns `source` itself, or a copy whose longer side is at most `maxSide`. */
export function downscaleSource(source: SourceImage, maxSide: number): SourceImage {
  const { width, height } = source.canvas;
  const scale = maxSide / Math.max(width, height);
  if (scale >= 1) return source;
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.canvas, 0, 0, canvas.width, canvas.height);
  return { ...source, canvas };
}

let nextId = 0;

/** Loads files into SourceImage canvases, one after another to keep memory low. */
export function useSourceImages(tool: string) {
  const [images, setImages] = useState<SourceImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = useCallback(async (files: File[], formats: DetectedFormat[]) => {
    setBusy(true);
    setError(null);
    const loaded: SourceImage[] = [];
    const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        loaded.push({ file: files[i], id: `img-${++nextId}`, name: files[i].name, format: formats[i], canvas: await fileToCanvas(files[i], formats[i]) });
      } catch {
        failed.push(files[i].name);
      }
    }
    if (failed.length) setError(`Could not open ${failed.join(', ')}. Try a JPG, PNG or WebP file.`);
    if (loaded.length) {
      setImages((prev) => [...prev, ...loaded]);
      trackEvent({ name: 'files_added', tool, count: loaded.length });
    }
    setBusy(false);
    return loaded;
  }, [tool]);

  const remove = useCallback((id: string) => setImages((prev) => prev.filter((img) => img.id !== id)), []);
  const clear = useCallback(() => { setImages([]); setError(null); }, []);

  return { images, setImages, add, remove, clear, busy, error, setError };
}

/** Draws `canvas` into a preview canvas whenever `version` changes. */
export function PreviewCanvas({ canvas, label, className, onPointerDown, onPointerMove, onPointerUp, canvasRef }: {
  canvas: HTMLCanvasElement | null;
  label: string;
  className?: string;
  onPointerDown?: React.PointerEventHandler<HTMLCanvasElement>;
  onPointerMove?: React.PointerEventHandler<HTMLCanvasElement>;
  onPointerUp?: React.PointerEventHandler<HTMLCanvasElement>;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}) {
  const ownRef = useRef<HTMLCanvasElement>(null);
  const ref = canvasRef ?? ownRef;
  useEffect(() => {
    const display = ref.current;
    if (!display || !canvas) return;
    display.width = canvas.width;
    display.height = canvas.height;
    const ctx = display.getContext('2d')!;
    ctx.clearRect(0, 0, display.width, display.height);
    ctx.drawImage(canvas, 0, 0);
  }, [canvas, ref]);
  return (
    <canvas
      ref={ref}
      className={`editor-canvas tool-checkerboard ${className ?? ''}`}
      role="img"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}

export function EditorDropZone({ multiple = true, busy, error, onFiles }: {
  multiple?: boolean;
  busy: boolean;
  error: string | null;
  onFiles: (files: File[], formats: DetectedFormat[]) => void;
}) {
  return (
    <div className="space-y-4">
      <DropZone
        accept="image/*,.heic,.heif"
        multiple={multiple}
        allowedFormats={EDITOR_INPUTS}
        formatHint={EDITOR_INPUT_HINT}
        disabled={busy}
        onFilesAccepted={onFiles}
      />
      {busy && <p role="status" className="text-sm" style={{ color: 'var(--muted)' }}>Opening image…</p>}
      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
    </div>
  );
}

interface ShellProps {
  tool: string;
  suffix: string;
  /** Builds the final, full-resolution output for one source image. */
  render: (source: SourceImage) => HTMLCanvasElement;
  /** Settings panel shown beside the preview. */
  controls: React.ReactNode | ((singleReady: boolean) => React.ReactNode);
  /** Lock an editing workflow to lossless output until the selection is complete. */
  pngOnly?: { ready: boolean };
  /** Optional overlay or custom stage; receives the rendered preview. */
  stage?: (preview: HTMLCanvasElement, source: SourceImage) => React.ReactNode;
  /** A value that changes whenever the settings change, to refresh the preview. */
  settingsKey: string;
  multiple?: boolean;
  allowTransparent?: boolean;
  example?: { label: string; create: () => SourceImage };
  /** Optional upper bound for interactive previews on narrow screens, not downloads. */
  phonePreviewMaxSide?: number;
  /** Reset tool-owned controls when starting a fresh editing session. */
  onStartOver?: () => void;
  /** Required for an editor whose output dimensions differ from the input. */
  dimensions?: (width: number, height: number) => { width: number; height: number };
}

/**
 * The shared layout for single-step image editors: pick images, adjust settings
 * with a live preview, then download one image or all of them as a ZIP.
 */
export function ImageEditorShell({ tool, suffix, render, controls, pngOnly, stage, settingsKey, multiple = true, allowTransparent = true, example, phonePreviewMaxSide, dimensions, onStartOver }: ShellProps) {
  const { images, setImages, add, remove, clear, busy, error, setError } = useSourceImages(tool);
  const workspace = useImageSession();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [format, setFormat] = useState<EditorFormat | null>(null);
  const [isNarrowPreview, setNarrowPreview] = useState(false);
  useEffect(() => {
    if (!phonePreviewMaxSide) return;
    const query = window.matchMedia('(max-width: 600px)');
    const update = () => setNarrowPreview(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [phonePreviewMaxSide]);
  const [sampleReady, setSampleReady] = useState(false);
  const hasExample = Boolean(example);
  useEffect(() => { if (hasExample) setSampleReady(true); }, [hasExample]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const editorPanel = useRef<HTMLDivElement>(null);
  const exampleButton = useRef<HTMLButtonElement>(null);
  const sampleFocus = useRef<'editor' | 'example' | null>(null);
  const active = images.find((img) => img.id === activeId) ?? images[0] ?? null;
  useEffect(() => {
    if (sampleFocus.current === 'editor' && active) {
      editorPanel.current?.querySelector<HTMLButtonElement>('button')?.focus();
      sampleFocus.current = null;
    } else if (sampleFocus.current === 'example' && !active) {
      exampleButton.current?.focus();
      sampleFocus.current = null;
    }
  }, [active]);
  const outFormat: EditorFormat = pngOnly ? 'png' : format ?? (active ? defaultFormatFor(active.format) : 'jpeg');

  // Preview on a downscaled copy so sliders stay responsive; downloads use full resolution.
  const previewMaxSide = isNarrowPreview && phonePreviewMaxSide ? phonePreviewMaxSide : PREVIEW_MAX_SIDE;
  const previewSource = React.useMemo(() => (active ? downscaleSource(active, previewMaxSide) : null), [active, previewMaxSide]);
  const preview = React.useMemo(() => {
    if (!previewSource) return null;
    try { return render(previewSource); } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewSource, settingsKey]);
  const fullSize = React.useMemo(() => {
    if (!active || !preview || !previewSource) return null;
    if (dimensions) return dimensions(active.canvas.width, active.canvas.height);
    // Resized preview axes round independently and cannot reliably infer export dimensions.
    return { width: active.canvas.width, height: active.canvas.height };
  }, [active, preview, previewSource, dimensions]);

  useEffect(() => { setDone(null); }, [settingsKey, outFormat]);

  const onFiles = async (files: File[], formats: DetectedFormat[]) => {
    const loaded = await add(files, formats);
    if (loaded[0] && !active) setActiveId(loaded[0].id);
  };

  const exportOne = async (img: SourceImage) => {
    let canvas = render(img);
    if (outFormat === 'jpeg') canvas = flattenForJpeg(canvas);
    const { blob, format: used } = await canvasToBlob(canvas, outFormat);
    return { blob, used, filename: replaceFileExtension(img.name, EDITOR_FORMATS[used].ext, suffix), width: canvas.width, height: canvas.height };
  };

  const blockPng = !!pngOnly && (!pngOnly.ready || busy || images.length !== 1);
  const download = async (all: boolean) => {
    if (!active || blockPng || (pngOnly && all)) return;
    setSaving(true);
    setError(null);
    try {
      if (all && images.length > 1) {
        const entries = [];
        for (const img of images) {
          const out = await exportOne(img);
          entries.push({ filename: out.filename, blob: out.blob });
        }
        await downloadFilesAsZip(entries, `squeezo-${tool}.zip`);
        setDone(`Downloaded ${entries.length} images as a ZIP.`);
        trackEvent({ name: 'zip_download', tool, count: entries.length });
      } else {
        const out = await exportOne(active);
        triggerBlobDownload(out.blob, out.filename);
        setDone(`Downloaded ${EDITOR_FORMATS[out.used].label}, ${out.width} × ${out.height} px, ${formatBytes(out.blob.size)}${out.used !== outFormat ? ' (this browser cannot save WebP, so PNG was used)' : ''}.`);
        trackEvent({ name: 'file_download', tool, format: out.used });
      }
    } catch {
      setError('The image could not be saved. Try a smaller image.');
      trackEvent({ name: 'process_error', tool });
    } finally {
      setSaving(false);
    }
  };

  if (!active) return (
    <>
      <EditorDropZone multiple={multiple} busy={busy} error={error} onFiles={onFiles} />
      {example && <button ref={exampleButton} type="button" className="tool-btn tool-btn--secondary mt-3" disabled={!sampleReady || busy} aria-busy={!sampleReady} onClick={() => {
        const img = example.create(); sampleFocus.current = 'editor'; setImages([img]); setActiveId(img.id); setError(null);
      }}>{sampleReady ? example.label : 'Loading editor…'}</button>}
    </>
  );

  return (
    <div className="editor">
      {images.length > 1 && (
        <div className="editor-files" role="tablist" aria-label="Images">
          {images.map((img) => (
            <span key={img.id} className={`editor-file ${img.id === active.id ? 'is-active' : ''}`}>
              <button type="button" role="tab" aria-selected={img.id === active.id} onClick={() => setActiveId(img.id)} title={img.name}>
                {img.name}
              </button>
              <button type="button" className="editor-file__remove" aria-label={`Remove ${img.name}`}
                onClick={() => { if (img.file) workspace?.release(img.file); remove(img.id); if (img.id === active.id) setActiveId(null); }}>
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="editor-layout">
        <div className="editor-stage">
          {preview && previewSource ? (stage ? stage(preview, previewSource) : <PreviewCanvas canvas={preview} label={`Preview of ${active.name}`} />) : (
            <p className="text-sm" role="alert">The preview could not be drawn. Try a smaller image.</p>
          )}
          {fullSize && <p className="editor-meta font-mono">{fullSize.width} × {fullSize.height} px</p>}
        </div>

        <div className="editor-panel" ref={editorPanel}>
          {typeof controls === 'function' ? controls(images.length === 1 && !busy) : controls}
          {pngOnly ? <p className="editor-hint">Save as PNG · full resolution</p> : <div className="editor-field">
            <label htmlFor={`${tool}-format`}>Save as</label>
            <Select id={`${tool}-format`} value={outFormat} onChange={(e) => setFormat(e.target.value as EditorFormat)}>
              {(Object.keys(EDITOR_FORMATS) as EditorFormat[]).map((f) => (
                <option key={f} value={f}>{EDITOR_FORMATS[f].label}{f === 'jpeg' && allowTransparent ? ' (white background)' : ''}</option>
              ))}
            </Select>
          </div>}
          <div className="editor-actions">
            {!pngOnly && active.file && <ContinueEditing source={active.file} disabled={saving || busy || !preview} lossless
              output={async () => ({
                blob: (await canvasToBlob(render(active), 'png')).blob,
                filename: replaceFileExtension(active.name, 'png', suffix),
              })} />}
            <button type="button" className="tool-btn tool-btn--primary" onClick={() => void download(false)} disabled={saving || !preview || blockPng} data-testid="editor-download">
              <Download size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'Download'}
            </button>
            {images.length > 1 && !pngOnly && (
              <button type="button" className="tool-btn tool-btn--secondary" onClick={() => void download(true)} disabled={saving}>
                Download all ({images.length}) as ZIP
              </button>
            )}
          </div>
          <div className="editor-actions__row">
              {multiple && (
                <DropZone compact accept="image/*,.heic,.heif" allowedFormats={EDITOR_INPUTS} formatHint={EDITOR_INPUT_HINT}
                  disabled={busy} onFilesAccepted={(files, formats) => void add(files, formats)} />
              )}
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { if (example) sampleFocus.current = 'example'; workspace?.release(); clear(); setActiveId(null); setFormat(null); setDone(null); onStartOver?.(); }}>
                Start over
              </button>
          </div>
          {images.length > 1 && <p className="editor-hint">Settings apply to every image.</p>}
        </div>
      </div>

      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      {done && <p role="status" className="tool-alert-success text-sm p-3 rounded-lg">{done}</p>}
    </div>
  );
}

/** A labelled range slider with its value shown. */
export function RangeField({ id, label, value, min, max, step = 1, unit = '', onChange }: {
  id: string; label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="editor-field">
      <div className="editor-field__head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="font-mono">{value}{unit}</output>
      </div>
      <input id={id} className="editor-range" type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function ChipGroup<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void;
}) {
  return (
    <div className="editor-field">
      <span className="editor-field__label">{label}</span>
      <div className="editor-chips" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" className={`tool-chip ${o.value === value ? 'is-active' : ''}`}
            aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
