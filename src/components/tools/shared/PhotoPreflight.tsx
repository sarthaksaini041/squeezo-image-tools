'use client';

import { useEffect, useRef, useState } from 'react';
import type { OutputFormat } from '@/lib/image-engine/types';
import { readJpegStoredDimensions } from '@/lib/image-engine/compression-estimate';
import { checkPhotoRequirements, parsePhotoRequirements, photoByteText, photoDpiText, photoTypeNames, type PhotoFacts } from '@/lib/image-engine/photo-preflight';

const INPUT = '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif';

export function PhotoPreflight({ maxBytes, strict, format }: { maxBytes?: number; strict: boolean; format: 'auto' | OutputFormat }) {
  const [min, setMin] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [dpi, setDpi] = useState('');
  const [facts, setFacts] = useState<PhotoFacts | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  useEffect(() => () => { request.current++; }, []);

  const rules = parsePhotoRequirements(maxBytes, strict, format, min, width, height, dpi);
  const issues = facts && rules ? checkPhotoRequirements(facts, rules) : [];

  async function inspect(file: File) {
    const id = ++request.current;
    setReading(true);
    setFacts(null);
    setError('');
    try {
      const { validateImageFile, MAX_DIMENSION, MAX_PIXELS } = await import('@/lib/image-engine/magic-bytes');
      const result = await validateImageFile(file, ['jpeg', 'png', 'webp', 'avif']);
      if (!result.valid) throw new Error(result.error || 'Choose a complete JPG, PNG, WebP or AVIF file.');
      // Use the actual header-detected MIME type, regardless of filename or picker metadata.
      const blob = file.slice(0, file.size, result.mimeType);
      // Resolution metadata is checked only for JPG/PNG, without reading the full image.
      const header = result.format === 'jpeg' || result.format === 'png'
        ? new Uint8Array(await blob.slice(0, 1_048_576).arrayBuffer())
        : null;
      const stored = header && result.format === 'jpeg' ? readJpegStoredDimensions(header) : null;
      const density = header ? (await import('@/lib/image-engine/dpi')).readDpi(header, { requireBothAxes: true }) : null;
      const storedDpi = density && density.x > 0 && density.y > 0 ? { x: density.x, y: density.y } : undefined;
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'none' });
      try {
        if (id !== request.current) return;
        if (bitmap.width > MAX_DIMENSION || bitmap.height > MAX_DIMENSION || bitmap.width * bitmap.height > MAX_PIXELS) {
          throw new Error('This image is too large for a safe browser check. Use a smaller photo.');
        }
        setFacts({ name: file.name, format: result.format, bytes: file.size, width: stored?.width ?? bitmap.width, height: stored?.height ?? bitmap.height, storedPixels: Boolean(stored), storedDpi });
      } finally {
        bitmap.close();
      }
    } catch (reason) {
      if (id === request.current) setError(reason instanceof DOMException
        ? 'This image could not be read. Try a complete JPG, PNG, WebP or AVIF file.'
        : reason instanceof Error ? reason.message : 'This image could not be read.');
    } finally {
      if (id === request.current) setReading(false);
    }
  }

  return (
    <div className="tool-panel mt-3 space-y-3" aria-label="Photo file check">
      <p className="m-0 text-sm">Inspect a photo you already have. This does not edit, upload or download it.</p>
      <p className="m-0 text-sm" style={{ color: 'var(--muted)' }}>
        Uses the maximum and output format above.
        {maxBytes === undefined ? ' Enter a valid maximum to check the rules.' : ` Limit: ${photoByteText(maxBytes)} bytes.`}
        {format !== 'auto' ? ` Required type: ${photoTypeNames[format]}.` : ' No required type selected.'}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { id: 'photo-check-min', label: 'Minimum KB (optional)', value: min, set: setMin, step: 'any' },
          { id: 'photo-check-width', label: 'Exact width in px (optional)', value: width, set: setWidth, step: 1 },
          { id: 'photo-check-height', label: 'Exact height in px (optional)', value: height, set: setHeight, step: 1 },
          { id: 'photo-check-dpi', label: 'Expected DPI (JPG/PNG, optional)', value: dpi, set: setDpi, step: 1 },
        ].map(({ id, label, value, set, step }) => (
          <div key={id} className="min-w-0">
            <label htmlFor={id} className="mb-1 block text-sm">{label}</label>
            <input id={id} type="number" min={step === 'any' ? undefined : 1} step={step} value={value}
              className="tool-input w-full" onChange={(event) => set(event.target.value)} />
          </div>
        ))}
      </div>
      {!rules && maxBytes !== undefined && (
        <p className="m-0 text-sm text-red-700" role="alert">Check the minimum and maximum, use whole pixel sizes from 1 to 16,384, and enter a whole DPI from 1 to 65,535 if needed.</p>
      )}
      <label className="tool-btn tool-btn--secondary relative inline-flex cursor-pointer focus-within:outline-2 focus-within:outline-offset-2">
        <span>{reading ? 'Reading photo…' : 'Choose a photo to check'}</span>
        <input className="sr-only" type="file" accept={INPUT} aria-label="Choose a photo to check" data-testid="photo-check-file"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void inspect(file);
          }} />
      </label>
      {reading && <p className="sr-only" role="status">Reading photo on this device.</p>}
      {error && <p className="m-0 text-sm text-red-700" role="alert">{error}</p>}
      {facts && (
        <div className="space-y-1 text-sm" role="status" data-testid="photo-check-result">
          <strong className="block break-all">{facts.name}</strong>
          <p className="m-0" data-testid="photo-check-facts">
            {photoTypeNames[facts.format]} · {photoByteText(facts.bytes)} bytes · {facts.width} × {facts.height} px
          </p>
          {facts.format === 'jpeg' && !facts.storedPixels && (
            <p className="m-0 text-xs">Showing browser-decoded pixels; stored JPG dimensions could not be verified.</p>
          )}
          {dpi.trim() && facts.storedDpi && (
            <p className="m-0" data-testid="photo-check-dpi-result">Stored resolution: {photoDpiText(facts.storedDpi)}.</p>
          )}
          {rules && (issues.length ? (
            <ul className="m-0 list-disc pl-5 text-amber-800">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
          ) : <p className="m-0 font-medium">Matches the settings you entered.</p>)}
        </div>
      )}
      <p className="m-0 text-xs" style={{ color: 'var(--muted)' }}>Check framing, legibility and any other requirements on the form separately.</p>
    </div>
  );
}
