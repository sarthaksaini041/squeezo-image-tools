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
import { ToolSettings } from '@/components/ui/ToolSettings';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';

const BG_SWATCHES = [
  { label: 'White', hex: '#ffffff' },
  { label: 'Light gray', hex: '#eef0f3' },
  { label: 'Black', hex: '#0b0c0e' },
];

export function WebpToJpg() {
  const [quality, setQuality] = useState(90);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const processBatch = useCallback(async (batch: BatchItemResult[], q: number, bg: string) => {
    if (batch.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsProcessing(true);

    await runBatchWithConcurrency(
      batch,
      async (item) => {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
        const val = await validateImageFile(item.originalFile, ['webp']);
        if (!val.valid) throw new Error(val.error || 'Only WebP files are accepted.');

        const start = performance.now();
        const res = await runImageTask<{ blob: Blob; width: number; height: number; hasAlpha: boolean; encoder?: string }>(
          { type: 'compress-lossy', blob: item.originalFile, format: 'jpeg', quality: q / 100, backgroundColor: bg },
          ctrl.signal
        );
        trackEvent({ name: 'process_success', tool: 'webp-to-jpg', format: 'jpeg', durationMs: Math.round(performance.now() - start) });
        return res;
      },
      {
        signal: ctrl.signal,
        onItemComplete: (idx, res) => {
          const item = batch[idx];
          const warn = res.hasAlpha
            ? `Transparent pixels were composited onto ${bg} because JPEG does not support transparency.`
            : undefined;
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    outputBlob: res.blob,
                    outputFilename: replaceFileExtension(item.originalFile.name, 'jpg'),
                    outputBytes: res.blob.size,
                    originalWidth: res.width,
                    originalHeight: res.height,
                    outputWidth: res.width,
                    outputHeight: res.height,
                    meta: {
                      encoder: res.encoder === 'mozjpeg-wasm' ? 'MozJPEG progressive' : 'JPEG',
                      note: `Converted at ${q}% JPG quality`,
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
          const id = batch[idx].id;
          setItems((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'error', error: err.message } : x)));
        },
      }
    );

    if (abortRef.current === ctrl) setIsProcessing(false);
  }, []);

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'webp-to-jpg', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, quality, bgColor);
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, quality, bgColor);
  };

  const activeItem = items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done');

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/webp,.webp"
        multiple
        allowedFormats={['webp']}
        formatHint="WebP files (lossy, lossless, or transparent)"
        disabled={isProcessing}
        onFilesAccepted={handleFilesAccepted}
      />

      <ToolSettings title="JPG settings" value={`${quality}% quality · Fill transparency with ${BG_SWATCHES.find(s => s.hex === bgColor)?.label.toLowerCase() ?? bgColor}`}>
        <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-5 space-y-2">
            <span className="text-sm font-medium block" style={{ color: 'var(--ink)' }}>
              Background color for transparent WebP inputs
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {BG_SWATCHES.map((s) => (
                <button
                  key={s.hex}
                  type="button"
                  onClick={() => setBgColor(s.hex)}
                  aria-pressed={bgColor.toLowerCase() === s.hex}
                  className={`tool-chip ${bgColor.toLowerCase() === s.hex ? 'is-active' : ''}`}
                >
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 rounded-full border border-black/25"
                    style={{ background: s.hex }}
                  />
                  {s.label}
                </button>
              ))}
              <label className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                <span>Custom</span>
                <input
                  type="color"
                  aria-label="Custom background fill color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-9 h-8 rounded border border-black/20 bg-white cursor-pointer"
                  data-testid="webp-bg-color"
                />
              </label>
            </div>
          </div>

          <div className="md:col-span-4 space-y-2">
            <div className="flex justify-between text-sm">
              <label htmlFor="webp2jpg-q" style={{ color: 'var(--ink)' }}>
                JPEG quality
              </label>
              <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
                {quality}%
              </span>
            </div>
            <input
              id="webp2jpg-q"
              type="range"
              min={30}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="md:col-span-3">
            {items.length > 0 && (
              <button type="button" onClick={reprocessAll} disabled={isProcessing} className="tool-btn tool-btn--primary w-full">
                {isProcessing ? 'Converting...' : 'Apply & convert'}
              </button>
            )}
          </div>
        </div>
      </ToolSettings>

      <BatchQueue
        toolSlug="webp-to-jpg"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-webp-to-jpg.zip"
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
          <CompareSlider beforeBlob={activeItem.originalFile} afterBlob={activeItem.outputBlob} beforeLabel="WebP" afterLabel="JPG" />
        </div>
      )}
    </div>
  );
}
