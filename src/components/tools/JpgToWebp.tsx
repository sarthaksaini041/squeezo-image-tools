'use client';

import { Checkbox } from '@/components/ui';

import React, { useCallback, useRef, useState } from 'react';
import {
  replaceFileExtension,
  runBatchWithConcurrency,
  runImageTask,
  validateImageFile,
  type BatchItemResult,
} from '@/lib/image-engine';
import { cancelPendingBatchItems } from '@/lib/image-engine/batch-state';
import { trackEvent } from '@/lib/analytics';
import { ToolSettings } from '@/components/ui/ToolSettings';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';

export function JpgToWebp() {
  const [quality, setQuality] = useState(82);
  const [sharpYuv, setSharpYuv] = useState(false);
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const processBatch = useCallback(async (batch: BatchItemResult[], q: number, useSharpYuv: boolean) => {
    if (batch.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsProcessing(true);

    await runBatchWithConcurrency(
      batch,
      async (item) => {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
        const val = await validateImageFile(item.originalFile, ['jpeg']);
        if (!val.valid) throw new Error(val.error || 'Only JPG/JPEG files are supported here.');

        const start = performance.now();
        const res = await runImageTask<{ blob: Blob; width: number; height: number; encoder?: string }>(
          { type: 'compress-lossy', blob: item.originalFile, format: 'webp', quality: q / 100, sharpYuv: useSharpYuv },
          ctrl.signal
        );
        trackEvent({ name: 'process_success', tool: 'jpg-to-webp', format: 'webp', durationMs: Math.round(performance.now() - start) });
        return res;
      },
      {
        signal: ctrl.signal,
        onItemComplete: (idx, res) => {
          const item = batch[idx];
          const sizeIncreased = res.blob.size > item.originalFile.size;
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    outputBlob: res.blob,
                    outputFilename: replaceFileExtension(item.originalFile.name, 'webp'),
                    outputBytes: res.blob.size,
                    originalWidth: res.width,
                    originalHeight: res.height,
                    outputWidth: res.width,
                    outputHeight: res.height,
                    meta: {
                      encoder: res.encoder === 'libwebp-wasm' ? 'libwebp WASM' : 'WebP',
                      note: `Converted at ${q}% WebP quality`,
                      warning: sizeIncreased
                        ? `This WebP is larger than its JPG source. Try a lower quality and compare the preview, or keep the smaller JPG.`
                        : undefined,
                    },
                  }
                : x
            )
          );
          setSelectedId((cur) => cur || item.id);
        },
        onItemError: (idx, err) => {
          if (ctrl.signal.aborted) return;
          const id = batch[idx].id;
          setItems((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'error', error: err.message } : x)));
        },
      }
    );

    if (abortRef.current === ctrl) setIsProcessing(false);
  }, []);

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'jpg-to-webp', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, quality, sharpYuv);
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, quality, sharpYuv);
  };

  const activeItem = items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done');

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/jpeg,.jpg,.jpeg"
        multiple
        allowedFormats={['jpeg']}
        formatHint="JPG / JPEG files"
        disabled={isProcessing}
        onFilesAccepted={handleFilesAccepted}
      />

      <ToolSettings title="WebP settings" value={quality + '% quality' + (sharpYuv ? ' · Sharp edges' : '')}>
        <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-6 space-y-2">
            <div className="flex justify-between text-sm">
              <label htmlFor="jpg2webp-q" style={{ color: 'var(--ink)' }}>
                WebP quality
              </label>
              <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
                {quality}%
              </span>
            </div>
            <input
              id="jpg2webp-q"
              type="range"
              min={30}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div className="md:col-span-3">
            <label className="flex items-start gap-2 text-xs cursor-pointer" style={{ color: 'var(--ink)' }}>
              <Checkbox
                checked={sharpYuv}
                onChange={(e) => setSharpYuv(e.target.checked)}
                className="mt-0.5 rounded border-black/30 text-[var(--ink)] focus:ring-[var(--focus)]"
              />
              <span>
                <strong className="block font-medium">Sharp chroma (text &amp; UI)</strong>
                <span style={{ color: 'var(--muted)' }}>Crisper colored edges &amp; small text</span>
              </span>
            </label>
          </div>
          <div className="md:col-span-3">
            {items.length > 0 && (
              <button type="button" onClick={reprocessAll} disabled={isProcessing} className="tool-btn tool-btn--primary w-full">
                {isProcessing ? 'Converting...' : 'Re-convert all'}
              </button>
            )}
          </div>
        </div>
      </ToolSettings>

      <BatchQueue
        toolSlug="jpg-to-webp"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-webp-images.zip"
        selectedCompareId={selectedId}
        onSelectCompare={setSelectedId}
        onCancel={() => {
          abortRef.current?.abort();
          setIsProcessing(false);
          setItems(cancelPendingBatchItems);
        }}
        onRemoveItem={(id) => setItems((prev) => prev.filter((x) => x.id !== id))}
        onClearAll={() => {
          setItems([]);
          setSelectedId(null);
        }}
      />

      {activeItem && activeItem.status === 'done' && activeItem.outputBlob && (
        <div id="tool-comparison" className="tool-panel">
          <CompareSlider beforeBlob={activeItem.originalFile} afterBlob={activeItem.outputBlob} beforeLabel="JPG" afterLabel="WebP" />
        </div>
      )}
    </div>
  );
}
