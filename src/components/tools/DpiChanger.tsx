'use client';

import { useCallback, useState } from 'react';
import { replaceFileExtension, runImageTask } from '@/lib/image-engine';
import { isJpegBytes, isPngBytes, readDpi, writeJpegDpi, writePngDpi } from '@/lib/image-engine/dpi';
import { detectFormatFromBytes } from '@/lib/image-engine/magic-bytes';
import { printLength } from './shared/print-length';
import { DropZone } from './shared/DropZone';
import { DpiInspector } from './shared/DpiInspector';
import { BatchQueue } from './shared/BatchQueue';
import { useSimpleBatch } from './shared/useSimpleBatch';

const PRESETS = [72, 96, 150, 200, 300, 600];

function printSize(px: number, dpi: number) {
  const inches = px / dpi;
  return { cm: printLength(inches * 2.54, 1), in: printLength(inches, 2) };
}

async function imageSize(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

export function DpiChanger() {
  const [dpi, setDpi] = useState(300);
  const valid = Number.isInteger(dpi) && dpi >= 1 && dpi <= 65535;

  const process = useCallback(async (file: File, signal: AbortSignal) => {
    let bytes = new Uint8Array(await file.arrayBuffer());
    let ext = 'jpg';
    let converted = false;

    if (!isJpegBytes(bytes) && !isPngBytes(bytes)) {
      const format = detectFormatFromBytes(bytes.subarray(0, 512));
      const isHeic = format === 'heic' || format === 'heif';
      const res = isHeic
        ? await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false }, signal)
        : await runImageTask<{ blob: Blob }>({ type: 'compress-lossy', blob: file, format: 'jpeg', quality: 0.95, backgroundColor: '#ffffff' }, signal);
      bytes = new Uint8Array(await res.blob.arrayBuffer());
      converted = true;
    } else if (isPngBytes(bytes)) {
      ext = 'png';
    }

    const before = converted ? null : readDpi(bytes);
    const out = ext === 'png' ? writePngDpi(bytes, dpi) : writeJpegDpi(bytes, dpi);
    const written = readDpi(out);
    if (written.x !== dpi || written.y !== dpi) throw new Error('The requested DPI could not be verified in the output file.');
    const blob = new Blob([out], { type: ext === 'png' ? 'image/png' : 'image/jpeg' });
    const { width, height } = await imageSize(blob);
    const size = printSize(width, dpi);
    const sizeH = printSize(height, dpi);
    const was = before?.x && before.y ? `${before.x === before.y ? before.x : `${before.x} × ${before.y}`} DPI` : 'not set';

    return {
      blob,
      filename: replaceFileExtension(file.name, ext),
      width,
      height,
      note: `${converted ? `Converted to JPG. Verified ${written.x} DPI.` : `DPI ${was} → ${written.x}.`} Print size: ${size.cm} × ${sizeH.cm} cm (${size.in} × ${sizeH.in} in).`,
    };
  }, [dpi]);

  const batch = useSimpleBatch('change-image-dpi', process);

  return (
    <div className="space-y-6">
      <div className="tool-panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <label htmlFor="dpi-value" className="text-sm font-medium block">DPI</label>
            <input id="dpi-value" className="tool-input" style={{ width: 120 }} type="number" inputMode="numeric" min={1} max={65535} step={1} aria-invalid={!valid} aria-describedby="dpi-help"
              value={Number.isFinite(dpi) ? dpi : ''} onChange={(e) => setDpi(e.target.valueAsNumber)} />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common DPI values">
            {PRESETS.map((v) => (
              <button key={v} type="button" className={`tool-chip ${dpi === v ? 'is-active' : ''}`} aria-pressed={dpi === v} onClick={() => setDpi(v)}>
                {v}
              </button>
            ))}
          </div>
        </div>
        <p id="dpi-help" className="text-sm m-0" style={{ color: 'var(--muted)' }}>
          {valid ? 'JPG and PNG pixels stay unchanged. WebP and HEIC are converted to JPG.' : 'Enter a whole-number DPI between 1 and 65,535.'}
        </p>
      </div>

      <DropZone
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
        multiple
        allowedFormats={['jpeg', 'png', 'webp', 'heic', 'heif']}
        formatHint="JPG, PNG, WebP or HEIC"
        disabled={batch.isProcessing || !valid}
        onFilesAccepted={batch.addFiles}
      />

      <details className="tool-panel">
        <summary className="cursor-pointer font-medium">Check an image’s current DPI</summary>
        <DpiInspector />
      </details>

      <BatchQueue
        toolSlug="change-image-dpi"
        items={batch.items}
        isProcessing={batch.isProcessing}
        zipFilename="squeezo-dpi.zip"
        retryAction={batch.items.length > 0 && valid ? (
          <button type="button" onClick={batch.reprocessAll} className="tool-btn tool-btn--secondary tool-btn--sm">Apply {dpi} DPI to all</button>
        ) : undefined}
        onCancel={batch.cancel}
        onRemoveItem={batch.remove}
        onClearAll={batch.clear}
      />
    </div>
  );
}
