'use client';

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
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';

export function JpgCompressor() {
  const [autoMode, setAutoMode] = useState(true);
  const [quality, setQuality] = useState(82);
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const effectiveQuality = autoMode ? 0.82 : quality / 100;

  const processBatch = useCallback(async (batch: BatchItemResult[], q: number) => {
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
        if (!val.valid) throw new Error(val.error || 'Invalid JPEG file.');

        const start = performance.now();
        const res = await runImageTask<{ blob: Blob; width: number; height: number; encoder?: string }>(
          { type: 'compress-lossy', blob: item.originalFile, format: 'jpeg', quality: q },
          ctrl.signal
        );
        trackEvent({ name: 'process_success', tool: 'jpg-compressor', format: 'jpeg', durationMs: Math.round(performance.now() - start) });
        return res;
      },
      {
        signal: ctrl.signal,
        onItemComplete: (idx, res) => {
          const item = batch[idx];
          const keptOriginal = res.blob.size > item.originalFile.size;
          const finalBlob = keptOriginal ? item.originalFile : res.blob;
          const warn = keptOriginal
            ? 'Original JPEG is already smaller than this quality setting; kept original bytes.'
            : undefined;
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    outputBlob: finalBlob,
                    outputFilename: replaceFileExtension(item.originalFile.name, 'jpg', '-compressed'),
                    outputBytes: finalBlob.size,
                    originalWidth: res.width,
                    originalHeight: res.height,
                    outputWidth: res.width,
                    outputHeight: res.height,
                    meta: {
                      note: keptOriginal ? 'Original kept, so no quality change was applied.' : `Compressed at ${Math.round(q * 100)}% quality.`,
                      encoder: keptOriginal ? 'Original passthrough' : res.encoder === 'mozjpeg-wasm' ? 'MozJPEG progressive' : 'JPEG',
                      ...(warn ? { warning: warn } : {}),
                    },
                  }
                : x
            )
          );
          setSelectedId((cur) => cur || item.id);
        },
        onItemError: (idx, err) => {
          if (ctrl.signal.aborted) return;
          const targetId = batch[idx].id;
          setItems((prev) => prev.map((x) => (x.id === targetId ? { ...x, status: 'error', error: err.message } : x)));
        },
      }
    );

    if (abortRef.current === ctrl) setIsProcessing(false);
  }, []);

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'jpg-compressor', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, effectiveQuality);
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, effectiveQuality);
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

      <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-4 space-y-2">
          <span className="text-sm font-medium block" style={{ color: 'var(--ink)' }}>
            Compression preset
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAutoMode(true)} aria-pressed={autoMode} className={`tool-chip ${autoMode ? 'is-active' : ''}`}>
              Auto (82%)
            </button>
            <button type="button" onClick={() => setAutoMode(false)} aria-pressed={!autoMode} className={`tool-chip ${!autoMode ? 'is-active' : ''}`}>
              Custom quality
            </button>
          </div>
        </div>

        <div className="md:col-span-5 space-y-2">
          <div className="flex justify-between text-sm">
            <label htmlFor="jpg-quality-slider" style={{ color: 'var(--ink)' }}>
              JPEG quality
            </label>
            <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
              {autoMode ? 82 : quality}%
            </span>
          </div>
          <input
            id="jpg-quality-slider"
            type="range"
            min={10}
            max={98}
            disabled={autoMode}
            value={autoMode ? 82 : quality}
            onChange={(e) => setQuality(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="md:col-span-3">
          {items.length > 0 && (
            <button type="button" onClick={reprocessAll} disabled={isProcessing} className="tool-btn tool-btn--primary w-full">
              {isProcessing ? 'Working...' : 'Apply to all'}
            </button>
          )}
        </div>
      </div>

      <BatchQueue
        toolSlug="jpg-compressor"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-compressed-jpgs.zip"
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
          <CompareSlider beforeBlob={activeItem.originalFile} afterBlob={activeItem.outputBlob} />
        </div>
      )}
    </div>
  );
}
