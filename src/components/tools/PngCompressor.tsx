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

export function PngCompressor() {
  const [mode, setMode] = useState<'lossless' | 'lossy'>('lossy');
  const [colors, setColors] = useState(128);
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const processBatch = useCallback(async (batch: BatchItemResult[], optMode: 'lossless' | 'lossy', colorCount: number) => {
    if (batch.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsProcessing(true);

    await runBatchWithConcurrency(
      batch,
      async (item) => {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
        const val = await validateImageFile(item.originalFile, ['png']);
        if (!val.valid) throw new Error(val.error || 'Invalid PNG file.');

        const start = performance.now();
        const res = await runImageTask<{ blob: Blob; width: number; height: number; hasAlpha: boolean; modeUsed?: 'lossless' | 'lossy'; usedOriginalFallback: boolean }>(
          { type: 'compress-png', blob: item.originalFile, mode: optMode, colors: colorCount },
          ctrl.signal
        );
        trackEvent({ name: 'process_success', tool: 'png-compressor', format: 'png', durationMs: Math.round(performance.now() - start) });
        return res;
      },
      {
        signal: ctrl.signal,
        ...(optMode === 'lossless' ? { concurrency: 1 } : {}),
        onItemComplete: (idx, res) => {
          const item = batch[idx];
          const warn = res.usedOriginalFallback
            ? 'No smaller strict-lossless output was verified. The original PNG was kept byte-for-byte.'
            : optMode === 'lossy' && res.modeUsed === 'lossless'
              ? 'Unquantized re-encoding was smaller than palette quantization.'
              : undefined;
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    outputBlob: res.blob,
                    outputFilename: replaceFileExtension(item.originalFile.name, 'png', '-min'),
                    outputBytes: res.blob.size,
                    originalWidth: res.width,
                    originalHeight: res.height,
                    outputWidth: res.width,
                    outputHeight: res.height,
                    meta: { hasAlpha: res.hasAlpha, modeUsed: res.modeUsed || optMode, warning: warn },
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
    trackEvent({ name: 'files_added', tool: 'png-compressor', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, mode, colors);
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, mode, colors);
  };

  const activeItem = items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done');

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/png,.png"
        multiple
        allowedFormats={['png']}
        formatHint="PNG files (transparent or opaque)"
        disabled={isProcessing}
        onFilesAccepted={handleFilesAccepted}
      />

      <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-5 space-y-2">
          <span className="text-sm font-medium block" style={{ color: 'var(--ink)' }}>
            PNG compression
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('lossy')}
              className={`tool-chip ${mode === 'lossy' ? 'is-active' : ''}`}
              aria-pressed={mode === 'lossy'}
              data-testid="png-mode-lossy"
            >
              Reduce colors (lossy)
            </button>
            <button
              type="button"
              onClick={() => setMode('lossless')}
              className={`tool-chip ${mode === 'lossless' ? 'is-active' : ''}`}
              aria-pressed={mode === 'lossless'}
              data-testid="png-mode-lossless"
            >
              Strict Lossless
            </button>
          </div>
        </div>

        <div className="md:col-span-4 space-y-2">
          <div className="flex justify-between text-sm">
            <label htmlFor="png-colors-slider" style={{ color: 'var(--ink)' }}>
              {mode === 'lossy' ? 'Maximum colors' : 'Original colors and transparency'}
            </label>
            <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
              {mode === 'lossy' ? `${colors} colors` : 'Lossless'}
            </span>
          </div>
          <input
            id="png-colors-slider"
            type="range"
            min={16}
            max={256}
            step={16}
            disabled={mode === 'lossless'}
            value={colors}
            onChange={(e) => setColors(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="md:col-span-3">
          {items.length > 0 && (
            <button type="button" onClick={reprocessAll} disabled={isProcessing} className="tool-btn tool-btn--primary w-full">
              {isProcessing ? 'Compressing...' : 'Re-run PNG batch'}
            </button>
          )}
        </div>
      </div>

      <BatchQueue
        toolSlug="png-compressor"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-compressed-pngs.zip"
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
          <CompareSlider beforeBlob={activeItem.originalFile} afterBlob={activeItem.outputBlob} checkerboard />
        </div>
      )}
    </div>
  );
}
