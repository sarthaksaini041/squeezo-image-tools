'use client';

import { useCallback, useEffect, useState } from 'react';
import { detectFormatFromBytes, padJpegToMinimum, replaceFileExtension, runImageTask } from '@/lib/image-engine';
import { INCREASE_KB_DECIMAL_HASH } from '@/data/site';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { useSimpleBatch } from './shared/useSimpleBatch';

const PRESETS = [20, 30, 50, 100, 200];
const bytesLabel = (bytes: number) => `${bytes.toLocaleString('en')} bytes`;

interface LossyResult { blob: Blob; width: number; height: number }

async function toJpeg(file: File, format: string, quality: number, signal: AbortSignal): Promise<LossyResult> {
  if (format === 'heic' || format === 'heif') {
    const res = await runImageTask<LossyResult>({ type: 'heic-to-jpg', blob: file, quality, generatePreviewPng: false }, signal);
    return res;
  }
  return runImageTask<LossyResult>({ type: 'compress-lossy', blob: file, format: 'jpeg', quality, backgroundColor: '#ffffff' }, signal);
}

export function IncreaseKb() {
  const [targetKb, setTargetKb] = useState(20);
  const [decimal, setDecimal] = useState(false);
  useEffect(() => {
    const activateDecimal = () => {
      if (window.location.hash === INCREASE_KB_DECIMAL_HASH) setDecimal(true);
    };
    activateDecimal();
    window.addEventListener('hashchange', activateDecimal);
    return () => window.removeEventListener('hashchange', activateDecimal);
  }, []);
  const valid = Number.isFinite(targetKb) && targetKb >= 1 && targetKb <= 10240;
  const target = Math.round(targetKb * (decimal ? 1000 : 1024));

  const process = useCallback(async (file: File, signal: AbortSignal) => {
    const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const format = detectFormatFromBytes(head);
    const name = replaceFileExtension(file.name, 'jpg');

    let jpeg: Blob;
    let width: number | undefined;
    let height: number | undefined;


    if (format === 'jpeg') {
      // Keep the original image data untouched; only add filler bytes.
      jpeg = file;
    } else {
      let res = await toJpeg(file, format, 0.95, signal);
      if (res.blob.size > target) {
        let lo = 0.4;
        let hi = 0.95;
        let best: LossyResult | null = null;
        for (let i = 0; i < 6; i++) {
          const q = (lo + hi) / 2;
          const attempt = await toJpeg(file, format, q, signal);
          if (attempt.blob.size <= target) { best = attempt; lo = q; } else { hi = q; }
        }
        res = best ?? res;
      }
      jpeg = res.blob;
      width = res.width;
      height = res.height;
    }

    if (jpeg.size >= target) {
      return {
        blob: jpeg,
        filename: name,
        width,
        height,
        note: format === 'jpeg' ? undefined : 'Converted to JPG.',
        warning: jpeg.size > target
          ? `The JPG is ${bytesLabel(jpeg.size)}, already above the ${bytesLabel(target)} target. It was not enlarged.`
          : undefined,
      };
    }

    const padded = await padJpegToMinimum(jpeg, target);
    if (padded.size !== target) throw new Error('Could not reach the requested byte size.');
    return {
      blob: padded, filename: name, width, height,
      note: format === 'jpeg'
        ? `Increased to ${bytesLabel(padded.size)}. JPG pixels unchanged.`
        : `Converted to JPG, then increased to ${bytesLabel(padded.size)}.`,
    };
  }, [target]);

  const batch = useSimpleBatch('increase-image-size-in-kb', process);

  return (
    <div className="space-y-6">
      <div className="tool-panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <label htmlFor="increase-target" className="text-sm font-medium block">Target size</label>
            <div className="kb-size-field">
              <input id="increase-target" className="kb-size-input tool-input" type="number" inputMode="decimal" min={1} max={10240} step="any"
                value={Number.isFinite(targetKb) ? targetKb : ''} onChange={(e) => setTargetKb(e.target.valueAsNumber)} aria-describedby="increase-hint" />
              <span aria-hidden="true" className="text-sm font-semibold" style={{ paddingInline: 10 }}>KB</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common sizes">
            {PRESETS.map((kb) => (
              <button key={kb} type="button" className={`tool-chip ${targetKb === kb ? 'is-active' : ''}`} aria-pressed={targetKb === kb} onClick={() => setTargetKb(kb)}>
                {kb} KB
              </button>
            ))}
          </div>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">How to count KB</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="increase-kb-unit" checked={!decimal} onChange={() => setDecimal(false)} />
              1 KB = 1,024 bytes
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="increase-kb-unit" checked={decimal} onChange={() => setDecimal(true)} />
              1 KB = 1,000 bytes (decimal)
            </label>
          </div>
        </fieldset>
        <p id="increase-hint" className="text-sm m-0" style={{ color: 'var(--muted)' }}>
          {valid ? `Target: ${bytesLabel(target)}. Larger JPGs are left unchanged.` : 'Enter a size between 1 and 10,240 KB.'}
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
        toolSlug="increase-image-size-in-kb"
        items={batch.items}
        isProcessing={batch.isProcessing}
        zipFilename="squeezo-increased.zip"
        retryAction={batch.items.length > 0 && valid ? (
          <button type="button" onClick={batch.reprocessAll} className="tool-btn tool-btn--secondary tool-btn--sm">Apply {bytesLabel(target)} to all</button>
        ) : undefined}
        onCancel={batch.cancel}
        onRemoveItem={batch.remove}
        onClearAll={batch.clear}
      />
    </div>
  );
}
