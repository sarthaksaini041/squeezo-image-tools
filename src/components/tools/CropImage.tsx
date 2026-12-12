'use client';

import { ContinueEditing, useImageSession } from './shared/SessionWorkspace';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import { formatBytes, replaceFileExtension, runImageTask, triggerBlobDownload, type DetectedFormat } from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';
import { Select } from '@/components/ui';

interface Rect { x: number; y: number; w: number; h: number }
const cropFields = { x: 'Left (X)', y: 'Top (Y)', w: 'Crop width', h: 'Crop height' } as const;
type CropFields = Record<keyof Rect, string>;
type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const RATIOS: Array<{ label: string; value: number | null }> = [
  { label: 'Free', value: null },
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '3:4', value: 3 / 4 },
  { label: '4:3', value: 4 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: 'Passport 35×45', value: 35 / 45 },
];

const FORMATS = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' },
  png: { mime: 'image/png', ext: 'png', label: 'PNG' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
} as const;
type OutFormat = keyof typeof FORMATS;

const MIN = 8;

function fitRatio(W: number, H: number, ratio: number | null, fill = 0.9): Rect {
  if (!ratio) return { x: 0, y: 0, w: W, h: H };
  let w = W * fill;
  let h = w / ratio;
  if (h > H * fill) { h = H * fill; w = h * ratio; }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), mime, quality));
}

export function CropImage() {
  const workspace = useImageSession();
  const [source, setSource] = useState<{ file: File; canvas: HTMLCanvasElement; name: string; format: DetectedFormat } | null>(null);
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [ratio, setRatio] = useState<number | null>(null);
  const [touchDrag, setTouchDrag] = useState(false);
  const [draft, setDraft] = useState<CropFields | null>(null);
  const [scale, setScale] = useState(1);
  const [outW, setOutW] = useState('');
  const [outH, setOutH] = useState('');
  const [format, setFormat] = useState<OutFormat>('jpeg');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ handle: Handle; startX: number; startY: number; start: Rect } | null>(null);

  const W = source?.canvas.width ?? 0;
  const H = source?.canvas.height ?? 0;

  // Mirror the working canvas into the on-screen canvas.
  useEffect(() => {
    const display = displayRef.current;
    if (!source || !display) return;
    display.width = source.canvas.width;
    display.height = source.canvas.height;
    display.getContext('2d')?.drawImage(source.canvas, 0, 0);
  }, [source]);

  useEffect(() => {
    const display = displayRef.current;
    if (!display || !source) return;
    const update = () => setScale(display.clientWidth / source.canvas.width || 1);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(display);
    return () => ro.disconnect();
  }, [source]);

  const load = useCallback(async (files: File[], formats: DetectedFormat[]) => {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setLastExport(null);
    try {
      let blob: Blob = file;
      if (formats[0] === 'heic' || formats[0] === 'heif') {
        blob = (await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false })).blob;
      }
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      bitmap.close();
      setSource({ file, canvas, name: file.name, format: formats[0] });
      setCrop(fitRatio(canvas.width, canvas.height, ratio, ratio ? 0.9 : 1));
      setFormat(formats[0] === 'png' ? 'png' : formats[0] === 'webp' ? 'webp' : 'jpeg');
      trackEvent({ name: 'files_added', tool: 'crop-image', count: 1 });
    } catch {
      setError('This image could not be opened. Try a JPG, PNG or WebP file.');
    } finally {
      setBusy(false);
    }
  }, [ratio]);

  const transform = (kind: 'cw' | 'ccw' | 'h' | 'v') => {
    if (!source) return;
    const src = source.canvas;
    const rotate = kind === 'cw' || kind === 'ccw';
    const next = document.createElement('canvas');
    next.width = rotate ? src.height : src.width;
    next.height = rotate ? src.width : src.height;
    const ctx = next.getContext('2d')!;
    if (kind === 'cw') { ctx.translate(next.width, 0); ctx.rotate(Math.PI / 2); }
    if (kind === 'ccw') { ctx.translate(0, next.height); ctx.rotate(-Math.PI / 2); }
    if (kind === 'h') { ctx.translate(next.width, 0); ctx.scale(-1, 1); }
    if (kind === 'v') { ctx.translate(0, next.height); ctx.scale(1, -1); }
    ctx.drawImage(src, 0, 0);
    setSource({ ...source, canvas: next });
    setCrop(fitRatio(next.width, next.height, ratio, ratio ? 0.9 : 1));
    setLastExport(null);
  };

  const chooseRatio = (value: number | null) => {
    setRatio(value);
    if (source) setCrop(fitRatio(W, H, value, value ? 0.9 : 1));
    setLastExport(null);
  };

  const toImage = (clientX: number, clientY: number) => {
    const r = displayRef.current!.getBoundingClientRect();
    return { x: Math.min(W, Math.max(0, (clientX - r.left) / scale)), y: Math.min(H, Math.max(0, (clientY - r.top) / scale)) };
  };

  const onPointerDown = (handle: Handle) => (e: React.PointerEvent) => {
    if (draft || !e.isPrimary || e.button !== 0 || (e.pointerType === 'touch' && !touchDrag)) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = toImage(e.clientX, e.clientY);
    drag.current = { handle, startX: p.x, startY: p.y, start: crop };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || draft || !e.isPrimary) return;
    const p = toImage(e.clientX, e.clientY);
    const s = d.start;
    if (d.handle === 'move') {
      const x = Math.min(W - s.w, Math.max(0, s.x + p.x - d.startX));
      const y = Math.min(H - s.h, Math.max(0, s.y + p.y - d.startY));
      setCrop({ ...s, x, y });
    } else {
      const ax = d.handle.includes('w') ? s.x + s.w : s.x;
      const ay = d.handle.includes('n') ? s.y + s.h : s.y;
      const dirX = d.handle.includes('w') ? -1 : 1;
      const dirY = d.handle.includes('n') ? -1 : 1;
      let w = Math.max(MIN, (p.x - ax) * dirX);
      let h = Math.max(MIN, (p.y - ay) * dirY);
      const maxW = dirX > 0 ? W - ax : ax;
      const maxH = dirY > 0 ? H - ay : ay;
      if (ratio) {
        if (w / h > ratio) w = h * ratio; else h = w / ratio;
        if (w > maxW) { w = maxW; h = w / ratio; }
        if (h > maxH) { h = maxH; w = h * ratio; }
      } else {
        w = Math.min(w, maxW);
        h = Math.min(h, maxH);
      }
      setCrop({ x: dirX > 0 ? ax : ax - w, y: dirY > 0 ? ay : ay - h, w, h });
    }
    setLastExport(null);
  };

  const onPointerUp = () => { drag.current = null; };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = Math.max(1, Math.round((e.shiftKey ? 10 : 1) / scale));
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m || draft) return;
    setLastExport(null);
    e.preventDefault();
    setCrop((c) => ({ ...c, x: Math.min(W - c.w, Math.max(0, c.x + m[0])), y: Math.min(H - c.h, Math.max(0, c.y + m[1])) }));
  };

  const cropW = Math.max(1, Math.round(crop.w));
  const cropH = Math.max(1, Math.round(crop.h));
  // Round just as the renderer does. Typing is a draft, not an implicit resize.
  const fields = draft ?? { x: String(Math.round(crop.x)), y: String(Math.round(crop.y)), w: String(cropW), h: String(cropH) };
  const { x, y, w, h } = fields;
  const validBox = Object.values(fields).every(v => /^\d{1,7}$/.test(v))
    && +w > 0 && +h > 0 && +x + +w <= W && +y + +h <= H;
  const reqW = parseInt(outW, 10);
  const reqH = parseInt(outH, 10);
  const finalW = reqW > 0 ? reqW : reqH > 0 ? Math.round((reqH * cropW) / cropH) : cropW;
  const finalH = reqH > 0 ? reqH : reqW > 0 ? Math.round((reqW * cropH) / cropW) : cropH;
  const sizeTooLarge = finalW < 1 || finalH < 1 || finalW > 16384 || finalH > 16384 || finalW * finalH > 50_000_000;

  const renderCrop = (encoding: OutFormat) => {
    if (!source || sizeTooLarge) throw new Error('Choose a smaller output size.');
    const out = document.createElement('canvas');
    out.width = finalW;
    out.height = finalH;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    if (encoding === 'jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, finalW, finalH); }
    ctx.drawImage(source.canvas, Math.round(crop.x), Math.round(crop.y), cropW, cropH, 0, 0, finalW, finalH);
    return out;
  };

  const exportImage = async () => {
    if (!source || sizeTooLarge || draft) return;
    setBusy(true);
    setError(null);
    try {
      const out = renderCrop(format);
      let fmt: OutFormat = format;
      let blob = await canvasToBlob(out, FORMATS[fmt].mime, 0.92);
      if (blob.type !== FORMATS[fmt].mime) { fmt = 'png'; blob = await canvasToBlob(out, 'image/png', 1); }
      triggerBlobDownload(blob, replaceFileExtension(source.name, FORMATS[fmt].ext, '-cropped'));
      setLastExport(`${FORMATS[fmt].label}, ${finalW} × ${finalH} px, ${formatBytes(blob.size)}${fmt !== format ? ' (this browser cannot save WebP, so PNG was used)' : ''}`);
      trackEvent({ name: 'file_download', tool: 'crop-image', format: fmt });
    } catch {
      setError('The image could not be saved. Try a smaller output size.');
    } finally {
      setBusy(false);
    }
  };

  if (!source) {
    return (
      <div className="space-y-4">
        <DropZone
          accept="image/*,.heic,.heif"
          multiple={false}
          allowedFormats={['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'heic', 'heif']}
          formatHint="JPG, PNG, WebP, HEIC, AVIF, GIF or BMP"
          disabled={busy}
          onFilesAccepted={load}
        />
        {busy && <p role="status" className="text-sm" style={{ color: 'var(--muted)' }}>Opening image…</p>}
        {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      </div>
    );
  }

  const handles: Handle[] = ['nw', 'ne', 'sw', 'se'];

  return (
    <div className="crop-tool" onKeyDown={event => {
      if (touchDrag && event.key === 'Escape' && !event.nativeEvent.isComposing && !event.defaultPrevented) {
        drag.current = null;
        setTouchDrag(false);
      }
    }}>
      <div className="crop-toolbar" role="group" aria-label="Aspect ratio">
        {RATIOS.map((r) => (
          <button key={r.label} disabled={!!draft} type="button" className={`tool-chip ${ratio === r.value ? 'is-active' : ''}`} aria-pressed={ratio === r.value} onClick={() => chooseRatio(r.value)}>
            {r.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="tool-chip" disabled={!!draft} aria-pressed={touchDrag}
          onClick={() => { drag.current = null; setTouchDrag(!touchDrag); }}>
          {touchDrag ? 'Finish dragging' : 'Drag crop by touch'}
        </button>
        <span className="text-sm">{touchDrag ? 'Drag the frame or its corners. Finish or press Escape to scroll.' : 'Swipe the photo to scroll. A mouse can drag directly.'}</span>
      </div>
      <div className="crop-stage" ref={stageRef}>
        <div className="crop-canvas-wrap" style={{ touchAction: touchDrag ? 'none' : 'auto' }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <canvas ref={displayRef} className="crop-canvas" role="img" aria-label={`Photo to crop, ${W} by ${H} pixels`} />
          <div
            className="crop-box"
            style={{ left: crop.x * scale, top: crop.y * scale, width: crop.w * scale, height: crop.h * scale }}
            onPointerDown={onPointerDown('move')}
            onKeyDown={onKeyDown}
            tabIndex={draft ? -1 : 0}
            role="group"
            aria-label={`Crop area, ${cropW} by ${cropH} pixels. Drag to move, or use the arrow keys.`}
            data-testid="crop-box"
          >
            <span className="crop-grid" aria-hidden="true" />
            {handles.map((h) => (
              <span key={h} className={`crop-handle crop-handle--${h}`} onPointerDown={onPointerDown(h)} aria-hidden="true" />
            ))}
          </div>
        </div>
      </div>

      <details onToggle={e => { if (!e.currentTarget.open) setDraft(null); }}>
        <summary>Set crop by pixels</summary>
        <p className="my-2 text-sm">The top left is (0, 0). Choose an area inside this {W} × {H} image. Applying switches to Free and clears any output resizing. Closing cancels unapplied changes.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(Object.keys(cropFields) as (keyof Rect)[]).map(key => (
            <label className="text-sm min-w-0" key={key}>{cropFields[key]}
              <input className="tool-input" type="text" inputMode="numeric" value={fields[key]}
                onChange={e => { drag.current = null; setTouchDrag(false); setLastExport(null); setDraft({ ...fields, [key]: e.target.value }); }} />
            </label>
          ))}
        </div>
        {draft && <p role="status" className="my-2 text-sm">{validBox ? 'Apply or cancel before editing or saving.' : 'Use whole pixels, positive width and height, and keep the crop inside the image.'}</p>}
        <div className="flex flex-wrap gap-2 mt-2">
          <button type="button" className="tool-btn tool-btn--primary tool-btn--sm" disabled={!draft || !validBox}
            onClick={() => {
              if (!draft || !validBox) return;
              setCrop({ x: +x, y: +y, w: +w, h: +h });
              setRatio(null); setOutW(''); setOutH(''); setDraft(null); setLastExport(null);
            }}>Apply crop</button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!draft}
            onClick={() => setDraft(null)}>Cancel changes</button>
        </div>
      </details>
      <div className="crop-controls">
        <div className="crop-transform" role="group" aria-label="Rotate and flip">
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!!draft} onClick={() => transform('ccw')} aria-label="Rotate left"><RotateCcw size={16} aria-hidden="true" /></button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!!draft} onClick={() => transform('cw')} aria-label="Rotate right"><RotateCw size={16} aria-hidden="true" /></button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!!draft} onClick={() => transform('h')} aria-label="Flip horizontally"><FlipHorizontal2 size={16} aria-hidden="true" /></button>
          <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!!draft} onClick={() => transform('v')} aria-label="Flip vertically"><FlipVertical2 size={16} aria-hidden="true" /></button>
          <span className="crop-size font-mono" aria-live="polite">{cropW} × {cropH} px</span>
        </div>

        <fieldset className="crop-output">
          <legend>Output size <span>(optional)</span></legend>
          <label>
            <span className="sr-only">Output width in pixels</span>
            <input className="tool-input" disabled={!!draft} type="number" inputMode="numeric" min={1} max={16384} placeholder={String(cropW)} value={outW} onChange={(e) => setOutW(e.target.value)} aria-label="Output width in pixels" />
          </label>
          <span aria-hidden="true">×</span>
          <label>
            <span className="sr-only">Output height in pixels</span>
            <input className="tool-input" disabled={!!draft} type="number" inputMode="numeric" min={1} max={16384} placeholder={String(cropH)} value={outH} onChange={(e) => setOutH(e.target.value)} aria-label="Output height in pixels" />
          </label>
          <span className="crop-output__unit">px</span>
        </fieldset>

        <div className="crop-format">
          <label htmlFor="crop-format">Format</label>
          <Select id="crop-format" value={format} onChange={(e) => setFormat(e.target.value as OutFormat)}>
            {(Object.keys(FORMATS) as OutFormat[]).map((f) => <option key={f} value={f}>{FORMATS[f].label}</option>)}
          </Select>
        </div>

        <div className="crop-actions">
          <ContinueEditing source={source.file} disabled={busy || sizeTooLarge || !!draft} lossless output={async () => ({
            blob: await canvasToBlob(renderCrop('png'), 'image/png', 1),
            filename: replaceFileExtension(source.name, 'png', '-cropped'),
          })} />
          <button type="button" className="tool-btn tool-btn--secondary" onClick={() => { workspace?.release(); setDraft(null); setTouchDrag(false); setSource(null); setOutW(''); setOutH(''); setLastExport(null); }}>
            New image
          </button>
          <button type="button" className="tool-btn tool-btn--primary" onClick={() => void exportImage()} disabled={busy || sizeTooLarge || !!draft} data-testid="crop-download">
            <Download size={16} aria-hidden="true" /> Download
          </button>
        </div>
      </div>

      {sizeTooLarge && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">Use 1–16,384 pixels per side and at most 50 megapixels in total.</p>}
      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      {lastExport && <p role="status" className="tool-alert-success text-sm p-3 rounded-lg">Downloaded: {lastExport}</p>}
    </div>
  );
}
