'use client';

import { useCallback, useState } from 'react';
import { replaceFileExtension, runImageTask } from '@/lib/image-engine';
import { isJpegBytes, isPngBytes, readDpi, writeJpegDpi, writePngDpi } from '@/lib/image-engine/dpi';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { useSimpleBatch } from './shared/useSimpleBatch';

const PRESETS = [72, 96, 150, 200, 300, 600];

function printSize(px: number, dpi: number) {
  const inches = px / dpi;
  return { cm: (inches * 2.54).toFixed(1), in: inches.toFixed(2) };
}

async function imageSize(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

export function DpiChanger() {
  const [dpi, setDpi] = useState(300);
  const valid = Number.isFinite(dpi) && dpi >= 1 && dpi <= 65535;

  const process = useCallback(async (file: File, signal: AbortSignal) => {
    let bytes = new Uint8Array(await file.arrayBuffer());
    let ext = 'jpg';
    let converted = false;

    if (!isJpegBytes(bytes) && !isPngBytes(bytes)) {
      const head = String.fromCharCode(...bytes.subarray(4, 12));
      const isHeic = /ftyp(heic|heix|hevc|mif1|msf1|heif)/.test(head);
      const res = isHeic
        ? await runImageTask<{ blob: Blob }>({ type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false }, signal)
        : await runImageTask<{ blob: Blob }>({ type: 'compress-lossy', blob: file, format: 'jpeg', quality: 0.95, backgroundColor: '#ffffff' }, signal);
      bytes = new Uint8Array(await res.blob.arrayBuffer());
      converted = true;
    } else if (isPngBytes(bytes)) {
      ext = 'png';
    }

    const before = readDpi(bytes);
    const out = ext === 'png' ? writePngDpi(bytes, dpi) : writeJpegDpi(bytes, dpi);
    const blob = new Blob([out], { type: ext === 'png' ? 'image/png' : 'image/jpeg' });
    const { width, height } = await imageSize(blob);
    const size = printSize(width, dpi);
    const sizeH = printSize(height, dpi);
    const was = before.x ? `${before.x} DPI` : 'not set';

    return {
      blob,
      filename: replaceFileExtension(file.name, ext),
      width,
      height,
      note: `${converted ? 'Converted to JPG. ' : ''}DPI ${was} → ${dpi}. Prints at ${size.cm} × ${sizeH.cm} cm (${size.in} × ${sizeH.in} in).`,
    };
  }, [dpi]);

  const batch = useSimpleBatch('change-image-dpi', process);

  return (
    <div className="space-y-6">
      <div className="tool-panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <label htmlFor="dpi-value" className="text-sm font-medium block">DPI</label>
            <input id="dpi-value" className="tool-input" style={{ width: 120 }} type="number" inputMode="numeric" min={1} max={65535}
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
        <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
          {valid ? 'Only the DPI label changes. Width, height and image quality stay the same.' : 'Enter a DPI between 1 and 65,535.'}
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
