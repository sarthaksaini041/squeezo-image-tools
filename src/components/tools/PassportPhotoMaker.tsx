'use client';

import { Select, Checkbox } from '@/components/ui';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, RotateCcw, ExternalLink, AlertTriangle } from 'lucide-react';
import { PASSPORT_PRESETS, type PassportPreset } from '@/data/passport-presets';
import {
  bitmapToImageData,
  compressRgbaToExactKb,
  createSurface,
  decodeImageBlob,
  encodeJpegRgba,
  formatBytes,
  getSurfaceContext,
  lanczosResizeRgba,
  triggerBlobDownload,
  validateImageFile,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

interface LoadedPortrait {
  file: File;
  bitmap: ImageBitmap;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

export function PassportPhotoMaker() {
  const [presetId, setPresetId] = useState<string>(PASSPORT_PRESETS[0].id);
  const [customWidthMm, setCustomWidthMm] = useState<number>(35);
  const [customHeightMm, setCustomHeightMm] = useState<number>(45);
  const [customDpi, setCustomDpi] = useState<number>(300);

  const [portrait, setPortrait] = useState<LoadedPortrait | null>(null);
  const [zoom, setZoom] = useState<number>(1.15);
  const [touchDrag, setTouchDrag] = useState(false);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [bgColor, setBgColor] = useState<string>('#ffffff');
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [enforceKbLimit, setEnforceKbLimit] = useState<boolean>(true);

  const [exporting, setExporting] = useState<boolean>(false);
  const [reading, setReading] = useState(false);
  const readId = useRef(0);
  const readingRef = useRef(false);
  const exportBusy = useRef(false);
  const pendingPrint = useRef<string | null>(null);
  const printImage = useRef<HTMLImageElement>(null);
  const [lastOutput, setLastOutput] = useState<{
    key: symbol;
    blob: Blob;
    url: string;
    label: string;
    width: number;
    height: number;
    dpi: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragState = useRef<{ active: number | null; startX: number; startY: number; origOx: number; origOy: number }>({
    active: null,
    startX: 0,
    startY: 0,
    origOx: 0,
    origOy: 0,
  });

  const activePreset: PassportPreset | null =
    presetId === 'custom' ? null : PASSPORT_PRESETS.find((p) => p.id === presetId) || PASSPORT_PRESETS[0];

  const targetPixels = activePreset
    ? activePreset.digitalPixels
    : {
        width: Math.max(100, Math.round((customWidthMm / 25.4) * customDpi)),
        height: Math.max(100, Math.round((customHeightMm / 25.4) * customDpi)),
      };

  const activeDpi = activePreset ? 300 : Math.max(150, Math.min(600, customDpi));
  const physicalMm = activePreset?.physicalMm || { width: customWidthMm, height: customHeightMm };

  const coverScale = portrait
    ? Math.max(targetPixels.width / portrait.width, targetPixels.height / portrait.height) * zoom
    : 1;
  const isUpscaled = portrait !== null && coverScale > 1.05;

  useEffect(() => {
    if (activePreset) {
      setBgColor(activePreset.defaultBgHex);
    }
  }, [activePreset]);

  const outputKey = useMemo(() => Symbol(), [
    portrait, presetId, customWidthMm, customHeightMm, customDpi,
    bgColor, zoom, offsetX, offsetY, rotationDeg, enforceKbLimit,
  ]);
  const currentKey = useRef<symbol | null>(outputKey);
  const activeOutput = lastOutput?.key === outputKey ? lastOutput : null;
  useLayoutEffect(() => {
    currentKey.current = outputKey;
    return () => { currentKey.current = null; pendingPrint.current = null; };
  }, [outputKey]);

  useEffect(() => () => { readId.current++; }, []);
  useEffect(() => () => { portrait?.bitmap.close(); }, [portrait]);
  useEffect(() => () => { if (lastOutput) URL.revokeObjectURL(lastOutput.url); }, [lastOutput]);
  useEffect(() => {
    setLastOutput((output) => output && output.key !== outputKey ? null : output);
  }, [outputKey]);

  const drawCroppedPhoto = useCallback(
    (canvas: HTMLCanvasElement | OffscreenCanvas, outW: number, outH: number, withGuides: boolean) => {
      const ctx = getSurfaceContext(canvas);
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, outW, outH);

      if (portrait) {
        ctx.save();
        ctx.translate(outW / 2 + offsetX * outW * 0.5, outH / 2 + offsetY * outH * 0.5);
        ctx.rotate((rotationDeg * Math.PI) / 180);

        const scale = Math.max(outW / portrait.width, outH / portrait.height) * zoom;
        const dw = portrait.width * scale;
        const dh = portrait.height * scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(portrait.bitmap, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      }

      if (withGuides && showGuides) {
        const crownY = outH * (activePreset?.crownRatioFromTop ?? 0.1);
        const chinY = outH * (activePreset?.chinRatioFromTop ?? 0.83);
        const eyeY = outH * (1 - (activePreset?.eyeLineRatioFromBottom ?? 0.6));
        const headH = chinY - crownY;
        const lw = Math.max(1.5, outW * 0.0038);

        ctx.save();
        // Thin white casing under dark slate guides ensures visibility on both dark hair & white backdrop
        ctx.lineWidth = lw + 1.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.ellipse(outW / 2, (crownY + chinY) / 2, headH * 0.36, headH * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(31, 45, 230, 0.88)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.ellipse(outW / 2, (crownY + chinY) / 2, headH * 0.36, headH * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Crown & chin horizontal guides
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = lw + 1;
        ctx.beginPath();
        ctx.moveTo(0, crownY);
        ctx.lineTo(outW, crownY);
        ctx.moveTo(0, chinY);
        ctx.lineTo(outW, chinY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(0, crownY);
        ctx.lineTo(outW, crownY);
        ctx.moveTo(0, chinY);
        ctx.lineTo(outW, chinY);
        ctx.stroke();

        // Eye level line
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(2, 132, 199, 0.9)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(0, eyeY);
        ctx.lineTo(outW, eyeY);
        ctx.stroke();
        ctx.restore();
      }
    },
    [activePreset, bgColor, offsetX, offsetY, portrait, rotationDeg, showGuides, zoom]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    canvas.width = targetPixels.width;
    canvas.height = targetPixels.height;
    drawCroppedPhoto(canvas, targetPixels.width, targetPixels.height, true);
  }, [drawCroppedPhoto, targetPixels.height, targetPixels.width]);

  function tryPositioning() {
    const request = ++readId.current;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ecf2fa';
    ctx.fillRect(0, 0, 960, 960);
    ctx.fillStyle = '#30558f';
    ctx.beginPath();
    ctx.ellipse(480, 432, 208, 294, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(480, 960, 370, 210, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SAMPLE', 480, 450);
    canvas.toBlob((blob) => {
      if (request !== readId.current || !currentKey.current) return;
      if (!blob) return setErrorMsg('Could not create the practice image.');
      void handleFileAccepted([new File([blob], 'practice.png', { type: 'image/png' })]);
    });
  }

  const handleFileAccepted = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const request = ++readId.current;
    readingRef.current = true;
    setReading(true);
    dragState.current.active = null;
    setTouchDrag(false);
    setPortrait(null);
    setErrorMsg(null);
    let pendingBitmap: ImageBitmap | null = null;
    try {
      const val = await validateImageFile(file, ['jpeg', 'png', 'webp']);
      if (!val.valid) {
        // The image validator returns only policy messages for these allowed formats.
        if (request === readId.current && currentKey.current) setErrorMsg(val.error || 'Unsupported photo format.');
        return;
      }
      const decoded = await decodeImageBlob(file);
      pendingBitmap = decoded.bitmap;
      if (request !== readId.current || !currentKey.current) return;
      const srcImg = bitmapToImageData(decoded.bitmap);
      setPortrait({ file, bitmap: decoded.bitmap, rgba: srcImg.data, width: decoded.width, height: decoded.height });
      pendingBitmap = null;
      setZoom(1.1);
      setOffsetX(0);
      setOffsetY(0);
      setRotationDeg(0);
      trackEvent({ name: 'files_added', tool: 'passport-photo-maker', count: 1 });
    } catch {
      if (request === readId.current && currentKey.current) setErrorMsg('This photo could not be read. Try a complete JPG, PNG or WebP file.');
    } finally {
      pendingBitmap?.close();
      if (request === readId.current) {
        readingRef.current = false;
        if (currentKey.current) setReading(false);
      }
    }
  };

  /**
   * Produces straight RGBA output at exact `(outW, outH)` using linear-light Lanczos-3
   * directly from the original decoded portrait (with 2x supersampled fallback only when rotated or panned past edge).
   */
  const renderCleanRgba = (outW: number, outH: number): Uint8ClampedArray => {
    if (!portrait) {
      const empty = createSurface(outW, outH);
      drawCroppedPhoto(empty, outW, outH, false);
      return getSurfaceContext(empty).getImageData(0, 0, outW, outH).data;
    }

    const scale = Math.max(outW / portrait.width, outH / portrait.height) * zoom;
    const dw = portrait.width * scale;
    const dh = portrait.height * scale;
    const destLeft = outW / 2 + offsetX * outW * 0.5 - dw / 2;
    const destTop = outH / 2 + offsetY * outH * 0.5 - dh / 2;

    const srcX = -destLeft / scale;
    const srcY = -destTop / scale;
    const srcW = outW / scale;
    const srcH = outH / scale;

    const cropInsideBounds =
      rotationDeg === 0 &&
      srcX >= 0 &&
      srcY >= 0 &&
      srcX + srcW <= portrait.width &&
      srcY + srcH <= portrait.height;

    if (cropInsideBounds) {
      return lanczosResizeRgba(portrait.rgba, portrait.width, portrait.height, outW, outH, {
        srcX,
        srcY,
        srcWidth: srcW,
        srcHeight: srcH,
        backgroundColor: bgColor,
        linearLight: true,
      }).data;
    }

    // Rotated or out-of-bounds crop: render onto 2x supersampled canvas, then Lanczos-3 downsample
    const superFactor = Math.max(outW, outH) <= 1800 ? 2 : 1;
    const sw = outW * superFactor;
    const sh = outH * superFactor;
    const superSurf = createSurface(sw, sh);
    drawCroppedPhoto(superSurf, sw, sh, false);
    const superData = getSurfaceContext(superSurf).getImageData(0, 0, sw, sh).data;
    if (superFactor === 1) return superData;
    return lanczosResizeRgba(superData, sw, sh, outW, outH, {
      backgroundColor: bgColor,
      linearLight: true,
    }).data;
  };

  const renderCleanSingleBlob = async (): Promise<Blob> => {
    const outW = targetPixels.width;
    const outH = targetPixels.height;
    const rgba = renderCleanRgba(outW, outH);

    if (enforceKbLimit && activePreset?.maxKb) {
      const targetMax = activePreset.maxKb * 1024;
      const targetMin = activePreset.minKb ? activePreset.minKb * 1024 : undefined;
      const res = await compressRgbaToExactKb(rgba, outW, outH, {
        targetMaxBytes: targetMax,
        targetMinBytes: targetMin,
        outputFormat: 'jpeg',
        allowResize: false,
        allowAggressiveCompression: true,
        backgroundColor: bgColor,
        flattenTransparencyToJpeg: true,
        dpi: activeDpi,
      });
      if (!res.targetReached) setErrorMsg('The exported photo falls outside the selected file size range.');
      return res.blob;
    }

    const { blob } = await encodeJpegRgba(rgba, outW, outH, {
      quality: 95,
      progressive: true,
      trellisMultipass: true,
      dpi: activeDpi,
    });
    return blob;
  };

  const exportSingle = async (printing = false) => {
    if (!portrait || exportBusy.current || readingRef.current) return;
    exportBusy.current = true;
    setExporting(true);
    setErrorMsg(null);
    try {
      const blob = await renderCleanSingleBlob();
      if (currentKey.current !== outputKey || readingRef.current) return;
      const url = URL.createObjectURL(blob);
      const filename = `${presetId}-passport-${targetPixels.width}x${targetPixels.height}.jpg`;
      if (printing) pendingPrint.current = url;
      setLastOutput({
        key: outputKey,
        blob,
        url,
        label: `Single photo (${targetPixels.width}×${targetPixels.height} px · ${activeDpi} DPI)`,
        width: targetPixels.width,
        height: targetPixels.height,
        dpi: activeDpi,
      });
      if (!printing) {
        triggerBlobDownload(blob, filename);
        trackEvent({ name: 'file_download', tool: 'passport-photo-maker', format: 'jpeg' });
      }
      trackEvent({ name: 'process_success', tool: 'passport-photo-maker', format: 'jpeg' });
    } catch (err) {
      if (currentKey.current === outputKey && !readingRef.current) setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      exportBusy.current = false;
      if (currentKey.current) setExporting(false);
    }
  };

  const exportPrintSheet = async (sheetType: '4x6' | 'a4') => {
    if (!portrait || exportBusy.current || readingRef.current) return;
    exportBusy.current = true;
    setExporting(true);
    setErrorMsg(null);
    try {
      const dpi = 300;
      const sheetW = sheetType === '4x6' ? 6 * dpi : Math.round((210 / 25.4) * dpi);
      const sheetH = sheetType === '4x6' ? 4 * dpi : Math.round((297 / 25.4) * dpi);

      const tileW = Math.round((physicalMm.width / 25.4) * dpi);
      const tileH = Math.round((physicalMm.height / 25.4) * dpi);

      const tileRgba = renderCleanRgba(tileW, tileH);
      const tileSurf = createSurface(tileW, tileH);
      getSurfaceContext(tileSurf).putImageData(new ImageData(new Uint8ClampedArray(tileRgba), tileW, tileH), 0, 0);

      const sheetSurf = createSurface(sheetW, sheetH);
      const ctx = getSurfaceContext(sheetSurf);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sheetW, sheetH);

      const gap = 36;
      const margin = 48;
      const cols = Math.max(1, Math.floor((sheetW - margin * 2 + gap) / (tileW + gap)));
      const rows = Math.max(1, Math.floor((sheetH - margin * 2 + gap) / (tileH + gap)));

      const gridW = cols * tileW + (cols - 1) * gap;
      const gridH = rows * tileH + (rows - 1) * gap;
      const startX = Math.round((sheetW - gridW) / 2);
      const startY = Math.round((sheetH - gridH) / 2);

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = startX + c * (tileW + gap);
          const y = startY + r * (tileH + gap);
          ctx.drawImage(tileSurf, x, y, tileW, tileH);
          ctx.strokeRect(x, y, tileW, tileH);
        }
      }

      const sheetData = ctx.getImageData(0, 0, sheetW, sheetH).data;
      const { blob } = await encodeJpegRgba(sheetData, sheetW, sheetH, {
        quality: 94,
        progressive: true,
        trellisMultipass: true,
        dpi: 300,
      });

      if (currentKey.current !== outputKey || readingRef.current) return;
      const url = URL.createObjectURL(blob);
      const count = cols * rows;
      setLastOutput({
        key: outputKey,
        blob,
        url,
        label: `${sheetType.toUpperCase()} print sheet (${count} photos at ${physicalMm.width}×${physicalMm.height} mm, 300 DPI)`,
        width: sheetW,
        height: sheetH,
        dpi: 300,
      });
      triggerBlobDownload(blob, `passport-sheet-${sheetType}-${presetId}.jpg`);
      trackEvent({ name: 'process_success', tool: 'passport-photo-maker', format: `sheet-${sheetType}` });
      trackEvent({ name: 'file_download', tool: 'passport-photo-maker', format: 'jpeg' });
    } catch (err) {
      if (currentKey.current === outputKey && !readingRef.current) setErrorMsg(err instanceof Error ? err.message : 'Sheet generation failed.');
    } finally {
      exportBusy.current = false;
      if (currentKey.current) setExporting(false);
    }
  };

  const handlePrintActualSize = async () => {
    if (!portrait || readingRef.current || exportBusy.current) return;
    if (!activeOutput) {
      await exportSingle(true);
      return;
    }
    try {
      await printImage.current?.decode();
      if (currentKey.current === outputKey && !readingRef.current) window.print();
    } catch {
      if (currentKey.current === outputKey) setErrorMsg('This output could not be prepared for printing.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="tool-grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="tool-panel space-y-4">
            <div>
              <label htmlFor="passport-preset-select" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                Country &amp; document specification
              </label>
              <Select
                id="passport-preset-select"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                data-testid="passport-preset-select"
              >
                {PASSPORT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.country} — {p.name}
                  </option>
                ))}
                <option value="custom">Custom physical dimensions (mm)</option>
              </Select>
            </div>

            {activePreset ? (
              <div
                className="rounded-lg p-3.5 text-xs space-y-2 border"
                style={{ background: '#ffffff', borderColor: 'rgba(11, 12, 14, 0.1)', color: 'var(--ink)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">{activePreset.name}</strong>
                  <span
                    className="px-2 py-0.5 rounded font-mono"
                    style={{ background: '#f1f3f6', color: 'var(--accent-text)' }}
                  >
                    {activePreset.deliveryType === 'online-upload'
                      ? 'Online portal upload'
                      : activePreset.deliveryType === 'physical-print'
                        ? 'Physical print'
                        : 'Online & print'}
                  </span>
                </div>
                <div className="tool-grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Digital pixels:</span>{' '}
                    <strong className="font-mono">
                      {activePreset.digitalPixels.width}×{activePreset.digitalPixels.height} px
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Physical print:</span>{' '}
                    <strong className="font-mono">
                      {activePreset.physicalMm
                        ? `${activePreset.physicalMm.width}×${activePreset.physicalMm.height} mm`
                        : 'Digital only'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>File size limit:</span>{' '}
                    <strong className="font-mono">
                      {activePreset.maxKb
                        ? `${activePreset.minKb ?? 0}–${activePreset.maxKb} KB`
                        : 'No fixed KB limit'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Face coverage:</span>{' '}
                    <strong>{activePreset.faceCoverageRange}</strong>
                  </div>
                </div>
                <p className="m-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {activePreset.notes}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/10">
                  <span>Background: {activePreset.backgroundRequirement}</span>
                  <span>Last checked {activePreset.lastVerifiedDate}. Confirm current rules before submitting.</span>
                  <a
                    href={activePreset.officialSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {activePreset.officialSourceName}
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            ) : (
              <div className="tool-grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="pass-mm-w" className="text-xs block mb-1">
                    Width (mm)
                  </label>
                  <input
                    id="pass-mm-w"
                    type="number"
                    min={15}
                    max={150}
                    value={customWidthMm}
                    onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pass-mm-h" className="text-xs block mb-1">
                    Height (mm)
                  </label>
                  <input
                    id="pass-mm-h"
                    type="number"
                    min={15}
                    max={150}
                    value={customHeightMm}
                    onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="pass-dpi" className="text-xs block mb-1">
                    Print DPI
                  </label>
                  <input
                    id="pass-dpi"
                    type="number"
                    min={150}
                    max={600}
                    value={customDpi}
                    onChange={(e) => setCustomDpi(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          <DropZone
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple={false}
            allowedFormats={['jpeg', 'png', 'webp']}
            formatHint="Upload portrait photograph (JPG, PNG, WebP)"
            onFilesAccepted={(files) => void handleFileAccepted(files)}
          />

          {portrait && (
            <div className="tool-panel space-y-4">
              <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="pass-zoom">Zoom</label>
                    <span className="font-mono">{zoom.toFixed(2)}×</span>
                  </div>
                  <input
                    id="pass-zoom"
                    type="range"
                    min={0.7}
                    max={3.5}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="pass-rot">Tilt / Straighten</label>
                    <span className="font-mono">{rotationDeg}°</span>
                  </div>
                  <input
                    id="pass-rot"
                    type="range"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={rotationDeg}
                    onChange={(e) => setRotationDeg(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={showGuides}
                      onChange={(e) => setShowGuides(e.target.checked)}
                    />
                    <span>Show face guides</span>
                  </label>

                  {activePreset?.maxKb && (
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={enforceKbLimit}
                        onChange={(e) => setEnforceKbLimit(e.target.checked)}
                      />
                      <span>Fit {activePreset.minKb ?? 0}–{activePreset.maxKb} KB</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="pass-bg" className="text-xs" style={{ color: 'var(--muted)' }}>
                    Backdrop fill
                  </label>
                  <input
                    id="pass-bg"
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-8 h-7 rounded border border-black/20 bg-white cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1.1);
                      setOffsetX(0);
                      setOffsetY(0);
                      setRotationDeg(0);
                    }}
                    className="tool-btn tool-btn--secondary tool-btn--sm"
                  >
                    <RotateCcw size={13} />
                    Center
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 tool-panel space-y-4">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
            <span>
              Live crop preview ({targetPixels.width}×{targetPixels.height} px · {activeDpi} DPI)
            </span>
            {!portrait && !reading && (
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={tryPositioning}>
                Try a sample
              </button>
            )}
          </div>

          <div className="flex justify-center p-4 rounded-lg border" style={{ background: '#eef1f6', borderColor: 'rgba(11,12,14,0.1)' }}>
            <canvas
              ref={previewCanvasRef}
              onPointerDown={(e) => {
                if (!portrait || !e.isPrimary || e.button !== 0 || (e.pointerType === 'touch' && !touchDrag)) return;
                (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
                dragState.current = {
                  active: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  origOx: offsetX,
                  origOy: offsetY,
                };
              }}
              onPointerMove={(e) => {
                if (e.pointerId !== dragState.current.active) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const dx = ((e.clientX - dragState.current.startX) / rect.width) * 2;
                const dy = ((e.clientY - dragState.current.startY) / rect.height) * 2;
                setOffsetX(Math.max(-1, Math.min(1, dragState.current.origOx + dx)));
                setOffsetY(Math.max(-1, Math.min(1, dragState.current.origOy + dy)));
              }}
              onLostPointerCapture={(e) => {
                if (e.pointerId === dragState.current.active) dragState.current.active = null;
              }}
              className="max-w-full rounded border border-black/15 cursor-move shadow-sm"
              style={{ touchAction: portrait && touchDrag ? 'none' : 'auto', maxHeight: '360px', width: 'auto', height: 'auto' }}
            />
          </div>

          {portrait && (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={touchDrag} onChange={(e) => setTouchDrag(e.target.checked)} />
                  Drag photo by touch
                </label>
                <output aria-label="Position from center">
                  X {Math.round(offsetX * 50)}% · Y {Math.round(offsetY * 50)}%
                </output>
              </div>
              <div role="group" aria-label="Move photo by 1% of the frame" className="grid grid-cols-4 gap-1">
                {([['Left', -1, 0], ['Right', 1, 0], ['Up', 0, -1], ['Down', 0, 1]] as const).map(([label, dx, dy]) => (
                  <button key={label} type="button" className="tool-btn tool-btn--secondary tool-btn--sm"
                    style={{ minWidth: 0, paddingInline: 2 }}
                    onClick={() => {
                      if (dx) setOffsetX(x => Math.max(-1, Math.min(1, x + dx / 50)));
                      if (dy) setOffsetY(y => Math.max(-1, Math.min(1, y + dy / 50)));
                    }}>
                    {label}
                  </button>
                ))}
              </div>
              <p>Move by 1% of the frame per tap. Turn off touch dragging to scroll over the photo.</p>
            </div>
          )}

          {isUpscaled && (
            <div className="tool-alert-warn p-3 rounded-lg text-xs flex items-start gap-2" data-testid="passport-upscale-warning">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-700" />
              <span>
                Source crop is lower resolution than {targetPixels.width}×{targetPixels.height} px ({coverScale.toFixed(2)}× enlarge). Zoom out slightly or use a higher-resolution photo for crisp {activeDpi} DPI print.
              </span>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-sm text-red-700 m-0">
              {errorMsg}
            </p>
          )}

          <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!portrait || reading || exporting}
              onClick={() => void exportSingle()}
              className="tool-btn tool-btn--primary"
              data-testid="passport-export-single"
            >
              <Download size={16} aria-hidden="true" />
              Download Digital JPG
            </button>

            <button
              type="button"
              disabled={!portrait || reading || exporting}
              onClick={() => void exportPrintSheet('4x6')}
              className="tool-btn tool-btn--secondary"
              data-testid="passport-export-4x6"
            >
              <Download size={16} aria-hidden="true" />
              4×6 Inch Sheet
            </button>

            <button
              type="button"
              disabled={!portrait || reading || exporting}
              onClick={() => void exportPrintSheet('a4')}
              className="tool-btn tool-btn--secondary"
              data-testid="passport-export-a4"
            >
              <Download size={16} aria-hidden="true" />
              A4 Print Sheet
            </button>

            <button
              type="button"
              disabled={!portrait || reading || exporting}
              onClick={() => void handlePrintActualSize()}
              className="tool-btn tool-btn--secondary"
            >
              <Printer size={16} aria-hidden="true" />
              Print at Actual Size
            </button>
          </div>

          {reading && <p role="status" className="text-sm">Opening photo…</p>}
          {activeOutput && (
            <div
              className="tool-alert-success p-3 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2"
              data-testid="passport-output-info"
            >
              <span>
                {activeOutput.label} · <strong>{formatBytes(activeOutput.blob.size)}</strong>
              </span>
              <span style={{ color: 'var(--accent-text)' }}>
                {activeOutput.width}×{activeOutput.height} px · {activeOutput.dpi} DPI
              </span>
            </div>
          )}

          {activeOutput && (
            <div className="hidden print:block fixed inset-0 bg-white p-0 m-0">
              <img
                ref={printImage}
                src={activeOutput.url}
                onLoad={() => {
                  if (pendingPrint.current === activeOutput.url && currentKey.current === outputKey) {
                    pendingPrint.current = null;
                    window.print();
                  }
                }}
                alt="Printable passport photo"
                style={{
                  width: activeOutput.label.includes('4X6') ? '6in' : activeOutput.label.includes('A4') ? '210mm' : `${physicalMm.width}mm`,
                  height: activeOutput.label.includes('4X6') ? '4in' : activeOutput.label.includes('A4') ? '297mm' : `${physicalMm.height}mm`,
                  objectFit: 'contain',
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
