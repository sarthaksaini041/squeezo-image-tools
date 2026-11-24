'use client';

import { Select, Checkbox } from '@/components/ui';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatBytes,
  getSafeConcurrency,
  replaceFileExtension,
  runBatchWithConcurrency,
  runImageTask,
  validateImageFile,
  type BatchItemResult,
  type CompressKbResult,
  type DetectedFormat,
  type OutputFormat,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';

const KB_PRESETS = [20, 30, 50, 100, 200, 500];

const INPUT_FORMATS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'gif', 'bmp'];

function compressionSettingsKey(kb: number, format: 'auto' | OutputFormat, resize: boolean, aggressive: boolean, background: string) {
  return JSON.stringify([Math.round(kb * 1024), format, resize, aggressive, format === 'jpeg' ? background : null]);
}

export function ExactKbCompressor() {
  const [targetKb, setTargetKb] = useState<number>(50);
  const [outputFormat, setOutputFormat] = useState<'auto' | OutputFormat>('auto');
  const [allowResize, setAllowResize] = useState<boolean>(true);
  const [allowAggressive, setAllowAggressive] = useState(false);
  const [flattenBg, setFlattenBg] = useState<string>('#ffffff');
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const requestedSize = Number(new URLSearchParams(window.location.search).get('kb'));
    if (KB_PRESETS.includes(requestedSize)) setTargetKb(requestedSize);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const processBatch = useCallback(
    async (newItems: BatchItemResult[], kb: number, fmt: 'auto' | OutputFormat, resize: boolean, aggressive: boolean, bg: string) => {
      if (newItems.length === 0) return;
      if (!Number.isFinite(kb) || kb < 1 || kb > 10240) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsProcessing(true);

      const targetMaxBytes = Math.round(kb * 1024);
      const settingsKey = compressionSettingsKey(kb, fmt, resize, aggressive, bg);

      await runBatchWithConcurrency(
        newItems,
        async (item) => {
          setItems((prev) =>
            prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x))
          );

          const val = await validateImageFile(item.originalFile, INPUT_FORMATS);
          if (!val.valid) throw new Error(val.error || 'Unsupported file.');

          const start = performance.now();
          const result = await runImageTask<CompressKbResult>(
            {
              type: 'compress-kb',
              blob: item.originalFile,
              format: val.format,
              options: {
                targetMaxBytes,
                outputFormat: fmt,
                allowResize: resize,
                allowAggressiveCompression: aggressive,
                backgroundColor: bg,
                flattenTransparencyToJpeg: fmt === 'jpeg',
              },
            },
            ctrl.signal
          );
          const durationMs = Math.round(performance.now() - start);
          trackEvent({
            name: 'process_success',
            tool: 'compress-image-to-kb',
            format: result.format,
            durationMs,
          });
          return result;
        },
        {
          signal: ctrl.signal,
          concurrency: Math.min(2, getSafeConcurrency()),
          onItemComplete: (idx, res) => {
            const targetId = newItems[idx].id;
            const outExt = res.format === 'jpeg' ? 'jpg' : res.format;
            const suffix = res.targetReached ? `-${kb}kb` : '-compressed';
            const outName = replaceFileExtension(newItems[idx].originalFile.name, outExt, suffix);
            setItems((prev) =>
              prev.map((x) =>
                x.id === targetId
                  ? {
                      ...x,
                      status: 'done',
                      outputBlob: res.blob,
                      previewOriginalBlob: res.previewOriginalBlob,
                      outputFilename: outName,
                      outputBytes: res.actualBytes,
                      originalWidth: res.originalWidth,
                      originalHeight: res.originalHeight,
                      outputWidth: res.outputWidth,
                      outputHeight: res.outputHeight,
                      meta: {
                        targetKb: kb,
                        settingsKey,
                        compressionKind: res.compressionKind,
                        encoder: res.encoderUsed,
                        targetReached: res.targetReached,
                        preservedAlpha: res.preservedAlpha,
                        resized: res.resized,
                        warning: res.warning,
                      },
                    }
                  : x
              )
            );
            setSelectedId((cur) => cur || targetId);
          },
          onItemError: (idx, err) => {
            if (ctrl.signal.aborted) return;
            const targetId = newItems[idx].id;
            trackEvent({
              name: 'process_error',
              tool: 'compress-image-to-kb',
              errorType: err.message,
            });
            setItems((prev) =>
              prev.map((x) => (x.id === targetId ? { ...x, status: 'error', error: err.message } : x))
            );
          },
        }
      );

      if (abortRef.current === ctrl) setIsProcessing(false);
    },
    []
  );

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'compress-image-to-kb', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    const merged = [...items, ...created];
    setItems(merged);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    const pending = merged.filter((item) => item.status === 'queued' || item.status === 'processing');
    void processBatch(pending, targetKb, outputFormat, allowResize, allowAggressive, flattenBg);
  };

  const reprocessAll = () => {
    if (items.length === 0) return;
    const reset = items.map(({ id, originalFile, originalBytes }) => ({
      id,
      originalFile,
      originalBytes,
      status: 'queued' as const,
    }));
    setItems(reset);
    void processBatch(reset, targetKb, outputFormat, allowResize, allowAggressive, flattenBg);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setIsProcessing(false);
    setItems((prev) =>
      prev.map((i) => (i.status === 'queued' || i.status === 'processing' ? { ...i, status: 'cancelled' } : i))
    );
  };

  const invalidTarget = !Number.isFinite(targetKb) || targetKb < 1 || targetKb > 10240;
  const settingsKey = compressionSettingsKey(targetKb, outputFormat, allowResize, allowAggressive, flattenBg);
  const currentItems: BatchItemResult[] = items.map((item) => {
    if (item.status === 'done' && (invalidTarget || item.meta?.settingsKey !== settingsKey)) {
      const { id, originalFile, originalBytes } = item;
      return { id, originalFile, originalBytes, status: 'stale' };
    }
    return item;
  });
  const activeItem =
    currentItems.find((item) => item.status === 'done' && item.id === selectedId) ??
    currentItems.find((item) => item.status === 'done');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-2">
            <span className="text-sm font-medium block" style={{ color: 'var(--ink)' }}>
              Target maximum file size (KB)
            </span>
            <div className="flex flex-wrap gap-2">
              {KB_PRESETS.map((kb) => (
                <button
                  key={kb}
                  type="button"
                  onClick={() => setTargetKb(kb)}
                  aria-pressed={targetKb === kb}
                  className={`tool-chip ${targetKb === kb ? 'is-active' : ''}`}
                  data-testid={`preset-kb-${kb}`}
                >
                  {kb} KB
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="custom-kb-input" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                Custom target size (KB)
              </label>
              <input
                id="custom-kb-input"
                type="number"
                min={1}
                max={10240}
                step="any"
                aria-invalid={invalidTarget}
                aria-describedby={invalidTarget ? 'custom-kb-error' : undefined}
                value={Number.isNaN(targetKb) ? '' : targetKb}
                onChange={(e) => setTargetKb(e.target.valueAsNumber)}
                className="tool-input font-mono"
                data-testid="custom-kb-input"
              />
              {invalidTarget && (
                <p id="custom-kb-error" className="text-xs text-red-700 mt-1 m-0">Enter a target between 1 KB and 10,240 KB.</p>
              )}
            </div>

            <div>
              <label htmlFor="kb-format-select" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                Output format
              </label>
              <Select
                id="kb-format-select"
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value as 'auto' | OutputFormat)}
                data-testid="kb-format-select"
              >
                <option value="auto">Auto (preserve transparency)</option>
                <option value="jpeg">JPG / JPEG</option>
                <option value="webp">WebP</option>
                <option value="png">PNG</option>
              </Select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 tool-panel flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer text-sm">
              <Checkbox
                checked={allowResize}
                onChange={(e) => setAllowResize(e.target.checked)}
                className="mt-1"
                data-testid="allow-resize-toggle"
              />
              <span>
                <strong className="block font-medium" style={{ color: 'var(--ink)' }}>
                  Resize large images when needed
                </strong>
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  Keeps the same proportions when reducing dimensions to meet the size limit.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer text-sm">
              <Checkbox
                checked={allowAggressive}
                onChange={(e) => setAllowAggressive(e.target.checked)}
                aria-label="Allow aggressive compression"
                aria-describedby="aggressive-compression-help"
                className="mt-1"
              />
              <span>
                <strong className="block font-medium">Allow aggressive compression</strong>
                <span id="aggressive-compression-help" className="text-xs" style={{ color: 'var(--muted)' }}>
                  Try harder to meet the size limit, even if some detail is lost.
                </span>
              </span>
            </label>

            {outputFormat === 'jpeg' && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-black/10">
                <label htmlFor="kb-flatten-bg" className="text-xs" style={{ color: 'var(--muted)' }}>
                  Background color for transparent images
                </label>
                <input
                  id="kb-flatten-bg"
                  type="color"
                  value={flattenBg}
                  onChange={(e) => setFlattenBg(e.target.value)}
                  className="w-10 h-8 rounded border border-black/20 bg-white cursor-pointer"
                />
              </div>
            )}
          </div>

          {items.length > 0 && (
            <button
              type="button"
              disabled={isProcessing || invalidTarget}
              onClick={reprocessAll}
              className="tool-btn tool-btn--primary w-full"
              data-testid="recompress-btn"
            >
              {isProcessing ? 'Optimizing...' : `Re-compress all to ${targetKb} KB`}
            </button>
          )}
        </div>
      </div>

      <DropZone
        accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.gif,.bmp"
        multiple
        allowedFormats={INPUT_FORMATS}
        formatHint="JPG, PNG, WebP, AVIF, HEIC, HEIF, GIF, BMP"
        disabled={isProcessing || invalidTarget}
        onFilesAccepted={handleFilesAccepted}
      />

      <BatchQueue
        toolSlug="compress-image-to-kb"
        items={currentItems}
        isProcessing={isProcessing}
        zipFilename={`squeezo-${targetKb}kb-images.zip`}
        selectedCompareId={activeItem?.id}
        onSelectCompare={setSelectedId}
        onCancel={handleCancel}
        onRemoveItem={(id) => setItems((prev) => prev.filter((x) => x.id !== id))}
        onClearAll={() => {
          setItems([]);
          setSelectedId(null);
        }}
      />

      {activeItem && activeItem.status === 'done' && activeItem.outputBlob && (
        <div className="tool-panel space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                Target ceiling
              </span>
              <strong className="font-mono" style={{ color: 'var(--ink)' }}>
                {String(activeItem.meta?.targetKb)} KB
              </strong>
            </div>
            <div>
              <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                Actual output
              </span>
              <strong
                className="font-mono"
                style={{ color: activeItem.meta?.targetReached ? 'var(--accent)' : '#b45309' }}
              >
                {formatBytes(activeItem.outputBytes || 0)}
              </strong>
            </div>
            <div>
              <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                Compression
              </span>
              <strong className="font-mono" style={{ color: 'var(--ink)' }}>
                {activeItem.meta?.compressionKind === 'passthrough' ? 'Original file' :
                  activeItem.meta?.compressionKind === 'lossless' ? 'Lossless' :
                    activeItem.meta?.compressionKind === 'quantized' ? 'PNG palette' : 'Lossy'}
              </strong>
            </div>
            <div>
              <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                Dimensions
              </span>
              <strong className="font-mono" style={{ color: 'var(--ink)' }}>
                {activeItem.outputWidth}×{activeItem.outputHeight}
                {activeItem.meta?.resized ? ' (scaled)' : ''}
              </strong>
            </div>
          </div>

          <CompareSlider
            beforeBlob={activeItem.previewOriginalBlob ?? activeItem.originalFile}
            originalBytes={activeItem.originalBytes}
            afterBlob={activeItem.outputBlob}
            checkerboard={Boolean(activeItem.meta?.preservedAlpha)}
          />
        </div>
      )}
    </div>
  );
}
