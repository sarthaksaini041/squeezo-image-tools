'use client';

import { Select, Checkbox } from '@/components/ui';

import { ChevronDown, ChevronUp, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  type BatchItemResult,
  type CompressKbResult,
  type DetectedFormat,
  type OutputFormat,
} from '@/lib/image-engine/types';
import { cancelPendingBatchItems } from '@/lib/image-engine/batch-state';
import { replaceFileExtension } from '@/lib/image-engine/download';
import { likelyNeedsAggressiveCompression } from '@/lib/image-engine/compression-estimate';
import { trackEvent } from '@/lib/analytics';
import { kbTargetBytes } from '@/lib/image-engine/kb-target';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
const PhotoPreflight = dynamic(() => import('./shared/PhotoPreflight').then((mod) => mod.PhotoPreflight));
const CompareSlider = dynamic(() => import('./shared/CompareSlider').then((mod) => mod.CompareSlider), { ssr: false });

// Match the exact-KB worker’s minimum without importing its codec bundle.
const MIN_TARGET_BYTES = 1024;
const MAX_TARGET_KB = 10240;
const KB_PRESETS = [20, 30, 50, 100, 200, 500];

const INPUT_FORMATS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'gif', 'bmp'];

function compressionSettingsKey(targetBytes: number, format: 'auto' | OutputFormat, resize: boolean, aggressive: boolean, background: string) {
  return JSON.stringify([targetBytes, format, resize, aggressive, format === 'jpeg' ? background : null]);
}

export function ExactKbCompressor({ initialSettings, showFormFormatHint }: {
  showFormFormatHint?: boolean;
  initialSettings?: { targetKb: number; outputFormat: 'auto' | OutputFormat; strictFormLimit?: boolean };
}) {
  const [targetKb, setTargetKb] = useState(initialSettings?.targetKb ?? 50);
  const [outputFormat, setOutputFormat] = useState<'auto' | OutputFormat>(initialSettings?.outputFormat ?? 'auto');
  const [strictFormLimit, setStrictFormLimit] = useState(initialSettings?.strictFormLimit ?? false);
  const [allowResize, setAllowResize] = useState<boolean>(true);
  const [allowAggressive, setAllowAggressive] = useState(false);
  const [flattenBg, setFlattenBg] = useState<string>('#ffffff');
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    multiple: boolean;
    kb: number;
    proceed: (aggressive: boolean) => void;
  } | null>(null);
  const checkingRef = useRef(false);
  const previewRef = useRef<HTMLDialogElement>(null);
  const photoCheckRef = useRef<HTMLDetailsElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formatsRef = useRef(new WeakMap<File, DetectedFormat>());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialSettings) return;
    const requestedSize = Number(new URLSearchParams(window.location.search).get('kb'));
    if (KB_PRESETS.includes(requestedSize)) setTargetKb(requestedSize);
  }, [initialSettings]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    const reveal = () => {
      if (window.location.hash === '#form-photo-check' && photoCheckRef.current) photoCheckRef.current.open = true;
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);

  useEffect(() => {
    if (confirmation && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [confirmation]);

  const processBatch = useCallback(
    async (newItems: BatchItemResult[], kb: number, targetMaxBytes: number, fmt: 'auto' | OutputFormat, resize: boolean, aggressive: boolean, bg: string, useAggressive: boolean) => {
      if (newItems.length === 0) return;
      if (!Number.isFinite(kb) || kb > MAX_TARGET_KB || targetMaxBytes < MIN_TARGET_BYTES) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsProcessing(true);

      // Per-batch consent does not change the saved form settings or invalidate earlier results.
      const settingsKey = compressionSettingsKey(targetMaxBytes, fmt, resize, aggressive, bg);

      const engine = await import('@/lib/image-engine/worker-pool').catch(() => null);
      if (ctrl.signal.aborted) return;
      if (!engine) {
        const batchIds = new Set(newItems.map(({ id }) => id));
        setItems((previous) => previous.map((item) => batchIds.has(item.id)
          ? { ...item, status: 'error', error: 'The compressor could not load. Please try again.' }
          : item));
        setIsProcessing(false);
        return;
      }

      const { getSafeConcurrency, runBatchWithConcurrency, runImageTask } = engine;
      await runBatchWithConcurrency(
        newItems,
        async (item) => {
          setItems((prev) =>
            prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x))
          );

          const format = formatsRef.current.get(item.originalFile);
          if (!format) throw new Error('The image format could not be identified.');

          const start = performance.now();
          const result = await runImageTask<CompressKbResult>(
            {
              type: 'compress-kb',
              blob: item.originalFile,
              format,
              options: {
                targetMaxBytes,
                outputFormat: fmt,
                allowResize: resize,
                allowAggressiveCompression: useAggressive,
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
                        targetMaxBytes,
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

  const checkAndProcess = async (batch: BatchItemResult[], commit?: () => void) => {
    if (checkingRef.current || isProcessing || invalidTarget || !batch.length) return;

    const targetBytes = kbTargetBytes(targetKb, strictFormLimit);
    const proceed = (useAggressive: boolean) => {
      commit?.();
      void processBatch(batch, targetKb, targetBytes, outputFormat, allowResize, allowAggressive, flattenBg, useAggressive);
    };

    if (allowAggressive) {
      proceed(true);
      return;
    }

    checkingRef.current = true;
    setIsChecking(true);
    const estimates = await Promise.all(batch.map(({ originalFile }) => {
      const format = formatsRef.current.get(originalFile);
      return format && likelyNeedsAggressiveCompression(originalFile, format, outputFormat, targetBytes, allowResize);
    }));
    if (estimates.some(Boolean)) {
      setConfirmation({ multiple: batch.length > 1, kb: targetKb, proceed });
      return;
    }

    proceed(false);
    checkingRef.current = false;
    setIsChecking(false);
  };

  const handleConfirmationClose = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    const dialog = event.currentTarget;
    const useAggressive = dialog.returnValue === 'yes';
    dialog.returnValue = '';
    confirmation?.proceed(useAggressive);
    setConfirmation(null);
    checkingRef.current = false;
    setIsChecking(false);
  };

  const handleFilesAccepted = (files: File[], formats: DetectedFormat[]) => {
    if (checkingRef.current || isProcessing || invalidTarget) return;
    trackEvent({ name: 'files_added', tool: 'compress-image-to-kb', count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => {
      formatsRef.current.set(file, formats[i]);
      return {
        id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        originalFile: file,
        originalBytes: file.size,
        status: 'queued',
      };
    });
    setItems((previous) => [...previous, ...created]);
    void checkAndProcess(created);
  };

  const reprocessAll = () => {
    const reset = items.map(({ id, originalFile, originalBytes }) => ({
      id,
      originalFile,
      originalBytes,
      status: 'queued' as const,
    }));
    void checkAndProcess(reset, () => setItems(reset));
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setIsProcessing(false);
    setItems(cancelPendingBatchItems);
  };

  const minimumTargetKb = MIN_TARGET_BYTES / (strictFormLimit ? 1000 : 1024);
  const adjustTarget = (delta: number) => {
    setTargetKb((value) => {
      if (!Number.isFinite(value)) return minimumTargetKb;
      const nextValue = Number((value + delta).toPrecision(15));
      return Math.min(MAX_TARGET_KB, Math.max(minimumTargetKb, nextValue));
    });
  };

  const byteLimit = kbTargetBytes(targetKb, strictFormLimit);
  const invalidTarget = !Number.isFinite(targetKb) || targetKb < minimumTargetKb || targetKb > MAX_TARGET_KB || byteLimit < MIN_TARGET_BYTES;
  const settingsKey = compressionSettingsKey(byteLimit, outputFormat, allowResize, allowAggressive, flattenBg);
  const currentItems: BatchItemResult[] = items.map((item) => {
    if (item.status === 'done' && (invalidTarget || item.meta?.settingsKey !== settingsKey)) {
      const { id, originalFile, originalBytes } = item;
      return { id, originalFile, originalBytes, status: 'stale' };
    }
    return item;
  });
  const activeItem = currentItems.find((item) => item.status === 'done' && item.id === selectedId);
  const needsRetry = currentItems.some((item) =>
    item.status === 'stale' || item.status === 'cancelled' || item.status === 'error' || item.meta?.targetReached === false
  );

  useEffect(() => {
    if (activeItem && !previewRef.current?.open) previewRef.current?.showModal();
    if (!activeItem && previewRef.current?.open) previewRef.current.close();
  }, [activeItem]);

  return (
    <div className="space-y-6">
      <fieldset disabled={isChecking} className="kb-compression-settings space-y-4">
        <div className="kb-settings-grid tool-grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
          <div>
            <label htmlFor="custom-kb-input" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
              Maximum file size (KB)
            </label>
            <div className="kb-size-field">
              <input
                id="custom-kb-input"
                type="number"
                min={minimumTargetKb}
                max={MAX_TARGET_KB}
                step="any"
                aria-invalid={invalidTarget}
                aria-describedby={invalidTarget ? 'custom-kb-error' : 'custom-kb-byte-limit'}
                value={Number.isNaN(targetKb) ? '' : targetKb}
                onChange={(e) => setTargetKb(e.target.valueAsNumber)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    adjustTarget(event.key === 'ArrowUp' ? 1 : -1);
                  }
                }}
                className="tool-input kb-size-input"
                data-testid="custom-kb-input"
              />
              <div className="kb-size-stepper">
                <button
                  type="button"
                  aria-label="Increase file size limit by 1 KB"
                  disabled={targetKb === MAX_TARGET_KB}
                  onClick={() => adjustTarget(1)}
                >
                  <ChevronUp size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Decrease file size limit by 1 KB"
                  disabled={targetKb <= minimumTargetKb}
                  onClick={() => adjustTarget(-1)}
                >
                  <ChevronDown size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            {invalidTarget && (
              <p id="custom-kb-error" className="text-xs text-red-700 mt-1 m-0">Enter a target from {minimumTargetKb} KB (1,024 bytes) to 10,240 KB.</p>
            )}
            {!invalidTarget && (
              <p id="custom-kb-byte-limit" className="text-xs mt-1 m-0" style={{ color: 'var(--muted)' }}>
                {strictFormLimit ? 'Form limit' : 'File limit'}: {byteLimit.toLocaleString('en-US')} bytes
              </p>
            )}
            <div className="kb-size-presets mt-2 flex flex-wrap gap-2" role="group" aria-label="Preset size limits">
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

          <div>
            <label htmlFor="kb-format-select" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
              Output format
            </label>
            <Select
              id="kb-format-select"
              name="outputFormat"
              aria-describedby={showFormFormatHint ? 'kb-form-format-hint' : undefined}
              className="kb-format-select"
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value as 'auto' | OutputFormat)}
              data-testid="kb-format-select"
            >
              <option value="auto">Auto (preserve transparency)</option>
              <option value="jpeg">JPG / JPEG</option>
              <option value="webp">WebP</option>
              <option value="png">PNG</option>
            </Select>
            {showFormFormatHint && <p id="kb-form-format-hint" className="m-0 mt-1 text-xs">If your form asks for .jpg or .jpeg, choose JPG / JPEG. Auto may keep another format.</p>}
            {outputFormat === 'jpeg' && (
              <div className="flex items-center gap-3 mt-3">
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
        </div>

        <details className="kb-compression-options border-t border-black/10 pt-3">
          <summary className="w-fit cursor-pointer rounded text-sm font-medium">
            Compression options
          </summary>
          <div className="tool-panel mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 cursor-pointer text-sm">
              <Checkbox
                checked={strictFormLimit}
                onChange={(e) => setStrictFormLimit(e.target.checked)}
                aria-label="Use strict form limit"
                aria-describedby="strict-form-limit-help"
                className="mt-1"
              />
              <span>
                <strong className="block font-medium">Use strict form limit</strong>
                <span id="strict-form-limit-help" className="text-xs" style={{ color: 'var(--muted)' }}>
                  Counts 1 KB as 1,000 bytes rather than 1,024 bytes.
                </span>
              </span>
            </label>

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
                  Keeps the original proportions.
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
                  May reduce detail to meet the limit.
                </span>
              </span>
            </label>
          </div>
        </details>
      </fieldset>

      <dialog
        ref={dialogRef}
        className="kb-compression-dialog"
        aria-labelledby="kb-confirmation-title"
        aria-describedby="kb-confirmation-description"
        onClose={handleConfirmationClose}
      >
        <h2 id="kb-confirmation-title" className="text-xl font-semibold">
          {confirmation?.multiple ? 'Make these images smaller?' : 'Make this image smaller?'}
        </h2>
        <p id="kb-confirmation-description" className="mt-2 text-sm">
          {confirmation?.multiple ? (
            <>Some images may be larger than {confirmation.kb} KB. To get them smaller, they may look a little less sharp.</>
          ) : (
            <>This image may be larger than {confirmation?.kb} KB. To get it smaller, it may look a little less sharp.</>
          )}
        </p>
        <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="submit" value="no" className="tool-btn tool-btn--secondary" autoFocus>No</button>
          <button type="submit" value="yes" className="tool-btn tool-btn--primary">Yes</button>
        </form>
      </dialog>

      <BatchQueue
        toolSlug="compress-image-to-kb"
        items={currentItems}
        isProcessing={isProcessing}
        zipFilename={`squeezo-${targetKb}kb-images.zip`}
        isChecking={isChecking}
        omitOverLimitFromZip={strictFormLimit}
        uploadAction={
          <DropZone
            accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif,.gif,.bmp"
            multiple
            compact={items.length > 0}
            allowedFormats={INPUT_FORMATS}
            formatHint="JPG, PNG, WebP, AVIF, HEIC, HEIF, GIF, BMP"
            disabled={isProcessing || invalidTarget || isChecking}
            onFilesAccepted={handleFilesAccepted}
          />
        }
        retryAction={needsRetry && (
          <button
            type="button"
            disabled={invalidTarget}
            onClick={reprocessAll}
            className="tool-btn tool-btn--secondary tool-btn--sm"
            data-testid="recompress-btn"
          >
            {items.length === 1 ? 'Re-compress' : 'Re-compress all'}
          </button>
        )}
        selectedCompareId={activeItem?.id}
        onSelectCompare={setSelectedId}
        onCancel={handleCancel}
        onRemoveItem={(id) => setItems((prev) => prev.filter((x) => x.id !== id))}
        onClearAll={() => {
          setItems([]);
          setSelectedId(null);
        }}
      />

      <details id="form-photo-check" ref={photoCheckRef} className="site-disclosure">
        <summary>Check a photo for your form</summary>
        <PhotoPreflight maxBytes={invalidTarget ? undefined : byteLimit} strict={strictFormLimit} format={outputFormat} />
      </details>

      <dialog
        ref={previewRef}
        className="kb-compression-dialog kb-image-preview"
        aria-labelledby="kb-image-preview-title"
        style={activeItem?.outputWidth && activeItem.outputHeight
          ? { '--comparison-ratio': activeItem.outputWidth / activeItem.outputHeight } as React.CSSProperties
          : undefined}
        onClose={() => setSelectedId(null)}
      >
        {activeItem?.outputBlob && (
          <>
            <div className="kb-image-preview-header">
              <h2 id="kb-image-preview-title" className="text-xl font-semibold">Compare images</h2>
              <form method="dialog">
                <button type="submit" className="kb-preview-close" aria-label="Close" autoFocus>
                  <X size={20} aria-hidden="true" />
                </button>
              </form>
            </div>
            <CompareSlider
              beforeBlob={activeItem.previewOriginalBlob ?? activeItem.originalFile}
              originalBytes={activeItem.originalBytes}
              afterBlob={activeItem.outputBlob}
              afterLabel="Compressed"
              zoomBelow
              checkerboard={Boolean(activeItem.meta?.preservedAlpha)}
            />
          </>
        )}
      </dialog>
    </div>
  );
}
