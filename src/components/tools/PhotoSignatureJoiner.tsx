'use client';

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { formatBytes, runImageTask, triggerBlobDownload, type CompressKbResult, type DetectedFormat } from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

type Layout = 'stacked' | 'side';
interface Part { bitmap: ImageBitmap; name: string; url: string }

async function loadPart(file: File, format: DetectedFormat): Promise<Part> {
  let blob: Blob = file;
  if (format === 'heic' || format === 'heif') {
    blob = (await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false })).blob;
  }
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  return { bitmap, name: file.name, url: URL.createObjectURL(blob) };
}

function compose(photo: ImageBitmap, sign: ImageBitmap, layout: Layout, width: number, gap: number) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  if (layout === 'stacked') {
    const ph = Math.round((photo.height * width) / photo.width);
    const sh = Math.round((sign.height * width) / sign.width);
    canvas.width = width;
    canvas.height = ph + gap + sh;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, width, ph);
    ctx.drawImage(sign, 0, ph + gap, width, sh);
  } else {
    // Same height for both; total width equals the requested width.
    const rp = photo.width / photo.height;
    const rs = sign.width / sign.height;
    const h = Math.max(1, Math.round((width - gap) / (rp + rs)));
    const pw = Math.round(h * rp);
    canvas.width = width;
    canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, pw, h);
    ctx.drawImage(sign, pw + gap, 0, width - pw - gap, h);
  }
  return canvas;
}

function Slot({ label, part, onFile, testId }: { label: string; part: Part | null; onFile: (f: File, fmt: DetectedFormat) => void; testId: string }) {
  return (
    <div className="joiner-slot" data-testid={testId}>
      <p className="joiner-slot__label">{label}</p>
      {part ? (
        <div className="joiner-slot__preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={part.url} alt={`${label}: ${part.name}`} />
          <span className="truncate">{part.name}</span>
        </div>
      ) : null}
      <DropZone
        accept="image/*,.heic,.heif"
        multiple={false}
        compact={Boolean(part)}
        allowedFormats={['jpeg', 'png', 'webp', 'heic', 'heif']}
        formatHint="JPG, PNG, WebP or HEIC"
        onFilesAccepted={(files, formats) => files[0] && onFile(files[0], formats[0])}
      />
    </div>
  );
}

export function PhotoSignatureJoiner() {
  const [photo, setPhoto] = useState<Part | null>(null);
  const [sign, setSign] = useState<Part | null>(null);
  const [layout, setLayout] = useState<Layout>('stacked');
  const [width, setWidth] = useState(350);
  const [gap, setGap] = useState(8);
  const [maxKb, setMaxKb] = useState(50);
  const [result, setResult] = useState<{ blob: Blob; url: string; w: number; h: number; fits: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const runId = useRef(0);

  const setPart = (setter: typeof setPhoto, previous: Part | null) => async (file: File, fmt: DetectedFormat) => {
    try {
      const part = await loadPart(file, fmt);
      if (previous) { previous.bitmap.close(); URL.revokeObjectURL(previous.url); }
      setter(part);
      setError(null);
      trackEvent({ name: 'files_added', tool: 'photo-signature-joiner', count: 1 });
    } catch {
      setError(`${file.name} could not be opened.`);
    }
  };

  const validWidth = Number.isFinite(width) && width >= 50 && width <= 4000;
  const validKb = !Number.isFinite(maxKb) || maxKb === 0 || maxKb >= 2;

  useEffect(() => {
    if (!photo || !sign || !validWidth || !validKb) return;
    const id = ++runId.current;
    const timer = window.setTimeout(async () => {
      setWorking(true);
      try {
        const canvas = compose(photo.bitmap, sign.bitmap, layout, Math.round(width), Math.max(0, Math.round(gap || 0)));
        const png = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('render'))), 'image/png'));
        let blob: Blob;
        let fits = true;
        if (Number.isFinite(maxKb) && maxKb > 0) {
          const out = await runImageTask<CompressKbResult>({
            type: 'compress-kb', blob: png, format: 'png',
            options: { targetMaxBytes: Math.round(maxKb * 1024), outputFormat: 'jpeg', allowResize: false, allowAggressiveCompression: true, flattenTransparencyToJpeg: true, backgroundColor: '#ffffff' },
          });
          blob = out.blob;
          fits = out.targetReached;
        } else {
          blob = await runImageTask<{ blob: Blob }>({ type: 'compress-lossy', blob: png, format: 'jpeg', quality: 0.92 }).then((r) => r.blob);
        }
        if (id !== runId.current) return;
        setResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { blob, url: URL.createObjectURL(blob), w: canvas.width, h: canvas.height, fits };
        });
        setError(null);
      } catch {
        if (id === runId.current) setError('The combined image could not be created.');
      } finally {
        if (id === runId.current) setWorking(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [photo, sign, layout, width, gap, maxKb, validWidth, validKb]);

  return (
    <div className="joiner space-y-5">
      <div className="joiner-slots">
        <Slot label="1. Photo" part={photo} onFile={setPart(setPhoto, photo)} testId="joiner-photo" />
        <Slot label="2. Signature" part={sign} onFile={setPart(setSign, sign)} testId="joiner-signature" />
      </div>

      <div className="tool-panel joiner-settings">
        <div className="segmented" role="group" aria-label="Layout">
          <button type="button" aria-pressed={layout === 'stacked'} onClick={() => setLayout('stacked')}>Signature below</button>
          <button type="button" aria-pressed={layout === 'side'} onClick={() => setLayout('side')}>Side by side</button>
        </div>
        <label className="joiner-field">
          <span>Width (px)</span>
          <input className="tool-input" type="number" inputMode="numeric" min={50} max={4000} value={Number.isFinite(width) ? width : ''} onChange={(e) => setWidth(e.target.valueAsNumber)} />
        </label>
        <label className="joiner-field">
          <span>Gap (px)</span>
          <input className="tool-input" type="number" inputMode="numeric" min={0} max={200} value={Number.isFinite(gap) ? gap : ''} onChange={(e) => setGap(e.target.valueAsNumber)} />
        </label>
        <label className="joiner-field">
          <span>Max size (KB)</span>
          <input className="tool-input" type="number" inputMode="decimal" min={0} max={10240} value={Number.isFinite(maxKb) ? maxKb : ''} onChange={(e) => setMaxKb(e.target.valueAsNumber)} placeholder="No limit" />
        </label>
      </div>
      {!validWidth && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">Enter a width between 50 and 4,000 pixels.</p>}

      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}

      {photo && sign && result && (
        <div className="joiner-result">
          <div className="joiner-result__image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.url} alt="Combined photo and signature" width={result.w} height={result.h} />
          </div>
          <div className="joiner-result__info">
            <p role="status" className="font-mono">
              {working ? 'Updating…' : `${result.w} × ${result.h} px · ${formatBytes(result.blob.size)}`}
            </p>
            {!result.fits && <p className="tool-alert-warn text-sm p-3 rounded-lg">Could not fit under {maxKb} KB at this width. Reduce the width and try again.</p>}
            <button
              type="button"
              className="tool-btn tool-btn--primary"
              disabled={working}
              onClick={() => { triggerBlobDownload(result.blob, 'photo-signature.jpg'); trackEvent({ name: 'file_download', tool: 'photo-signature-joiner' }); }}
              data-testid="joiner-download"
            >
              <Download size={16} aria-hidden="true" /> Download JPG
            </button>
          </div>
        </div>
      )}
      {(!photo || !sign) && <p className="text-sm" style={{ color: 'var(--muted)' }}>Add both images to see the combined result.</p>}
    </div>
  );
}
