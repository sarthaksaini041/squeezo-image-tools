'use client';

import { Select } from '@/components/ui';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowDown, Trash2, FileText, Download } from 'lucide-react';
import {
  bitmapToImageData,
  decodeImageBlob,
  detectExifOrientationFromBlob,
  encodeJpegRgba,
  formatBytes,
  optimizePngRgba,
  triggerBlobDownload,
  type DetectedFormat,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

type PagePreset = 'a4' | 'a3' | 'letter' | 'fit' | 'custom';
type OrientationMode = 'auto' | 'portrait' | 'landscape';
type EmbedMode = 'original' | 'recompress';

interface PdfPageItem {
  id: string;
  file: File;
  format: DetectedFormat;
  previewUrl: string;
  width: number;
  height: number;
  hasAlpha: boolean;
}

const PAGE_SIZES_PT: Record<'a4' | 'a3' | 'letter', { width: number; height: number; label: string }> = {
  a4: { width: 595.28, height: 841.89, label: 'A4 (210 × 297 mm)' },
  a3: { width: 841.89, height: 1190.55, label: 'A3 (297 × 420 mm)' },
  letter: { width: 612, height: 792, label: 'Letter (8.5 × 11 in)' },
};

const MM_TO_PT = 72 / 25.4;

export function ImageToPdf() {
  const [pages, setPages] = useState<PdfPageItem[]>([]);
  const [pagePreset, setPagePreset] = useState<PagePreset>('a4');
  const [customWidthMm, setCustomWidthMm] = useState(210);
  const [customHeightMm, setCustomHeightMm] = useState(297);
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [marginMm, setMarginMm] = useState<number>(10);
  const [embedMode, setEmbedMode] = useState<EmbedMode>('original');
  const [quality, setQuality] = useState<number>(88);
  const [building, setBuilding] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const busy = building || preparing;
  const previewUrls = useRef(new Set<string>());
  const mounted = useRef(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPdfInfo, setLastPdfInfo] = useState<{ bytes: number; pages: number } | null>(null);

  useEffect(() => {
    mounted.current = true;
    const urls = previewUrls.current;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const handleFilesAccepted = async (files: File[], formats: DetectedFormat[]) => {
    setErrorMsg(null);
    setPreparing(true);
    trackEvent({ name: 'files_added', tool: 'image-to-pdf', count: files.length });
    const nextPages: PdfPageItem[] = [];
    const failures: string[] = [];

    for (const [index, file] of files.entries()) {
      try {
        const { bitmap, width, height, hasAlpha } = await decodeImageBlob(file);
        bitmap.close();
        if (!mounted.current) return;
        const previewUrl = URL.createObjectURL(file);
        previewUrls.current.add(previewUrl);
        nextPages.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          format: formats[index],
          previewUrl,
          width,
          height,
          hasAlpha,
        });
      } catch {
        failures.push(file.name);
      }
    }

    if (!mounted.current) return;
    setPages((previous) => [...previous, ...nextPages]);
    if (nextPages.length) setLastPdfInfo(null);
    if (failures.length) setErrorMsg(`Could not open ${failures.join(', ')}. ${nextPages.length ? 'The other images were added.' : 'Choose a readable JPG, PNG, or WebP.'}`);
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
    if (pages.length === 0 || busy) return;
    setBuilding(true);
    setErrorMsg(null);

    try {
      const start = performance.now();
      const { PDFDocument } = await import('pdf-lib');
      const pdfDoc = await PDFDocument.create();

      const marginPt = Math.max(0, marginMm) * MM_TO_PT;

      for (const pageItem of pages) {
        let embeddedImg;

        if (embedMode === 'original' && pageItem.format === 'jpeg') {
          const exifOrient = await detectExifOrientationFromBlob(pageItem.file);
          if (exifOrient === 1) {
            embeddedImg = await pdfDoc.embedJpg(await pageItem.file.arrayBuffer());
          }
        } else if (embedMode === 'original' && pageItem.format === 'png') {
          embeddedImg = await pdfDoc.embedPng(await pageItem.file.arrayBuffer());
        }

        if (!embeddedImg) {
          const decoded = await decodeImageBlob(pageItem.file);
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

        let pageW: number;
        let pageH: number;
        let safeMargin: number;

        if (pagePreset === 'fit') {
          // 150 DPI point mapping capped cleanly within PDF limits
          const rawW = embeddedImg.width * (72 / 150);
          const rawH = embeddedImg.height * (72 / 150);
          const cap = Math.min(1, 14000 / Math.max(rawW + marginPt * 2, rawH + marginPt * 2));
          safeMargin = marginPt * cap;
          pageW = Math.max(72, rawW * cap + safeMargin * 2);
          pageH = Math.max(72, rawH * cap + safeMargin * 2);
        } else {
          const basePt =
            pagePreset === 'custom'
              ? {
                  width: Math.max(50, customWidthMm) * MM_TO_PT,
                  height: Math.max(50, customHeightMm) * MM_TO_PT,
                }
              : PAGE_SIZES_PT[pagePreset];

          const isImgLandscape = embeddedImg.width > embeddedImg.height;
          const useLandscape =
            orientation === 'landscape' || (orientation === 'auto' && isImgLandscape);

          pageW = useLandscape ? Math.max(basePt.width, basePt.height) : Math.min(basePt.width, basePt.height);
          pageH = useLandscape ? Math.min(basePt.width, basePt.height) : Math.max(basePt.width, basePt.height);
          safeMargin = Math.min(marginPt, Math.min(pageW, pageH) * 0.3);
        }

        const boxW = Math.max(10, pageW - safeMargin * 2);
        const boxH = Math.max(10, pageH - safeMargin * 2);
        const scale = Math.min(boxW / embeddedImg.width, boxH / embeddedImg.height);
        const drawW = embeddedImg.width * scale;
        const drawH = embeddedImg.height * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;

        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embeddedImg, { x, y, width: drawW, height: drawH });
      }

      const pdfBytes = await pdfDoc.save();
      const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      triggerBlobDownload(pdfBlob, 'squeezo-images.pdf');
      setLastPdfInfo({ bytes: pdfBlob.size, pages: pages.length });
      trackEvent({
        name: 'process_success',
        tool: 'image-to-pdf',
        format: 'pdf',
        count: pages.length,
        durationMs: Math.round(performance.now() - start),
      });
      trackEvent({ name: 'file_download', tool: 'image-to-pdf', format: 'pdf' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF generation failed.');
      trackEvent({ name: 'process_error', tool: 'image-to-pdf' });
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="tool-panel tool-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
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
            <option value="original">Original (no recompression)</option>
            <option value="recompress">Optimize size (MozJPEG)</option>
          </Select>
        </div>

        <div>
          <div className="flex justify-between text-sm mb-1.5">
            <label htmlFor="pdf-quality" style={{ color: 'var(--ink)' }}>
              {embedMode === 'original' ? 'WebP/rotated quality' : 'Export quality'}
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

        {pagePreset === 'custom' && (
          <>
            <div>
              <label htmlFor="pdf-custom-w" className="text-sm font-medium block mb-1.5">
                Custom width (mm)
              </label>
              <input
                id="pdf-custom-w"
                type="number"
                min={30}
                max={2000}
                value={customWidthMm}
                onChange={(e) => setCustomWidthMm(Number(e.target.value))}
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
                min={30}
                max={2000}
                value={customHeightMm}
                onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                className="tool-input font-mono"
              />
            </div>
          </>
        )}
      </div>

      <DropZone
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple
        allowedFormats={['jpeg', 'png', 'webp']}
        formatHint="JPG, PNG, WebP (one image per PDF page)"
        compact={pages.length > 0}
        disabled={busy}
        onFilesAccepted={handleFilesAccepted}
      />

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
                disabled={busy}
                className="tool-btn tool-btn--primary"
                data-testid="generate-pdf-btn"
              >
                <FileText size={16} aria-hidden="true" />
                {building ? 'Building PDF...' : `Create & Download PDF (${pages.length}p)`}
              </button>
            </div>
          </div>

          {lastPdfInfo && (
            <div
              className="tool-alert-success p-3.5 rounded-lg flex flex-wrap gap-2 items-center justify-between text-sm"
              data-testid="pdf-result-banner"
            >
              <span>
                PDF generated: <strong>{lastPdfInfo.pages} pages</strong> ({formatBytes(lastPdfInfo.bytes)})
              </span>
              <button type="button" onClick={() => void generatePdf()} disabled={busy} className="tool-btn tool-btn--secondary tool-btn--sm">
                <Download size={14} aria-hidden="true" />
                Save again
              </button>
            </div>
          )}

          <div className="tool-grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pages.map((p, index) => (
              <div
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
                    {p.width}×{p.height}px
                  </span>
                </div>

                <div
                  className="pdf-page-preview bg-white rounded border border-black/10 flex items-center justify-center overflow-hidden mx-auto w-full"
                  style={{ '--pdf-preview-padding': `${Math.min(20, marginMm * 0.7)}px` } as React.CSSProperties}
                >
                  <img
                    src={p.previewUrl}
                    alt={`Page ${index + 1}: ${p.file.name}`}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>

                <div className="pdf-page-actions flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs truncate min-w-0" style={{ color: 'var(--ink)' }}>
                    {p.file.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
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
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
