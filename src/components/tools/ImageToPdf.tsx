'use client';

import { Select } from '@/components/ui';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowDown, Trash2, FileText, Download, RotateCw } from 'lucide-react';
import {
  bitmapToImageData,
  decodeImageBlob,
  detectExifOrientationFromBlob,
  encodeJpegRgba,
  formatBytes,
  optimizePngRgba,
  runImageTask,
  triggerBlobDownload,
  type DetectedFormat,
} from '@/lib/image-engine';
import { readHeifSpatialExtents } from '@/lib/image-engine/heif-pdf-limits';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

type PagePreset = 'a4' | 'a3' | 'letter' | 'fit' | 'custom';
type OrientationMode = 'auto' | 'portrait' | 'landscape';
type EmbedMode = 'original' | 'recompress';

interface PdfPageItem {
  id: string;
  file: File;
  embedBlob: Blob;
  format: DetectedFormat;
  previewUrl: string;
  width: number;
  height: number;
  quarterTurns: number;
}

const PAGE_SIZES_PT: Record<'a4' | 'a3' | 'letter', { width: number; height: number; label: string }> = {
  a4: { width: 595.28, height: 841.89, label: 'A4 (210 × 297 mm)' },
  a3: { width: 841.89, height: 1190.55, label: 'A3 (297 × 420 mm)' },
  letter: { width: 612, height: 792, label: 'Letter (8.5 × 11 in)' },
};

const MM_TO_PT = 72 / 25.4;
const MAX_PAGE_PT = 14_000;
const HEIC_MAX_BYTES = 25 * 1024 * 1024;
const HEIC_MAX_PIXELS = 24_000_000;
const formatMm = (points: number) => (points / MM_TO_PT).toLocaleString('en-US', { maximumFractionDigits: 2 });

interface PdfLayout {
  preset: PagePreset;
  customWidthMm: number;
  customHeightMm: number;
  orientation: OrientationMode;
  marginMm: number;
  fitDpi: number;
}

function rotatedSize(width: number, height: number, quarterTurns: number) {
  return quarterTurns % 2 ? { width: height, height: width } : { width, height };
}

function pageGeometry(imageWidth: number, imageHeight: number, layout: PdfLayout) {
  const { preset, customWidthMm, customHeightMm, orientation, marginMm, fitDpi } = layout;
  const margin = marginMm * MM_TO_PT;
  let width: number;
  let height: number;
  if (preset === 'fit') {
    width = imageWidth * 72 / fitDpi + 2 * margin;
    height = imageHeight * 72 / fitDpi + 2 * margin;
  } else {
    const base = preset === 'custom'
      ? { width: customWidthMm * MM_TO_PT, height: customHeightMm * MM_TO_PT }
      : PAGE_SIZES_PT[preset];
    const landscape = orientation === 'landscape' || (orientation === 'auto' && imageWidth > imageHeight);
    width = landscape ? Math.max(base.width, base.height) : Math.min(base.width, base.height);
    height = landscape ? Math.min(base.width, base.height) : Math.max(base.width, base.height);
  }
  if (Math.max(width, height) > MAX_PAGE_PT) throw new Error('A page is too large for the PDF. Increase Fit resolution or reduce the page size.');
  // Acrobat's documented default-user-space minimum is 3 pt on both axes.
  if (Math.min(width, height) < 3) throw new Error('A PDF page would be shorter than 3 points on one side. Add a margin, lower Fit resolution or choose a standard page size.');
  const innerWidth = width - 2 * margin;
  const innerHeight = height - 2 * margin;
  if (innerWidth <= 0 || innerHeight <= 0) throw new Error('Margins leave no room for the image. Choose a smaller margin or a larger page.');
  const scale = preset === 'fit' ? 72 / fitDpi : Math.min(innerWidth / imageWidth, innerHeight / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  return { width, height, drawWidth, drawHeight, x: (width - drawWidth) / 2, y: (height - drawHeight) / 2 };
}

export function ImageToPdf() {
  const [pages, setPages] = useState<PdfPageItem[]>([]);
  const [pagePreset, setPagePreset] = useState<PagePreset>('a4');
  const [customWidthMm, setCustomWidthMm] = useState(210);
  const [customHeightMm, setCustomHeightMm] = useState(297);
  const [fitDpi, setFitDpi] = useState(150);
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [marginMm, setMarginMm] = useState<number>(10);
  const [embedMode, setEmbedMode] = useState<EmbedMode>('original');
  const [quality, setQuality] = useState<number>(88);
  const [building, setBuilding] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const busy = building || preparing;
  const previewUrls = useRef(new Set<string>());
  const mounted = useRef(false);
  const preparation = useRef<AbortController | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPdfInfo, setLastPdfInfo] = useState<{ blob: Blob; pages: number; key: string } | null>(null);
  const buildBusy = useRef(false);
  const layout: PdfLayout = { preset: pagePreset, customWidthMm, customHeightMm, orientation, marginMm, fitDpi };
  let layoutError = pagePreset === 'custom'
    && (![customWidthMm, customHeightMm].every((mm) => Number.isFinite(mm) && mm >= 30 && mm <= 2000))
    ? 'Enter a width and height between 30 and 2,000 mm.'
    : pagePreset === 'fit' && (!Number.isInteger(fitDpi) || fitDpi < 72 || fitDpi > 600)
      ? 'Enter a whole Fit resolution between 72 and 600 pixels per inch.'
      : '';
  const geometries = layoutError ? [] : pages.map((p) => {
    try {
      const { width, height } = rotatedSize(p.width, p.height, p.quarterTurns);
      return pageGeometry(width, height, layout);
    } catch (error) {
      layoutError ||= error instanceof Error ? error.message : 'Invalid page size.';
      return null;
    }
  });
  const settingsKey = JSON.stringify([pages.map((p) => [p.id, p.quarterTurns]), layout, embedMode, quality]);
  const currentSettings = useRef(settingsKey);
  const currentPdf = lastPdfInfo?.key === settingsKey && !layoutError ? lastPdfInfo : null;
  useLayoutEffect(() => { currentSettings.current = settingsKey; }, [settingsKey]);
  useEffect(() => setLastPdfInfo((info) => info?.key === settingsKey ? info : null), [settingsKey]);

  useEffect(() => {
    mounted.current = true;
    const urls = previewUrls.current;
    return () => {
      mounted.current = false;
      preparation.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const handleFilesAccepted = async (files: File[], formats: DetectedFormat[]) => {
    if (preparation.current) return;
    const request = new AbortController();
    preparation.current = request;
    setErrorMsg(null);
    setPreparing(true);
    trackEvent({ name: 'files_added', tool: 'image-to-pdf', count: files.length });
    const nextPages: PdfPageItem[] = [];
    const failures: string[] = [];
    const oversized: string[] = [];

    for (const [index, file] of files.entries()) {
      try {
        const format = formats[index];
        const isHeic = format === 'heic' || format === 'heif';
        let embedBlob: Blob = file;
        let width: number;
        let height: number;
        if (isHeic) {
          if (file.size > HEIC_MAX_BYTES) {
            oversized.push(file.name);
            continue;
          }
          const declared = await readHeifSpatialExtents(file);
          if (!declared.length) throw new Error('HEIC/HEIF dimensions could not be verified before decoding.');
          if (declared.some(({ width, height }) => !width || !height || width > 16_384 || height > 16_384 || width * height > HEIC_MAX_PIXELS)) {
            oversized.push(file.name);
            continue;
          }
          const result = await runImageTask<{ blob: Blob; width: number; height: number }>({
            type: 'heic-to-jpg', blob: file, quality: 0.95, generatePreviewPng: false, maxDecodedPixels: HEIC_MAX_PIXELS,
          }, request.signal);
          ({ blob: embedBlob, width, height } = result);
        } else {
          const decoded = await decodeImageBlob(file);
          ({ width, height } = decoded);
          decoded.bitmap.close();
        }
        if (!mounted.current || request.signal.aborted) return;
        const previewUrl = URL.createObjectURL(embedBlob);
        previewUrls.current.add(previewUrl);
        nextPages.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          format: isHeic ? 'jpeg' : format,
          embedBlob,
          previewUrl,
          width,
          height,
          quarterTurns: 0,
        });
      } catch (error) {
        if (!mounted.current || request.signal.aborted) return;
        if (error instanceof Error && error.message === 'HEIC decoded dimensions exceed this tool’s limit.') oversized.push(file.name);
        else failures.push(file.name);
      }
    }

    if (!mounted.current || request.signal.aborted) return;
    preparation.current = null;
    setPages((previous) => [...previous, ...nextPages]);
    if (nextPages.length) setLastPdfInfo(null);
    const notices = [
      failures.length ? `Could not open ${failures.join(', ')}. Choose a readable JPG, PNG, WebP, or HEIC/HEIF still.` : '',
      oversized.length ? `HEIC/HEIF pixels or file size exceed the limit for ${oversized.join(', ')}. Use a still up to 25 MB and 24 megapixels (maximum 16,384 pixels per side).` : '',
      (failures.length || oversized.length) && nextPages.length ? 'The other images were added.' : '',
    ].filter(Boolean);
    if (notices.length) setErrorMsg(notices.join(' '));
    setPreparing(false);
  };

  const movePage = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (busy || target < 0 || target >= pages.length) return;
    setLastPdfInfo(null);
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const rotatePage = (id: string) => {
    if (busy || buildBusy.current) return;
    setLastPdfInfo(null);
    setPages((previous) => previous.map((page) => page.id === id
      ? { ...page, quarterTurns: (page.quarterTurns + 1) % 4 }
      : page));
  };

  const removePage = (id: string) => {
    const removed = pages.find((page) => page.id === id);
    if (!removed || busy) return;
    URL.revokeObjectURL(removed.previewUrl);
    previewUrls.current.delete(removed.previewUrl);
    setPages((previous) => previous.filter((page) => page.id !== id));
    setLastPdfInfo(null);
  };

  const clearAll = () => {
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
    setPages([]);
    setLastPdfInfo(null);
    setErrorMsg(null);
  };

  const generatePdf = async () => {
    if (pages.length === 0 || busy || layoutError || buildBusy.current) return;
    buildBusy.current = true;
    setBuilding(true);
    setErrorMsg(null);

    try {
      const start = performance.now();
      const { PDFDocument, degrees } = await import('pdf-lib');
      const pdfDoc = await PDFDocument.create();

      for (const pageItem of pages) {
        let embeddedImg;

        if (embedMode === 'original' && pageItem.format === 'jpeg') {
          const exifOrient = await detectExifOrientationFromBlob(pageItem.embedBlob);
          if (exifOrient === 1) {
            embeddedImg = await pdfDoc.embedJpg(await pageItem.embedBlob.arrayBuffer());
          }
        } else if (embedMode === 'original' && pageItem.format === 'png') {
          embeddedImg = await pdfDoc.embedPng(await pageItem.embedBlob.arrayBuffer());
        }

        if (!embeddedImg) {
          const decoded = await decodeImageBlob(pageItem.embedBlob);
          try {
            const imgData = bitmapToImageData(
              decoded.bitmap,
              decoded.hasAlpha ? undefined : '#ffffff'
            );
            if (decoded.hasAlpha) {
              const res = await optimizePngRgba(imgData.data, decoded.width, decoded.height, {
                mode: 'lossless',
              });
              embeddedImg = await pdfDoc.embedPng(await res.blob.arrayBuffer());
            } else {
              const res = await encodeJpegRgba(imgData.data, decoded.width, decoded.height, {
                quality,
                progressive: false,
                trellisMultipass: true,
              });
              embeddedImg = await pdfDoc.embedJpg(await res.blob.arrayBuffer());
            }
          } finally {
            decoded.bitmap.close();
          }
        }

        const turns = pageItem.quarterTurns;
        const oriented = rotatedSize(embeddedImg.width, embeddedImg.height, turns);
        const geometry = pageGeometry(oriented.width, oriented.height, layout);
        const page = pdfDoc.addPage([geometry.width, geometry.height]);
        // PDF coordinates start at bottom left. Move the origin so clockwise turns
        // keep the bounding box centred without changing the embedded image bytes.
        page.drawImage(embeddedImg, {
          x: geometry.x + (turns >= 2 ? geometry.drawWidth : 0),
          y: geometry.y + (turns === 1 || turns === 2 ? geometry.drawHeight : 0),
          width: turns % 2 ? geometry.drawHeight : geometry.drawWidth,
          height: turns % 2 ? geometry.drawWidth : geometry.drawHeight,
          rotate: degrees(-90 * turns),
        });
      }

      const pdfBytes = await pdfDoc.save();
      if (!mounted.current || currentSettings.current !== settingsKey) return;
      const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      triggerBlobDownload(pdfBlob, 'squeezo-images.pdf');
      setLastPdfInfo({ blob: pdfBlob, pages: pages.length, key: settingsKey });
      trackEvent({
        name: 'process_success',
        tool: 'image-to-pdf',
        format: 'pdf',
        count: pages.length,
        durationMs: Math.round(performance.now() - start),
      });
      trackEvent({ name: 'file_download', tool: 'image-to-pdf', format: 'pdf' });
    } catch (err) {
      if (mounted.current && currentSettings.current === settingsKey) setErrorMsg(err instanceof Error ? err.message : 'PDF generation failed.');
      trackEvent({ name: 'process_error', tool: 'image-to-pdf' });
    } finally {
      buildBusy.current = false;
      if (mounted.current) setBuilding(false);
    }
  };

  return (
    <div className="space-y-6">
      <fieldset disabled={building} className="tool-panel tool-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end min-w-0">
        <legend className="sr-only">PDF page settings</legend>
        <div>
          <label htmlFor="pdf-page-size" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
            Page size
          </label>
          <Select
            id="pdf-page-size"
            value={pagePreset}
            onChange={(e) => setPagePreset(e.target.value as PagePreset)}
            data-testid="pdf-page-size"
          >
            <option value="a4">A4 (210 × 297 mm)</option>
            <option value="a3">A3 (297 × 420 mm)</option>
            <option value="letter">Letter (8.5 × 11 in)</option>
            <option value="fit">Fit to each image</option>
            <option value="custom">Custom (mm)</option>
          </Select>
        </div>

        <div>
          <label htmlFor="pdf-orientation" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
            Orientation
          </label>
          <Select
            id="pdf-orientation"
            value={orientation}
            disabled={pagePreset === 'fit'}
            onChange={(e) => setOrientation(e.target.value as OrientationMode)}
          >
            <option value="auto">Auto (match each photo)</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </Select>
        </div>

        <div>
          <label htmlFor="pdf-margins" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
            Margins
          </label>
          <Select
            id="pdf-margins"
            value={marginMm}
            onChange={(e) => setMarginMm(Number(e.target.value))}
          >
            <option value={0}>No margin (0 mm)</option>
            <option value={10}>Narrow (10 mm)</option>
            <option value={20}>Standard (20 mm)</option>
            <option value={30}>Wide (30 mm)</option>
          </Select>
        </div>

        <div>
          <label htmlFor="pdf-embed-mode" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
            Image embedding
          </label>
          <Select
            id="pdf-embed-mode"
            value={embedMode}
            onChange={(e) => setEmbedMode(e.target.value as EmbedMode)}
          >
            <option value="original">Keep originals when possible</option>
            <option value="recompress">Optimize size (MozJPEG)</option>
          </Select>
        </div>

        <div>
          <div className="flex justify-between text-sm mb-1.5">
            <label htmlFor="pdf-quality" style={{ color: 'var(--ink)' }}>
              {embedMode === 'original' ? 'Quality when re-encoding' : 'Export quality'}
            </label>
            <span className="font-mono" style={{ color: 'var(--accent-text)' }}>
              {quality}%
            </span>
          </div>
          <input
            id="pdf-quality"
            type="range"
            min={40}
            max={98}
            value={quality}
            onChange={(e) => setQuality(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {pagePreset === 'fit' && (
          <div>
            <label htmlFor="pdf-fit-dpi" className="text-sm font-medium block mb-1.5">Fit resolution (pixels per inch)</label>
            <input
              id="pdf-fit-dpi"
              type="number"
              inputMode="numeric"
              min={72}
              max={600}
              step={1}
              value={Number.isFinite(fitDpi) ? fitDpi : ''}
              onChange={(e) => setFitDpi(e.target.valueAsNumber)}
              aria-describedby="pdf-fit-hint"
              className="tool-input font-mono"
            />
            <p id="pdf-fit-hint" className="m-0 mt-1 text-xs">Sets print dimensions without resizing pixels. To keep that size on paper, print at Actual size (100%), not Fit to page.</p>
          </div>
        )}

        {pagePreset === 'custom' && (
          <>
            <div>
              <label htmlFor="pdf-custom-w" className="text-sm font-medium block mb-1.5">
                Custom width (mm)
              </label>
              <input
                id="pdf-custom-w"
                type="number"
                inputMode="decimal"
                min={30}
                max={2000}
                step="any"
                value={Number.isFinite(customWidthMm) ? customWidthMm : ''}
                onChange={(e) => setCustomWidthMm(e.target.valueAsNumber)}
                className="tool-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="pdf-custom-h" className="text-sm font-medium block mb-1.5">
                Custom height (mm)
              </label>
              <input
                id="pdf-custom-h"
                type="number"
                inputMode="decimal"
                min={30}
                max={2000}
                step="any"
                value={Number.isFinite(customHeightMm) ? customHeightMm : ''}
                onChange={(e) => setCustomHeightMm(e.target.valueAsNumber)}
                className="tool-input font-mono"
              />
            </div>
          </>
        )}
      </fieldset>

      {layoutError && <p role="alert" className="tool-alert-error p-3.5 rounded-lg text-sm">{layoutError}</p>}

      <DropZone
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
        multiple
        allowedFormats={['jpeg', 'png', 'webp', 'heic', 'heif']}
        formatHint="JPG, PNG, WebP, HEIC/HEIF stills"
        sizeHint="JPG, PNG, WebP: up to 100 MB each. HEIC/HEIF: up to 25 MB and 24 MP each."
        compact={pages.length > 0}
        disabled={busy}
        onFilesAccepted={handleFilesAccepted}
      />

      <p className="m-0 text-xs" style={{ color: 'var(--muted)' }}>One page per file. Rotate pages independently before exporting. HEIC/HEIF stills are converted to JPG on this device in either mode.</p>

      {preparing && <p role="status" className="text-sm">Opening images…</p>}

      {errorMsg && (
        <div role="alert" className="tool-alert-error p-3.5 rounded-lg text-sm break-words">
          {errorMsg}
        </div>
      )}

      {pages.length > 0 && (
        <div className="space-y-4">
          <div className="pdf-page-toolbar flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm" style={{ color: 'var(--muted)' }}>
              {pages.length} {pages.length === 1 ? 'page' : 'pages'} ready
              <span className="pdf-page-order-hint"> · Drag cards or use arrows to reorder</span>
            </span>
            <div className="pdf-export-actions flex flex-wrap gap-2">
              <button type="button" onClick={clearAll} disabled={busy} className="tool-btn tool-btn--secondary tool-btn--sm">
                Clear pages
              </button>
              <button
                type="button"
                onClick={() => void generatePdf()}
                disabled={busy || Boolean(layoutError)}
                className="tool-btn tool-btn--primary"
                data-testid="generate-pdf-btn"
              >
                <FileText size={16} aria-hidden="true" />
                {building ? 'Building PDF...' : `Create & Download PDF (${pages.length}p)`}
              </button>
            </div>
          </div>

          {currentPdf && (
            <div
              className="tool-alert-success p-3.5 rounded-lg flex flex-wrap gap-2 items-center justify-between text-sm"
              data-testid="pdf-result-banner"
            >
              <span>
                PDF generated: <strong>{currentPdf.pages} {currentPdf.pages === 1 ? 'page' : 'pages'}</strong> ({formatBytes(currentPdf.blob.size)})
              </span>
              <button type="button" onClick={() => {
                triggerBlobDownload(currentPdf.blob, 'squeezo-images.pdf');
                trackEvent({ name: 'file_download', tool: 'image-to-pdf', format: 'pdf' });
              }} disabled={busy} className="tool-btn tool-btn--secondary tool-btn--sm">
                <Download size={14} aria-hidden="true" />
                Save again
              </button>
            </div>
          )}

          <div className="tool-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pages.map((p, index) => {
              const rotated = rotatedSize(p.width, p.height, p.quarterTurns);
              const alt = `Page ${index + 1}: ${p.file.name}`;
              return <div
                key={p.id}
                draggable={!busy}
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (busy || dragIndex === null || dragIndex === index) return;
                  setLastPdfInfo(null);
                  setPages((prev) => {
                    const copy = [...prev];
                    const [moved] = copy.splice(dragIndex, 1);
                    copy.splice(index, 0, moved);
                    return copy;
                  });
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className="pdf-page-card tool-panel flex flex-col gap-3 cursor-grab"
                data-testid="pdf-page-card"
              >
                <div className="pdf-page-caption flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                  <span className="font-mono font-medium" style={{ color: 'var(--accent-text)' }}>
                    Page {index + 1}
                  </span>
                  <span>
                    {rotated.width}×{rotated.height}px{p.quarterTurns > 0 && ` · ${p.quarterTurns * 90}° clockwise`}
                  </span>
                </div>

                {geometries[index] && (
                  <p className="m-0 text-xs" style={{ color: 'var(--muted)' }}>
                    PDF page: {formatMm(geometries[index].width)} × {formatMm(geometries[index].height)} mm
                  </p>
                )}

                <div
                  className="pdf-page-preview bg-white rounded border border-black/10 flex items-center justify-center overflow-hidden mx-auto w-full"
                  style={{ '--pdf-preview-padding': `${Math.min(20, marginMm * 0.7)}px` } as React.CSSProperties}
                >
                  {p.quarterTurns === 0 ? (
                    <img src={p.previewUrl} alt={alt} className="max-w-full max-h-full object-contain" />
                  ) : (
                    <svg role="img" aria-label={alt} viewBox={`0 0 ${rotated.width} ${rotated.height}`} className="w-full h-full">
                      <image href={p.previewUrl} width={p.width} height={p.height}
                        transform={`translate(${rotated.width / 2} ${rotated.height / 2}) rotate(${p.quarterTurns * 90}) translate(${-p.width / 2} ${-p.height / 2})`} />
                    </svg>
                  )}
                </div>

                <div className="pdf-page-actions flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs truncate min-w-0" style={{ color: 'var(--ink)' }}>
                    {p.file.name}
                  </span>
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => rotatePage(p.id)}
                      disabled={busy}
                      aria-label={`Rotate ${p.file.name} clockwise`}
                      title="Rotate clockwise"
                      className="tool-btn tool-btn--secondary tool-btn--sm"
                    >
                      <RotateCw size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePage(index, -1)}
                      disabled={busy || index === 0}
                      aria-label={`Move ${p.file.name} earlier`}
                      className="tool-btn tool-btn--secondary tool-btn--sm"
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePage(index, 1)}
                      disabled={busy || index === pages.length - 1}
                      aria-label={`Move ${p.file.name} later`}
                      className="tool-btn tool-btn--secondary tool-btn--sm"
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePage(p.id)}
                      disabled={busy}
                      aria-label={`Remove ${p.file.name}`}
                      className="tool-btn tool-btn--secondary tool-btn--sm"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
