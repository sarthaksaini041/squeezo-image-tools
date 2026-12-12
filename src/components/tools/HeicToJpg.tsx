'use client';

import React, { useCallback, useRef, useState } from 'react';
import {
  formatBytes,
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

export function HeicToJpg() {
  const [quality, setQuality] = useState(90);
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [previewBlobs, setPreviewBlobs] = useState<Record<string, Blob>>({});
  const [isProcessing, setIsProcessing] = useState(false);
  const [decoderStatus, setDecoderStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [decoderLabel, setDecoderLabel] = useState<string>('Loaded on demand');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const processBatch = useCallback(async (batch: BatchItemResult[], q: number) => {
    if (batch.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsProcessing(true);

    try {
      setDecoderStatus((s) => (s === 'ready' ? 'ready' : 'loading'));

      await runBatchWithConcurrency(
        batch,
        async (item) => {
          setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
          const val = await validateImageFile(item.originalFile, ['heic', 'heif']);
          if (!val.valid) {
            throw new Error(val.error || 'Only HEIC or HEIF files are supported.');
          }

          const start = performance.now();
          const res = await runImageTask<{
            blob: Blob;
            previewOriginalBlob?: Blob;
            width: number;
            height: number;
            decoder: string;
            encoder: string;
          }>(
            {
              type: 'heic-to-jpg',
              blob: item.originalFile,
              quality: q,
              generatePreviewPng: true,
            },
            ctrl.signal
          );

          setDecoderStatus('ready');
          setDecoderLabel(res.decoder === 'native-browser' ? 'Native browser fast-path' : 'libheif WASM -> MozJPEG');

          trackEvent({
            name: 'process_success',
            tool: 'heic-to-jpg',
            format: 'jpeg',
            durationMs: Math.round(performance.now() - start),
          });
          return res;
        },
        {
          concurrency: 2,
          signal: ctrl.signal,
          onItemComplete: (idx, res) => {
            const item = batch[idx];
            if (res.previewOriginalBlob) {
              setPreviewBlobs((prev) => ({ ...prev, [item.id]: res.previewOriginalBlob! }));
            }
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
            trackEvent({ name: 'process_error', tool: 'heic-to-jpg', errorType: err.message });
            setItems((prev) =>
              prev.map((x) =>
                x.id === id
                  ? {
                      ...x,
                      status: 'error',
                      error: err.message || 'Could not decode HEIC file. The stream may be corrupted.',
                    }
                  : x
              )
            );
          },
        }
      );
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setItems((prev) =>
        prev.map((x) =>
          x.status === 'queued' || x.status === 'processing'
            ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'HEIC decoder failed to initialize.' }
            : x
        )
      );
    } finally {
      if (abortRef.current === ctrl) setIsProcessing(false);
    }
  }, []);

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'heic-to-jpg', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, quality);
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, quality);
  };

  const activeItem = items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done');
  const activeBeforeBlob = activeItem ? previewBlobs[activeItem.id] : undefined;

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/heic,image/heif,.heic,.heif"
        multiple
        allowedFormats={['heic', 'heif']}
        formatHint="Apple HEIC / HEIF files (.heic, .heif)"
        disabled={isProcessing}
        onFilesAccepted={handleFilesAccepted}
      />

      <ToolSettings title="JPG settings" value={quality + '% quality'}>
        <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-6 space-y-2">
            <div className="flex justify-between text-sm">
              <label htmlFor="heic-quality" style={{ color: 'var(--ink)' }}>
                Export JPEG quality
              </label>
              <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
                {quality}%
              </span>
            </div>
            <input
              id="heic-quality"
              type="range"
              min={40}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="md:col-span-3 text-xs" style={{ color: 'var(--muted)' }}>
            <span>Decoder: libheif WASM / Native</span>
            <span className="block font-mono mt-0.5" style={{ color: decoderStatus === 'ready' ? 'var(--accent-text)' : 'var(--muted)' }}>
              {decoderStatus === 'loading' ? 'Decoding HEIC...' : decoderLabel}
            </span>
          </div>

          <div className="md:col-span-3">
            {items.length > 0 && (
              <button type="button" onClick={reprocessAll} disabled={isProcessing} className="tool-btn tool-btn--primary w-full">
                {isProcessing ? 'Decoding...' : 'Re-convert all'}
              </button>
            )}
          </div>
        </div>
      </ToolSettings>

      <BatchQueue
        toolSlug="heic-to-jpg"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-heic-to-jpg.zip"
        selectedCompareId={selectedId}
        onSelectCompare={setSelectedId}
        onCancel={() => {
          abortRef.current?.abort();
          setIsProcessing(false);
          setItems(cancelPendingBatchItems);
        }}
        onRemoveItem={(id) => {
          setItems((prev) => prev.filter((x) => x.id !== id));
          setPreviewBlobs((prev) => {
            const copy = { ...prev };
            delete copy[id];
            return copy;
          });
        }}
        onClearAll={() => {
          setItems([]);
          setPreviewBlobs({});
          setSelectedId(null);
        }}
      />

      {activeItem && activeItem.status === 'done' && activeItem.outputBlob && activeBeforeBlob && (
        <div id="tool-comparison" className="tool-panel space-y-2">
          <div className="flex justify-between text-xs" style={{ color: 'var(--muted)' }}>
            <span>Converted JPG preview ({activeItem.outputWidth}×{activeItem.outputHeight} px)</span>
            <span>{formatBytes(activeItem.outputBlob.size)}</span>
          </div>
          <CompareSlider
            beforeBlob={activeBeforeBlob}
            afterBlob={activeItem.outputBlob}
            beforeLabel="Decoded HEIC"
            afterLabel="Exported JPG"
          />
        </div>
      )}
    </div>
  );
}
