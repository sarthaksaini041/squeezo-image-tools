'use client';

import { ResizeFitPlanner } from './ResizeFitPlanner';
import { Select, Checkbox } from '@/components/ui';

import React, { useCallback, useRef, useState } from 'react';
import {
  replaceFileExtension,
  runBatchWithConcurrency,
  runImageTask,
  validateImageFile,
  type BatchItemResult,
  type OutputFormat,
  type ResizeFitMode,
} from '@/lib/image-engine';
import { MAX_DIMENSION, MAX_PIXELS } from '@/lib/image-engine/magic-bytes';
import { cancelPendingBatchItems } from '@/lib/image-engine/batch-state';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';

const DIMENSION_PRESETS = [
  { label: '200×200', width: 200, height: 200 },
  { label: '512×512', width: 512, height: 512 },
  { label: '1080×1080 (IG Square)', width: 1080, height: 1080 },
  { label: '1080×1350 (IG Portrait)', width: 1080, height: 1350 },
  { label: '1200×630 (Open Graph)', width: 1200, height: 630 },
  { label: '1280×720 (720p HD)', width: 1280, height: 720 },
  { label: '1920×1080 (Full HD)', width: 1920, height: 1080 },
];

export function ImageResizer() {
  const [resizeMode, setResizeMode] = useState<'pixels' | 'percent'>('pixels');
  const [fitMode, setFitMode] = useState<ResizeFitMode>('contain');
  const [width, setWidth] = useState<number>(512);
  const [height, setHeight] = useState<number>(512);
  const [percent, setPercent] = useState<number>(50);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [preventUpscale, setPreventUpscale] = useState<boolean>(true);
  const [outputFormat, setOutputFormat] = useState<'original' | OutputFormat>('original');
  const [quality, setQuality] = useState<number>(90);
  const [plannedAspect, setPlannedAspect] = useState<number>();
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // The resize worker has already decoded the source and applied its orientation.
  // Reuse those dimensions, including when the first image in a batch is removed.
  const reference = items.find(item => item.originalWidth && item.originalHeight);
  const baseAspect = plannedAspect ?? (reference?.originalWidth && reference.originalHeight
    ? reference.originalWidth / reference.originalHeight : 1);
  const validEdge = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_DIMENSION;
  const invalidSize = resizeMode === 'pixels' && (!validEdge(width) || !validEdge(height));
  // Contain or preventing enlargement can legitimately produce a much smaller output.
  const overBudget = resizeMode === 'pixels' && !preventUpscale && fitMode !== 'contain' && width * height > MAX_PIXELS;
  const invalidTarget = invalidSize || overBudget;
  const handleWidthChange = (val: number) => {
    setWidth(val);
    if (lockAspect && fitMode === 'contain' && baseAspect > 0 && val > 0) {
      setHeight(Math.max(1, Math.round(val / baseAspect)));
    }
  };

  const handleHeightChange = (val: number) => {
    setHeight(val);
    if (lockAspect && fitMode === 'contain' && baseAspect > 0 && val > 0) {
      setWidth(Math.max(1, Math.round(val * baseAspect)));
    }
  };

  const matchesPreset = (pw: number, ph: number) =>
    resizeMode === 'pixels' && fitMode === 'cover' && width === pw && height === ph;

  const applyPreset = (pw: number, ph: number) => {
    setResizeMode('pixels');
    setFitMode('cover');
    setLockAspect(false);
    setWidth(pw);
    setHeight(ph);
  };

  const handleLockAspectToggle = (checked: boolean) => {
    setLockAspect(checked);
    setFitMode(checked ? 'contain' : 'stretch');
  };

  const processBatch = useCallback(
    async (
      batch: BatchItemResult[],
      cfg: {
        mode: 'pixels' | 'percent';
        fit: ResizeFitMode;
        w: number;
        h: number;
        pct: number;
        noUpscale: boolean;
        fmt: 'original' | OutputFormat;
        q: number;
      }
    ) => {
      if (batch.length === 0) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsProcessing(true);

      await runBatchWithConcurrency(
        batch,
        async (item) => {
          setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
          const val = await validateImageFile(item.originalFile, ['jpeg', 'png', 'webp', 'gif', 'bmp']);
          if (!val.valid) throw new Error(val.error || 'Unsupported file.');

          const outFmt: OutputFormat =
            cfg.fmt === 'original'
              ? val.format === 'png' || val.format === 'gif'
                ? 'png'
                : val.format === 'webp'
                  ? 'webp'
                  : 'jpeg'
              : cfg.fmt;

          const start = performance.now();
          const res = await runImageTask<{
            blob: Blob;
            width: number;
            height: number;
            originalWidth: number;
            originalHeight: number;
            encoder?: string;
          }>(
            {
              type: 'resize',
              blob: item.originalFile,
              targetWidth: cfg.mode === 'pixels' ? cfg.w : undefined,
              targetHeight: cfg.mode === 'pixels' ? cfg.h : undefined,
              scalePercent: cfg.mode === 'percent' ? Math.max(5, Math.min(400, cfg.pct)) : undefined,
              fitMode: cfg.mode === 'percent' ? 'stretch' : cfg.fit,
              preventUpscale: cfg.noUpscale,
              format: outFmt,
              quality: cfg.q / 100,
              backgroundColor: '#ffffff',
            },
            ctrl.signal
          );
          trackEvent({ name: 'process_success', tool: 'image-resizer', format: outFmt, durationMs: Math.round(performance.now() - start) });
          const upscaledBlocked =
            cfg.noUpscale &&
            (cfg.mode === 'percent' ? cfg.pct > 100 :
              (cfg.w > res.originalWidth || cfg.h > res.originalHeight) &&
              (res.width < cfg.w || res.height < cfg.h));
          return { ...res, outFmt, upscaledBlocked };
        },
        {
          signal: ctrl.signal,
          onItemComplete: (idx, res) => {
            const item = batch[idx];
            const ext = res.outFmt === 'jpeg' ? 'jpg' : res.outFmt;
            setItems((prev) =>
              prev.map((x) =>
                x.id === item.id
                  ? {
                      ...x,
                      status: 'done',
                      outputBlob: res.blob,
                      outputFilename: replaceFileExtension(item.originalFile.name, ext, `-${res.width}x${res.height}`),
                      outputBytes: res.blob.size,
                      originalWidth: res.originalWidth,
                      originalHeight: res.originalHeight,
                      outputWidth: res.width,
                      outputHeight: res.height,
                      meta: {
                        encoder: 'Lanczos-3 linear-light',
                        ...(res.upscaledBlocked
                          ? { warning: 'Prevented enlargement above original source dimensions.' }
                          : {}),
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
    },
    []
  );

  const handleFilesAccepted = (files: File[]) => {
    trackEvent({ name: 'files_added', tool: 'image-resizer', count: files.length });
    if (!items.length) setPlannedAspect(undefined);
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    if (!selectedId && created[0]) setSelectedId(created[0].id);
    void processBatch(created, {
      mode: resizeMode,
      fit: fitMode,
      w: width,
      h: height,
      pct: percent,
      noUpscale: preventUpscale,
      fmt: outputFormat,
      q: quality,
    });
  };

  const reprocessAll = () => {
    const reset = items.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void processBatch(reset, {
      mode: resizeMode,
      fit: fitMode,
      w: width,
      h: height,
      pct: percent,
      noUpscale: preventUpscale,
      fmt: outputFormat,
      q: quality,
    });
  };

  const activeItem = items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done');

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp"
        multiple
        allowedFormats={['jpeg', 'png', 'webp', 'gif', 'bmp']}
        formatHint="JPG, PNG, WebP, GIF, BMP"
        disabled={isProcessing || invalidTarget}
        onFilesAccepted={handleFilesAccepted}
      />
      <p className="text-sm">
        {invalidTarget ? 'Check the dimensions below before adding images.' : <>
          Images resize automatically {resizeMode === 'percent' ? `to ${percent}%` : `using ${width} × ${height} px (${fitMode})`}.
          {' '}You can adjust the settings and resize again.
          {resizeMode === 'percent' && percent > 100 && preventUpscale &&
            ' To enlarge images, turn off “Prevent accidental enlargement”.'}
        </>}
      </p>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setResizeMode('pixels')}
              aria-pressed={resizeMode === 'pixels'}
              className={`tool-chip ${resizeMode === 'pixels' ? 'is-active' : ''}`}
            >
              Exact pixels
            </button>
            <button
              type="button"
              onClick={() => setResizeMode('percent')}
              aria-pressed={resizeMode === 'percent'}
              className={`tool-chip ${resizeMode === 'percent' ? 'is-active' : ''}`}
            >
              By percentage
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {DIMENSION_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.width, p.height)}
                aria-pressed={matchesPreset(p.width, p.height)}
                className={`tool-chip text-xs ${matchesPreset(p.width, p.height) ? 'is-active' : ''}`}
                data-testid={`preset-dim-${p.width}x${p.height}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="tool-panel tool-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          {resizeMode === 'pixels' ? (
            <>
              <div>
                <label htmlFor="resize-w" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                  Width (px)
                </label>
                <input
                  id="resize-w"
                  type="number"
                  min={1}
                  max={16384}
                  value={width || ''}
                  aria-invalid={!validEdge(width) || overBudget}
                  aria-describedby={invalidTarget ? 'resize-dimension-error' : undefined}
                  onChange={(e) => handleWidthChange(Number(e.target.value))}
                  className="tool-input font-mono"
                  data-testid="resize-width-input"
                />
              </div>
              <div>
                <label htmlFor="resize-h" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                  Height (px)
                </label>
                <input
                  id="resize-h"
                  type="number"
                  min={1}
                  max={16384}
                  value={height || ''}
                  aria-invalid={!validEdge(height) || overBudget}
                  aria-describedby={invalidTarget ? 'resize-dimension-error' : undefined}
                  onChange={(e) => handleHeightChange(Number(e.target.value))}
                  className="tool-input font-mono"
                  data-testid="resize-height-input"
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <div className="flex justify-between text-sm mb-1.5">
                <label htmlFor="resize-pct" style={{ color: 'var(--ink)' }}>
                  Scale percentage
                </label>
                <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
                  {percent}%
                </span>
              </div>
              <input
                id="resize-pct"
                type="range"
                min={10}
                max={200}
                step={5}
                value={percent}
                onChange={(e) => setPercent(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          <div>
            <label htmlFor="resize-fmt" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
              Format
            </label>
            <Select
              id="resize-fmt"
              aria-describedby={outputFormat === 'original' ? 'resize-format-note' : undefined}
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value as 'original' | OutputFormat)}
            >
              <option value="original">Match input when possible</option>
              <option value="jpeg">JPG</option>
              <option value="png">PNG</option>
              <option value="webp">WebP</option>
            </Select>
            {outputFormat === 'original' && <p id="resize-format-note" className="text-xs">JPG, PNG and WebP keep their format. GIF becomes a still PNG; BMP becomes JPG.</p>}
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1.5">
              <label htmlFor="resize-q" style={{ color: 'var(--ink)' }}>
                Quality
              </label>
              <span className="font-mono">{outputFormat === 'png' ? 'Lossless' : quality + '%'}</span>
            </div>
            <input
              disabled={outputFormat === 'png'}
              aria-describedby="resize-quality-help"
              id="resize-q"
              type="range"
              min={10}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full"
            />
            <p id="resize-quality-help" className="text-xs">{outputFormat === 'png' ? 'PNG uses lossless encoding; the quality slider has no effect.' : 'Encoding quality applies to JPG and WebP output only.'}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-5 text-sm">
            {resizeMode === 'pixels' && (
              <>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Fit mode" aria-describedby="fit-mode-description">
                  <button
                    type="button"
                    onClick={() => {
                      setFitMode('contain');
                      setLockAspect(true);
                    }}
                    className={`tool-chip text-xs ${fitMode === 'contain' ? 'is-active' : ''}`}
                    aria-pressed={fitMode === 'contain'}
                    data-testid="fit-mode-contain"
                  >
                    Contain
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFitMode('cover');
                      setLockAspect(false);
                    }}
                    className={`tool-chip text-xs ${fitMode === 'cover' ? 'is-active' : ''}`}
                    aria-pressed={fitMode === 'cover'}
                    data-testid="fit-mode-cover"
                  >
                    Cover (crop)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFitMode('stretch');
                      setLockAspect(false);
                    }}
                    className={`tool-chip text-xs ${fitMode === 'stretch' ? 'is-active' : ''}`}
                    aria-pressed={fitMode === 'stretch'}
                    data-testid="fit-mode-stretch"
                  >
                    Stretch
                  </button>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={lockAspect}
                    onChange={(e) => handleLockAspectToggle(e.target.checked)}
                    data-testid="lock-aspect-toggle"
                  />
                  <span>Lock aspect</span>
                </label>
              </>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={preventUpscale}
                onChange={(e) => setPreventUpscale(e.target.checked)}
                data-testid="prevent-upscale-toggle"
              />
              <span>Prevent accidental enlargement</span>
            </label>
          </div>

          {items.length > 0 && (
            <button type="button" onClick={reprocessAll} disabled={isProcessing || invalidTarget} className="tool-btn tool-btn--primary">
              {isProcessing ? 'Resizing...' : 'Resize all images'}
            </button>
          )}
        </div>
      </div>

      {resizeMode === 'pixels' && (
        <p id="fit-mode-description" className="text-sm">
          {fitMode === 'contain' ? 'Contain keeps the whole image inside the selected dimensions. One side may be shorter.'
            : fitMode === 'cover' ? 'Cover fills the frame and crops the edges when the proportions differ.'
              : 'Stretch fills the frame without cropping. Objects may look wider or taller.'}
        </p>
      )}

      <ResizeFitPlanner hidden={resizeMode !== 'pixels'} width={width} height={height} preventUpscale={preventUpscale} applyPrint={applyPreset} applyBudget={(w, h) => { setWidth(w); setHeight(h); setFitMode('contain'); setLockAspect(true); setPlannedAspect(w / h); }} />

      {invalidTarget && <p role="status" id="resize-dimension-error" className="text-sm">{invalidSize ? 'Enter whole pixel dimensions from 1 to 16,384 before adding or resizing images.' : 'The output would exceed 50 megapixels. Choose a smaller target before adding or resizing images.'}</p>}
      <BatchQueue
        toolSlug="image-resizer"
        items={items}
        isProcessing={isProcessing}
        zipFilename="squeezo-resized-images.zip"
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
          <CompareSlider
            beforeBlob={activeItem.originalFile}
            afterBlob={activeItem.outputBlob}
            beforeLabel="Original"
            afterLabel={`Resized (${activeItem.outputWidth}×${activeItem.outputHeight})`}
          />
        </div>
      )}
    </div>
  );
}
