'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Sparkles, ExternalLink, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SIGNATURE_PRESETS, type SignaturePreset } from '@/data/signature-presets';
import {
  compressRgbaToExactKb,
  createSurface,
  decodeImageBlob,
  formatBytes,
  getSurfaceContext,
  lanczosResizeRgba,
  triggerBlobDownload,
  validateImageFile,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

interface LoadedSignature {
  file: File;
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

/**
 * Estimates local paper illumination over a coarse spatial grid and removes shadows/yellowing
 * before applying Lanczos-3 downscaling so crisp dark/blue ink stays clean against pure white paper.
 */
function processSignatureCropToRgba(
  bitmap: ImageBitmap,
  srcW: number,
  srcH: number,
  cropBox: { left: number; top: number; right: number; bottom: number },
  outW: number,
  outH: number,
  whiteCleanup: number,
  inkContrast: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(outW * outH * 4);
  // Fill pure white canvas matte
  out.fill(255);

  const sx = Math.max(0, Math.floor(cropBox.left * srcW));
  const sy = Math.max(0, Math.floor(cropBox.top * srcH));
  const sw = Math.max(1, Math.min(srcW - sx, Math.floor((cropBox.right - cropBox.left) * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.floor((cropBox.bottom - cropBox.top) * srcH)));

  // Extract trimmed full-resolution source crop onto pure white matte (preserving full ink detail before downscaling)
  const cropSurf = createSurface(sw, sh);
  const cropCtx = getSurfaceContext(cropSurf);
  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, sw, sh);
  cropCtx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  const cropData = cropCtx.getImageData(0, 0, sw, sh).data;

  if (whiteCleanup > 0 || inkContrast > 0) {
    // 1. Coarse local paper background estimation (handles uneven phone lighting/shadows)
    const gridX = Math.min(24, Math.max(4, Math.floor(sw / 16)));
    const gridY = Math.min(12, Math.max(3, Math.floor(sh / 16)));
    const cellLum = new Float32Array(gridX * gridY);

    for (let gy = 0; gy < gridY; gy++) {
      const y0 = Math.floor((gy * sh) / gridY);
      const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * sh) / gridY));
      for (let gx = 0; gx < gridX; gx++) {
        const x0 = Math.floor((gx * sw) / gridX);
        const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * sw) / gridX));

        // Build 64-bin luminance histogram inside cell to estimate 88th percentile (local paper brightness)
        const hist = new Uint32Array(64);
        let count = 0;
        const step = Math.max(1, Math.floor(((x1 - x0) * (y1 - y0)) / 128));
        for (let y = y0; y < y1; y += step > 2 ? 2 : 1) {
          for (let x = x0; x < x1; x += step > 1 ? 2 : 1) {
            const p = (y * sw + x) * 4;
            const lum = 0.299 * cropData[p] + 0.587 * cropData[p + 1] + 0.114 * cropData[p + 2];
            hist[Math.min(63, Math.floor(lum / 4))]++;
            count++;
          }
        }
        const targetRank = Math.max(1, Math.round(count * 0.88));
        let cum = 0;
        let p88 = 255;
        for (let b = 0; b < 64; b++) {
          cum += hist[b];
          if (cum >= targetRank) {
            p88 = b * 4 + 2;
            break;
          }
        }
        cellLum[gy * gridX + gx] = Math.max(115, p88);
      }
    }

    // Smooth coarse grid horizontally + vertically with [1,2,1]/4 kernel
    const smoothed = new Float32Array(cellLum);
    for (let gy = 0; gy < gridY; gy++) {
      for (let gx = 0; gx < gridX; gx++) {
        const l = cellLum[gy * gridX + Math.max(0, gx - 1)];
        const c = cellLum[gy * gridX + gx];
        const r = cellLum[gy * gridX + Math.min(gridX - 1, gx + 1)];
        smoothed[gy * gridX + gx] = 0.25 * l + 0.5 * c + 0.25 * r;
      }
    }
    const localBg = new Float32Array(smoothed);
    for (let gy = 0; gy < gridY; gy++) {
      for (let gx = 0; gx < gridX; gx++) {
        const t = smoothed[Math.max(0, gy - 1) * gridX + gx];
        const c = smoothed[gy * gridX + gx];
        const b = smoothed[Math.min(gridY - 1, gy + 1) * gridX + gx];
        localBg[gy * gridX + gx] = 0.25 * t + 0.5 * c + 0.25 * b;
      }
    }

    // 2. Illumination compensation + smooth paper cleanup + ink contrast enhancement
    const cleanupBlend = whiteCleanup / 100;
    const whiteThresh = 252 - whiteCleanup * 0.65;
    const softBand = 16;
    const contrastFactor = 1 + (inkContrast / 100) * 1.9;
    const inkShift = inkContrast * 0.3;

    for (let y = 0; y < sh; y++) {
      const fy = ((y + 0.5) / sh) * gridY - 0.5;
      const gy0 = Math.max(0, Math.min(gridY - 1, Math.floor(fy)));
      const gy1 = Math.max(0, Math.min(gridY - 1, gy0 + 1));
      const ty = Math.max(0, Math.min(1, fy - gy0));

      for (let x = 0; x < sw; x++) {
        const fx = ((x + 0.5) / sw) * gridX - 0.5;
        const gx0 = Math.max(0, Math.min(gridX - 1, Math.floor(fx)));
        const gx1 = Math.max(0, Math.min(gridX - 1, gx0 + 1));
        const tx = Math.max(0, Math.min(1, fx - gx0));

        const bg00 = localBg[gy0 * gridX + gx0];
        const bg10 = localBg[gy0 * gridX + gx1];
        const bg01 = localBg[gy1 * gridX + gx0];
        const bg11 = localBg[gy1 * gridX + gx1];
        const estBg =
          (bg00 * (1 - tx) + bg10 * tx) * (1 - ty) + (bg01 * (1 - tx) + bg11 * tx) * ty;

        const gain = 1 + (255 / estBg - 1) * cleanupBlend;
        const idx = (y * sw + x) * 4;
        const nr = Math.min(255, cropData[idx] * gain);
        const ng = Math.min(255, cropData[idx + 1] * gain);
        const nb = Math.min(255, cropData[idx + 2] * gain);
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;

        // Contrast-enhanced ink channels
        const ir = Math.max(0, Math.min(255, 136 + (nr - 136) * contrastFactor - inkShift));
        const ig = Math.max(0, Math.min(255, 136 + (ng - 136) * contrastFactor - inkShift));
        const ib = Math.max(0, Math.min(255, 136 + (nb - 136) * contrastFactor - inkShift));

        if (whiteCleanup > 0 && lum >= whiteThresh) {
          cropData[idx] = 255;
          cropData[idx + 1] = 255;
          cropData[idx + 2] = 255;
        } else if (whiteCleanup > 0 && lum > whiteThresh - softBand) {
          // Smooth anti-aliased ramp from crisp ink into pure white paper
          const t = (lum - (whiteThresh - softBand)) / softBand;
          const s = t * t * (3 - 2 * t);
          cropData[idx] = Math.round(ir + (255 - ir) * s);
          cropData[idx + 1] = Math.round(ig + (255 - ig) * s);
          cropData[idx + 2] = Math.round(ib + (255 - ib) * s);
        } else {
          cropData[idx] = Math.round(ir);
          cropData[idx + 1] = Math.round(ig);
          cropData[idx + 2] = Math.round(ib);
        }
        cropData[idx + 3] = 255;
      }
    }
  }

  // 3. Resize cleaned full-resolution crop with Lanczos-3 onto centered rectangle with safe margins
  const padX = outW * 0.05;
  const padY = outH * 0.06;
  const availW = Math.max(1, outW - padX * 2);
  const availH = Math.max(1, outH - padY * 2);
  const scale = Math.min(availW / sw, availH / sh);
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const dx = Math.max(0, Math.floor((outW - dw) / 2));
  const dy = Math.max(0, Math.floor((outH - dh) / 2));

  const resized = lanczosResizeRgba(cropData, sw, sh, dw, dh, {
    backgroundColor: '#ffffff',
    linearLight: true,
  });

  for (let y = 0; y < dh && dy + y < outH; y++) {
    const srcRowStart = y * dw * 4;
    const dstRowStart = ((dy + y) * outW + dx) * 4;
    const copyBytes = Math.min(dw, outW - dx) * 4;
    out.set(resized.data.subarray(srcRowStart, srcRowStart + copyBytes), dstRowStart);
  }

  return out;
}

/**
 * Inserts JPEG COM padding right after JFIF APP0 (keeping FF D8 FF E0 JFIF intact at byte 2)
 * when an exam portal enforces a mandatory minimum byte floor above natural max-quality output.
 */
async function ensureMinimumJpegBytes(blob: Blob, minBytes: number): Promise<Blob> {
  if (blob.size >= minBytes) return blob;
  const orig = new Uint8Array(await blob.arrayBuffer());
  if (orig.length < 4 || orig[0] !== 0xff || orig[1] !== 0xd8) return blob;

  // Keep SOI + JFIF APP0 header intact before COM segments
  let insertOffset = 2;
  if (
    orig.length >= 18 &&
    orig[2] === 0xff &&
    orig[3] === 0xe0 &&
    orig[6] === 0x4a &&
    orig[7] === 0x46 &&
    orig[8] === 0x49 &&
    orig[9] === 0x46
  ) {
    const app0Len = (orig[4] << 8) | orig[5];
    insertOffset = 4 + app0Len;
  }

  let deficit = minBytes - orig.length;
  const segments: Uint8Array[] = [orig.subarray(0, insertOffset)];

  while (deficit > 0) {
    const payloadLen = Math.min(65500, deficit);
    const seg = new Uint8Array(4 + payloadLen);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    const lenField = payloadLen + 2;
    seg[2] = (lenField >> 8) & 0xff;
    seg[3] = lenField & 0xff;
    seg.fill(0x20, 4);
    segments.push(seg);
    deficit -= seg.length;
  }

  segments.push(orig.subarray(insertOffset));
  const total = segments.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const seg of segments) {
    out.set(seg, pos);
    pos += seg.length;
  }
  return new Blob([out.buffer as ArrayBuffer], { type: 'image/jpeg' });
}

export function SignatureResizer() {
  const [presetId, setPresetId] = useState<string>(SIGNATURE_PRESETS[0].id);
  const [customW, setCustomW] = useState(140);
  const [customH, setCustomH] = useState(60);
  const [customMinKb, setCustomMinKb] = useState(10);
  const [customMaxKb, setCustomMaxKb] = useState(20);

  const [source, setSource] = useState<LoadedSignature | null>(null);
  const [cropBox, setCropBox] = useState({ left: 0, top: 0, right: 1, bottom: 1 });
  const [whiteCleanup, setWhiteCleanup] = useState<number>(35);
  const [inkContrast, setInkContrast] = useState<number>(40);

  const [exporting, setExporting] = useState(false);
  const [resultInfo, setResultInfo] = useState<{
    blob: Blob;
    url: string;
    width: number;
    height: number;
    dpi: number;
    compliant: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const activePreset: SignaturePreset | null =
    presetId === 'custom' ? null : SIGNATURE_PRESETS.find((s) => s.id === presetId) || SIGNATURE_PRESETS[0];

  const targetW = activePreset ? activePreset.widthPx : Math.max(20, customW);
  const targetH = activePreset ? activePreset.heightPx : Math.max(20, customH);
  const minKb = activePreset ? activePreset.minKb : customMinKb;
  const maxKb = activePreset ? activePreset.maxKb : customMaxKb;
  const activeDpi = activePreset?.dimensionRuleNote.includes('300') ? 300 : 200;

  useEffect(() => {
    return () => {
      source?.bitmap.close();
      if (resultInfo?.url) URL.revokeObjectURL(resultInfo.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buildFinalRgba = useCallback(
    (outW: number, outH: number): Uint8ClampedArray => {
      if (!source) {
        const blank = new Uint8ClampedArray(outW * outH * 4);
        blank.fill(255);
        return blank;
      }
      return processSignatureCropToRgba(
        source.bitmap,
        source.width,
        source.height,
        cropBox,
        outW,
        outH,
        whiteCleanup,
        inkContrast
      );
    },
    [cropBox, inkContrast, source, whiteCleanup]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rgba = buildFinalRgba(targetW, targetH);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), targetW, targetH), 0, 0);
  }, [buildFinalRgba, targetH, targetW]);

  const detectSignatureArea = useCallback((bmp: ImageBitmap) => {
    const sampleScale = Math.min(1, 512 / Math.max(bmp.width, bmp.height, 1));
    const sw = Math.max(1, Math.round(bmp.width * sampleScale));
    const sh = Math.max(1, Math.round(bmp.height * sampleScale));
    const surf = createSurface(sw, sh);
    const ctx = getSurfaceContext(surf);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(bmp, 0, 0, sw, sh);
    const px = ctx.getImageData(0, 0, sw, sh).data;

    let sumLum = 0;
    for (let i = 0; i < px.length; i += 4) {
      sumLum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
    const meanLum = sumLum / (sw * sh);
    const inkThresh = Math.min(195, Math.max(105, meanLum - 38));

    let minX = sw;
    let minY = sh;
    let maxX = 0;
    let maxY = 0;
    let found = false;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4;
        const lum = 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
        if (lum < inkThresh) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (!found) {
      setCropBox({ left: 0, top: 0, right: 1, bottom: 1 });
      return;
    }

    const pad = 0.04;
    setCropBox({
      left: Math.max(0, minX / sw - pad),
      top: Math.max(0, minY / sh - pad),
      right: Math.min(1, maxX / sw + pad),
      bottom: Math.min(1, maxY / sh + pad),
    });
  }, []);

  const handleFileAccepted = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    trackEvent({ name: 'files_added', tool: 'signature-resizer', count: 1 });
    const val = await validateImageFile(file, ['jpeg', 'png', 'webp']);
    if (!val.valid) {
      setErrorMsg(val.error || 'Unsupported file.');
      return;
    }
    const decoded = await decodeImageBlob(file);
    source?.bitmap.close();
    setSource({
      file,
      bitmap: decoded.bitmap,
      width: decoded.width,
      height: decoded.height,
    });
    detectSignatureArea(decoded.bitmap);
  };

  const generateSignature = async (triggerDownload = false) => {
    if (!source || exporting) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const finalRgba = buildFinalRgba(targetW, targetH);
      const minBytes = Math.max(1024, minKb * 1024);
      const maxBytes = Math.max(minBytes, maxKb * 1024);

      const kbRes = await compressRgbaToExactKb(finalRgba, targetW, targetH, {
        targetMaxBytes: maxBytes,
        targetMinBytes: minBytes,
        outputFormat: 'jpeg',
        allowResize: false,
        backgroundColor: '#ffffff',
        flattenTransparencyToJpeg: true,
        dpi: activeDpi,
      });

      let finalBlob = kbRes.blob;
      if (finalBlob.size < minBytes && minBytes <= maxBytes) {
        const paddedTarget = Math.min(maxBytes, minBytes + 512);
        finalBlob = await ensureMinimumJpegBytes(finalBlob, paddedTarget);
      }

      if (resultInfo?.url) URL.revokeObjectURL(resultInfo.url);
      const url = URL.createObjectURL(finalBlob);
      const compliant = finalBlob.size >= minBytes && finalBlob.size <= maxBytes;

      setResultInfo({
        blob: finalBlob,
        url,
        width: targetW,
        height: targetH,
        dpi: activeDpi,
        compliant,
      });

      trackEvent({ name: 'process_success', tool: 'signature-resizer', format: 'jpeg' });
      if (triggerDownload) {
        triggerBlobDownload(finalBlob, `signature-${presetId}-${targetW}x${targetH}.jpg`);
        trackEvent({ name: 'file_download', tool: 'signature-resizer', format: 'jpeg' });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export signature.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="tool-panel space-y-4">
            <div>
              <label htmlFor="sig-preset-select" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                Examination / application preset
              </label>
              <select
                id="sig-preset-select"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                className="tool-select"
                data-testid="sig-preset-select"
              >
                {SIGNATURE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.examName} ({p.widthPx}×{p.heightPx}px · {p.minKb}–{p.maxKb} KB)
                  </option>
                ))}
                <option value="custom">Custom pixel dimensions &amp; KB limit</option>
              </select>
            </div>

            {activePreset ? (
              <div
                className="rounded-lg p-3.5 text-xs space-y-2 border"
                style={{ background: '#ffffff', borderColor: 'rgba(11, 12, 14, 0.1)', color: 'var(--ink)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">{activePreset.examName}</strong>
                  <span style={{ color: 'var(--muted)' }}>Verified {activePreset.lastVerifiedDate}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Dimensions:</span>{' '}
                    <strong className="font-mono">
                      {activePreset.widthPx}×{activePreset.heightPx} px
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>KB limits:</span>{' '}
                    <strong className="font-mono" style={{ color: 'var(--accent)' }}>
                      {activePreset.minKb} KB – {activePreset.maxKb} KB
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Accepted:</span>{' '}
                    <strong>{activePreset.acceptedFormats.join(' / ')}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Print DPI:</span> <strong>{activeDpi} DPI</strong>
                  </div>
                </div>
                <p className="m-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {activePreset.dimensionRuleNote}. {activePreset.inkRuleNote}
                </p>
                <div className="pt-1 border-t border-black/10">
                  <a
                    href={activePreset.officialSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Official portal: {activePreset.officialSourceName}
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="sig-w" className="text-xs block mb-1">
                    Width (px)
                  </label>
                  <input
                    id="sig-w"
                    type="number"
                    min={20}
                    max={4000}
                    value={customW}
                    onChange={(e) => setCustomW(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="sig-h" className="text-xs block mb-1">
                    Height (px)
                  </label>
                  <input
                    id="sig-h"
                    type="number"
                    min={20}
                    max={4000}
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="sig-minkb" className="text-xs block mb-1">
                    Min KB
                  </label>
                  <input
                    id="sig-minkb"
                    type="number"
                    min={1}
                    max={5000}
                    value={customMinKb}
                    onChange={(e) => setCustomMinKb(Number(e.target.value))}
                    className="tool-input font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="sig-maxkb" className="text-xs block mb-1">
                    Max KB
                  </label>
                  <input
                    id="sig-maxkb"
                    type="number"
                    min={2}
                    max={5000}
                    value={customMaxKb}
                    onChange={(e) => setCustomMaxKb(Number(e.target.value))}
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
            formatHint="Upload signature photograph (black/blue ink on paper)"
            onFilesAccepted={(files) => void handleFileAccepted(files)}
          />

          {source && (
            <div className="tool-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium" style={{ color: 'var(--ink)' }}>
                  Adaptive shadow cleanup &amp; crop
                </span>
                <button
                  type="button"
                  onClick={() => detectSignatureArea(source.bitmap)}
                  className="tool-btn tool-btn--secondary tool-btn--sm"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Auto-detect ink area
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sig-white">White background cleanup</label>
                    <span className="font-mono">{whiteCleanup}%</span>
                  </div>
                  <input
                    id="sig-white"
                    type="range"
                    min={0}
                    max={95}
                    value={whiteCleanup}
                    onChange={(e) => setWhiteCleanup(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sig-contrast">Ink visibility &amp; contrast</label>
                    <span className="font-mono">{inkContrast}%</span>
                  </div>
                  <input
                    id="sig-contrast"
                    type="range"
                    min={0}
                    max={100}
                    value={inkContrast}
                    onChange={(e) => setInkContrast(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label htmlFor="crop-l" className="block mb-1" style={{ color: 'var(--muted)' }}>
                    Trim Left ({Math.round(cropBox.left * 100)}%)
                  </label>
                  <input
                    id="crop-l"
                    type="range"
                    min={0}
                    max={45}
                    value={Math.round(cropBox.left * 100)}
                    onChange={(e) => setCropBox((c) => ({ ...c, left: Number(e.target.value) / 100 }))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label htmlFor="crop-r" className="block mb-1" style={{ color: 'var(--muted)' }}>
                    Trim Right ({Math.round((1 - cropBox.right) * 100)}%)
                  </label>
                  <input
                    id="crop-r"
                    type="range"
                    min={0}
                    max={45}
                    value={Math.round((1 - cropBox.right) * 100)}
                    onChange={(e) => setCropBox((c) => ({ ...c, right: 1 - Number(e.target.value) / 100 }))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label htmlFor="crop-t" className="block mb-1" style={{ color: 'var(--muted)' }}>
                    Trim Top ({Math.round(cropBox.top * 100)}%)
                  </label>
                  <input
                    id="crop-t"
                    type="range"
                    min={0}
                    max={45}
                    value={Math.round(cropBox.top * 100)}
                    onChange={(e) => setCropBox((c) => ({ ...c, top: Number(e.target.value) / 100 }))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label htmlFor="crop-b" className="block mb-1" style={{ color: 'var(--muted)' }}>
                    Trim Bottom ({Math.round((1 - cropBox.bottom) * 100)}%)
                  </label>
                  <input
                    id="crop-b"
                    type="range"
                    min={0}
                    max={45}
                    value={Math.round((1 - cropBox.bottom) * 100)}
                    onChange={(e) => setCropBox((c) => ({ ...c, bottom: 1 - Number(e.target.value) / 100 }))}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 tool-panel space-y-4">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
            <span>
              Output preview ({targetW}×{targetH} px · {activeDpi} DPI)
            </span>
            <span>
              Target band: {minKb}–{maxKb} KB JPG
            </span>
          </div>

          <div className="bg-white rounded-lg p-4 flex items-center justify-center border border-black/15 min-h-[160px]">
            <canvas
              ref={previewCanvasRef}
              className="max-w-full border border-neutral-200"
              style={{ maxHeight: '240px', width: 'auto', height: 'auto', imageRendering: 'auto' }}
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm text-red-700 m-0">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!source || exporting}
              onClick={() => void generateSignature(false)}
              className="tool-btn tool-btn--secondary flex-1"
              data-testid="sig-check-btn"
            >
              {exporting ? 'Calculating...' : 'Calculate exact KB'}
            </button>
            <button
              type="button"
              disabled={!source || exporting}
              onClick={() => void generateSignature(true)}
              className="tool-btn tool-btn--primary flex-1"
              data-testid="sig-download-btn"
            >
              <Download size={16} aria-hidden="true" />
              {exporting ? 'Exporting...' : 'Download JPG'}
            </button>
          </div>

          {resultInfo && (
            <div
              className={`p-3.5 rounded-lg text-sm space-y-1.5 ${resultInfo.compliant ? 'tool-alert-success' : 'tool-alert-warn'}`}
              data-testid="sig-result-card"
            >
              <div className="flex items-center gap-2 font-medium">
                {resultInfo.compliant ? (
                  <CheckCircle2 size={17} style={{ color: 'var(--accent)' }} />
                ) : (
                  <AlertTriangle size={17} className="text-amber-700" />
                )}
                <span>
                  {resultInfo.compliant
                    ? 'Passes dimensions and KB requirements'
                    : 'Generated file is outside strict KB limits'}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-mono" style={{ color: 'var(--muted)' }}>
                <span>
                  Size: <strong style={{ color: 'var(--ink)' }}>{formatBytes(resultInfo.blob.size)}</strong>
                </span>
                <span>
                  Dimensions: <strong style={{ color: 'var(--ink)' }}>{resultInfo.width}×{resultInfo.height} px</strong> ({resultInfo.dpi} DPI)
                </span>
                <span>
                  Rule: {minKb}–{maxKb} KB JPG
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
