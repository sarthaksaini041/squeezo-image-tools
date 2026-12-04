'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { decodeImageBitmap, runImageTask, triggerBlobDownload, type CompressKbResult, type DetectedFormat } from '@/lib/image-engine';
import { MAX_DIMENSION, MAX_PIXELS } from '@/lib/image-engine/magic-bytes';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

type Layout = 'stacked' | 'side';
interface Part { bitmap: ImageBitmap; name: string; url: string }
const bytesText = (bytes: number) => bytes.toLocaleString('en-US');

function releasePart(part: Part) {
  part.bitmap.close();
  URL.revokeObjectURL(part.url);
}

async function loadPart(file: File, format: DetectedFormat): Promise<Part> {
  const blob = format === 'heic' || format === 'heif'
    ? (await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false })).blob
    : file;
  const bitmap = await decodeImageBitmap(blob);
  return { bitmap, name: file.name, url: URL.createObjectURL(blob) };
}

function useImagePart(label: string) {
  const [part, setPart] = useState<Part | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(0);
  useEffect(() => () => { pending.current++; }, []);
  useEffect(() => () => { if (part) releasePart(part); }, [part]);

  async function pick(file: File, format: DetectedFormat) {
    const id = ++pending.current;
    setPart(null);
    setError('');
    setLoading(true);
    try {
      const next = await loadPart(file, format);
      if (id !== pending.current) { releasePart(next); return; }
      setPart(next);
      trackEvent({ name: 'files_added', tool: 'photo-signature-joiner', count: 1 });
    } catch {
      if (id === pending.current) setError(`The ${label} could not be opened. Try another JPG, PNG, WebP or HEIC.`);
    } finally {
      if (id === pending.current) setLoading(false);
    }
  }

  return { part, error, loading, pick };
}

function compose(photo: ImageBitmap, sign: ImageBitmap, layout: Layout, width: number, gap: number) {
  const available = width - gap;
  const rp = photo.width / photo.height;
  const rs = sign.width / sign.height;
  const sideHeight = Math.max(1, Math.round(available / (rp + rs)));
  const photoWidth = layout === 'stacked' ? width : Math.min(available - 1, Math.max(1, Math.round(available * rp / (rp + rs))));
  const photoHeight = layout === 'stacked' ? Math.max(1, Math.round(width / rp)) : sideHeight;
  const signWidth = layout === 'stacked' ? width : available - photoWidth;
  const signHeight = layout === 'stacked' ? Math.max(1, Math.round(width / rs)) : sideHeight;
  const height = layout === 'stacked' ? photoHeight + gap + signHeight : sideHeight;
  if (height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new Error('The combined image is too tall or large for the browser. Reduce the width or crop the inputs.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a canvas for the combined image.');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(photo, 0, 0, photoWidth, photoHeight);
  ctx.drawImage(sign, layout === 'stacked' ? 0 : photoWidth + gap, layout === 'stacked' ? photoHeight + gap : 0, signWidth, signHeight);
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
  const photo = useImagePart('photo');
  const sign = useImagePart('signature');
  const [layout, setLayout] = useState<Layout>('stacked');
  const [width, setWidth] = useState(350);
  const [gap, setGap] = useState(8);
  const [maxKb, setMaxKb] = useState(50);
  const [minKb, setMinKb] = useState(NaN);
  const [decimal, setDecimal] = useState(false);
  const unit = decimal ? 1000 : 1024;
  const minRaw = Number.isNaN(minKb) ? 0 : minKb * unit;
  const maxRaw = Number.isNaN(maxKb) ? 0 : maxKb * unit;
  const minBytes = Math.ceil(minRaw - Number.EPSILON * minRaw);
  const maxBytes = Math.floor(maxRaw + Number.EPSILON * maxRaw);

  const settingsError =
    !Number.isInteger(width) || width < 50 || width > 4000 ? 'Enter a whole width between 50 and 4,000 pixels.'
      : !Number.isInteger(gap) || gap < 0 || gap > 200 ? 'Enter a whole gap between 0 and 200 pixels.'
      : layout === 'side' && gap > width - 2 ? 'Use a smaller gap to leave room for both images.'
      : maxRaw !== 0 && (maxKb < 2 || maxKb > 10240) ? 'Enter a maximum between 2 and 10,240 KB, or leave it blank.'
      : minRaw < 0 || minKb > 10240 ? 'Enter a minimum between 0 and 10,240 KB, or leave it blank.'
      : minBytes > 0 && !maxBytes ? 'Enter a maximum when setting a minimum.'
      : minBytes > maxBytes ? 'The minimum and maximum must allow at least one whole byte.'
      : '';

  const request = useMemo(() => {
    if (settingsError || !photo.part || !sign.part) return null;
    return { photo: photo.part, sign: sign.part, layout, width, gap, minBytes, maxBytes };
  }, [photo.part, sign.part, settingsError, layout, width, gap, minBytes, maxBytes, unit]);
  type Request = NonNullable<typeof request>;
  type Finished =
    | { request: Request; error: string; url?: never }
    | { request: Request; error?: never; blob: Blob; url: string; w: number; h: number };
  const [finished, setFinished] = useState<Finished | null>(null);
  useEffect(() => () => { if (finished?.url) URL.revokeObjectURL(finished.url); }, [finished]);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { photo, sign, layout, width, gap, minBytes, maxBytes } = request;
        const canvas = compose(photo.bitmap, sign.bitmap, layout, width, gap);
        const png = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not render the combined image.'))), 'image/png'));
        controller.signal.throwIfAborted();
        const output = maxBytes
          ? await runImageTask<CompressKbResult>({
              type: 'compress-kb', blob: png, format: 'png',
              options: { targetMaxBytes: maxBytes, targetMinBytes: minBytes || undefined, outputFormat: 'jpeg', allowResize: false, allowAggressiveCompression: true, flattenTransparencyToJpeg: true, backgroundColor: '#ffffff' },
            }, controller.signal)
          : await runImageTask<{ blob: Blob }>({ type: 'compress-lossy', blob: png, format: 'jpeg', quality: 0.92 }, controller.signal);
        if (controller.signal.aborted) return;
        setFinished({ request, blob: output.blob, url: URL.createObjectURL(output.blob), w: canvas.width, h: canvas.height });
      } catch (error) {
        if (!controller.signal.aborted) setFinished({ request, error: error instanceof Error ? error.message : 'The combined image could not be created.' });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [request]);

  const current = finished?.request === request ? finished : null;
  const output = current?.url ? current : null;
  const above = Boolean(output && maxBytes && output.blob.size > maxBytes);
  const below = Boolean(output && output.blob.size < minBytes);
  const fits = !above && !below;

  return (
    <div className="joiner space-y-5">
      <div className="joiner-slots">
        <Slot label="1. Photo" part={photo.part} onFile={photo.pick} testId="joiner-photo" />
        <Slot label="2. Signature" part={sign.part} onFile={sign.pick} testId="joiner-signature" />
      </div>

      <div className="tool-panel space-y-3">
        <div className="joiner-settings">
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
            <input className="tool-input" type="number" inputMode="decimal" min={0} max={10240} step="any" value={Number.isFinite(maxKb) ? maxKb : ''} onChange={(e) => setMaxKb(e.target.valueAsNumber)} placeholder="No limit" />
          </label>
        </div>
        <details className="text-sm space-y-2">
          <summary className="cursor-pointer">Exact form limits</summary>
          <label className="joiner-field">
            <span>Min size (KB, optional)</span>
            <input className="tool-input" type="number" inputMode="decimal" min={0} max={10240} step="any" value={Number.isFinite(minKb) ? minKb : ''} onChange={(e) => setMinKb(e.target.valueAsNumber)} placeholder="No minimum" />
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={decimal} onChange={(e) => setDecimal(e.target.checked)} /> Use decimal KB (1,000 bytes)
          </label>
          <p className="m-0" style={{ color: 'var(--muted)' }}>A minimum may add padding. Follow your form’s instructions; these settings do not guarantee acceptance.</p>
        </details>
        {!settingsError && maxBytes > 0 && <p className="m-0 text-sm" style={{ color: 'var(--muted)' }}>{minBytes ? `Range: ${bytesText(minBytes)}–${bytesText(maxBytes)} bytes` : `Maximum: ${bytesText(maxBytes)} bytes`}</p>}
        {settingsError && <p role="alert" className="tool-alert-error m-0 text-sm p-3 rounded-lg">{settingsError}</p>}
      </div>

      {[photo.error, sign.error, current?.error].filter(Boolean).map((error) => (
        <p key={error} role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>
      ))}
      {(photo.loading || sign.loading || (request && !current)) && <p role="status" className="text-sm">{photo.loading || sign.loading ? 'Opening image…' : 'Creating combined JPG…'}</p>}
      {output && (
        <div className="joiner-result">
          <div className="joiner-result__image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={output.url} alt="Combined photo and signature" width={output.w} height={output.h} />
          </div>
          <div className="joiner-result__info">
            <p role="status" className="font-mono">{output.w} × {output.h} px · {bytesText(output.blob.size)} bytes</p>
            {!fits && <p className="tool-alert-warn text-sm p-3 rounded-lg">{above ? `Above the maximum of ${bytesText(maxBytes)} bytes. Reduce the width or raise the limit.` : `Below the minimum of ${bytesText(minBytes)} bytes.`}</p>}
            <button
              type="button"
              className={`tool-btn ${fits ? 'tool-btn--primary' : 'tool-btn--secondary'}`}
              onClick={() => { triggerBlobDownload(output.blob, 'photo-signature.jpg'); trackEvent({ name: 'file_download', tool: 'photo-signature-joiner' }); }}
              data-testid="joiner-download"
            >
              <Download size={16} aria-hidden="true" /> {fits ? 'Download JPG' : 'Download out-of-range JPG'}
            </button>
          </div>
        </div>
      )}
      {(!photo.part || !sign.part) && !photo.loading && !sign.loading && <p className="text-sm" style={{ color: 'var(--muted)' }}>Add both images to see the combined result.</p>}
    </div>
  );
}
