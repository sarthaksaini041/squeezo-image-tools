'use client';

import { Select } from '@/components/ui';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Sparkles, ExternalLink, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SIGNATURE_PRESETS, type SignaturePreset } from '@/data/signature-presets';
import {
  compressRgbaToExactKb,
  createSurface,
  decodeImageBlob,
  getSurfaceContext,
  lanczosResizeRgba,
  triggerBlobDownload,
  validateImageFile,
} from '@/lib/image-engine';
import type { DetectedFormat } from '@/lib/image-engine/types';
import { processSignatureCropToRgba } from '@/lib/image-engine/signature-process';
import { gateSignaturePixelIssues, signatureByteRange, signatureFileIssues } from '@/lib/image-engine/signature-check';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

interface LoadedSignature {
  file: File;
  format: DetectedFormat;
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

export function SignatureResizer() {
  const [presetId, setPresetId] = useState<string>(SIGNATURE_PRESETS[0].id);
  const [presetDimensions, setPresetDimensions] = useState<Record<string, { width: number; height: number }>>({});
  const [customW, setCustomW] = useState(140);
  const [customH, setCustomH] = useState(60);
  const [customMinKb, setCustomMinKb] = useState(10);
  const [customMaxKb, setCustomMaxKb] = useState(20);

  const [source, setSource] = useState<LoadedSignature | null>(null);
  const [cropBox, setCropBox] = useState({ left: 0, top: 0, right: 1, bottom: 1 });
  const [whiteCleanup, setWhiteCleanup] = useState<number>(35);
  const [inkContrast, setInkContrast] = useState<number>(40);

  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(false);
  const mounted = useRef(false);
  const readId = useRef(0);
  const readingRef = useRef(false);
  const exportingRef = useRef(false);
  const [resultInfo, setResultInfo] = useState<{
    blob: Blob;
    key: string;
    width: number;
    height: number;
    issues: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const activePreset: SignaturePreset | null =
    presetId === 'custom' ? null : SIGNATURE_PRESETS.find((s) => s.id === presetId) || SIGNATURE_PRESETS[0];

  const validDimension = (v: number) => Number.isInteger(v) && v >= 20 && v <= 4000;
  const sscStarter = activePreset?.id === 'ssc-signature';
  const neetStarter = activePreset?.id === 'nta-neet-signature';
  const cuetStarter = activePreset?.id === 'nta-cuet-signature';
  const gate2027 = activePreset?.id === 'gate-signature';
  const editable = sscStarter || neetStarter || cuetStarter || gate2027;
  const editorWidth = presetDimensions[presetId]?.width ?? activePreset?.widthPx ?? customW;
  const editorHeight = presetDimensions[presetId]?.height ?? activePreset?.heightPx ?? customH;
  const targetW = validDimension(editorWidth) ? editorWidth : 140;
  const targetH = validDimension(editorHeight) ? editorHeight : 60;
  const minKb = activePreset ? activePreset.minKb : customMinKb;
  const maxKb = activePreset ? activePreset.maxKb : customMaxKb;
  const activeDpi = sscStarter || activePreset?.dimensionRuleNote.includes('300') ? 300 : 200;

  const ruleRange = signatureByteRange(minKb, maxKb, Boolean(activePreset));
  const validSettings = activePreset ? (!editable || (validDimension(editorWidth) && validDimension(editorHeight))) : (
    validDimension(customW) && validDimension(customH) &&
    Number.isFinite(minKb) && Number.isFinite(maxKb) && minKb >= 1 && maxKb >= minKb && maxKb <= 5000 &&
    ruleRange.minBytes <= ruleRange.maxBytes
  );
  const gateTargetIssues = gate2027 && validSettings ? gateSignaturePixelIssues(targetW, targetH) : [];
  const inputIssues = source && validSettings ? [
    ...signatureFileIssues(source.format, source.file.size, ruleRange),
    ...(gate2027 ? gateSignaturePixelIssues(source.width, source.height) : []),
  ] : [];
  const settingsKey = JSON.stringify([presetId, targetW, targetH, minKb, maxKb, cropBox, whiteCleanup, inkContrast]);
  const result = validSettings && resultInfo?.key === settingsKey ? resultInfo : null;
  const byteText = (bytes: number) => bytes.toLocaleString('en-US');

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => () => source?.bitmap.close(), [source]);
  useEffect(() => setResultInfo(null), [settingsKey, source]);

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

  const handleFileAccepted = async (files: File[], formats: DetectedFormat[]) => {
    const file = files[0];
    const detected = formats[0];
    if (!file || !detected || exportingRef.current) return;
    const currentRead = ++readId.current;
    readingRef.current = true;
    let pendingBitmap: ImageBitmap | null = null;
    setSource(null);
    setResultInfo(null);
    setErrorMsg(null);
    setLoading(true);
    try {
      const decoded = await decodeImageBlob(file);
      pendingBitmap = decoded.bitmap;
      if (!mounted.current || readId.current !== currentRead) return;
      detectSignatureArea(decoded.bitmap);
      setSource({ file, format: detected, bitmap: decoded.bitmap, width: decoded.width, height: decoded.height });
      pendingBitmap = null;
      trackEvent({ name: 'files_added', tool: 'signature-resizer', count: 1 });
    } catch {
      if (mounted.current && readId.current === currentRead) setErrorMsg('This image could not be read. Try a complete JPG, PNG or WebP file.');
    } finally {
      pendingBitmap?.close();
      if (readId.current === currentRead) {
        readingRef.current = false;
        if (mounted.current) setLoading(false);
      }
    }
  };

  const saveSignature = (blob: Blob, width: number, height: number, failed: boolean) => {
    triggerBlobDownload(blob, `signature-${presetId}-${width}x${height}${failed ? '-unchecked' : ''}.jpg`);
    trackEvent({ name: 'file_download', tool: 'signature-resizer', format: 'jpeg' });
  };

  const generateSignature = async (triggerDownload = false) => {
    if (!source || exportingRef.current || readingRef.current || !validSettings) return;
    if (result && triggerDownload && result.issues.length === 0) {
      saveSignature(result.blob, result.width, result.height, false);
      return;
    }
    exportingRef.current = true;
    setExporting(true);
    setErrorMsg(null);
    setResultInfo(null);
    try {
      const finalRgba = buildFinalRgba(targetW, targetH);
      const { minBytes, maxBytes } = ruleRange;
      const kbRes = await compressRgbaToExactKb(finalRgba, targetW, targetH, {
        targetMaxBytes: maxBytes,
        targetMinBytes: minBytes,
        outputFormat: 'jpeg',
        allowResize: false,
        allowAggressiveCompression: true,
        backgroundColor: '#ffffff',
        flattenTransparencyToJpeg: true,
        dpi: activeDpi,
      });
      if (!mounted.current) return;
      const finalBlob = kbRes.blob;
      const signature = await validateImageFile(finalBlob, ['jpeg']);
      if (!signature.valid) throw new Error('The generated image could not be verified as a JPG.');
      const decoded = await decodeImageBlob(finalBlob);
      const { width, height } = decoded;
      decoded.bitmap.close();
      if (!mounted.current) return;
      const issues = signatureFileIssues(signature.format, finalBlob.size, ruleRange);
      if (gate2027) issues.push(...gateSignaturePixelIssues(width, height));
      if (width !== targetW || height !== targetH) issues.push('Export pixels do not match the selected editing dimensions.');
      setResultInfo({ blob: finalBlob, key: settingsKey, width, height, issues });
      trackEvent({ name: 'process_success', tool: 'signature-resizer', format: 'jpeg' });
      if (triggerDownload && issues.length === 0) saveSignature(finalBlob, width, height, false);
    } catch (err) {
      if (mounted.current) setErrorMsg(err instanceof Error ? err.message : 'Failed to export signature.');
    } finally {
      exportingRef.current = false;
      if (mounted.current) setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="tool-grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <fieldset disabled={exporting || loading} className="lg:col-span-6 min-w-0 space-y-4">
          <div className="tool-panel space-y-4">
            <div>
              <label htmlFor="sig-preset-select" className="text-sm font-medium block mb-1.5" style={{ color: 'var(--ink)' }}>
                Examination / application preset
              </label>
              <Select
                id="sig-preset-select"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
                data-testid="sig-preset-select"
              >
                {SIGNATURE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.examName}
                  </option>
                ))}
                <option value="custom">Custom pixel dimensions &amp; KB limit</option>
              </Select>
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
                <div className="tool-grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span style={{ color: 'var(--muted)' }}>{activePreset.dimensionIsEditorDefaultOnly ? 'Editor output:' : 'Export dimensions:'}</span>{' '}
                    <strong className="font-mono">
                      {targetW}×{targetH} px
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>{sscStarter ? 'CGL 2026 example:' : 'KB limits:'}</span>{' '}
                    <strong className="font-mono" style={{ color: 'var(--accent-text)' }}>
                      {activePreset.minKb} KB – {activePreset.maxKb} KB
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Accepted:</span>{' '}
                    <strong>{activePreset.acceptedFormats.join(' / ')}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>{editable ? 'Editor export DPI:' : 'Export DPI:'}</span> <strong>{activeDpi} DPI</strong>
                  </div>
                </div>
                {activePreset.dimensionIsEditorDefaultOnly && (
                  <p className="m-0" style={{ color: 'var(--muted)' }}>
                    {sscStarter ? '709 × 236 px is an editable starting size, not an SSC upload rule.'
                      : neetStarter ? 'NEET UG 2026 does not specify signature pixel dimensions. These are editable Squeezo defaults.'
                        : cuetStarter ? '350 × 150 px is an editable Squeezo starting size, not a CUET upload rule.'
                        : 'The export dimensions are an editor default, not an NTA upload rule.'}
                  </p>
                )}
                {editable && (
                  <div className="tool-grid grid-cols-2 gap-2">
                    {([
                      ['width', 'Editor width (px)', editorWidth],
                      ['height', 'Editor height (px)', editorHeight],
                    ] as const).map(([axis, label, value]) => (
                      <label key={axis} className="min-w-0 grid gap-1">
                        {label}
                        <input type="number" inputMode="numeric" min={20} max={4000} step={1} value={Number.isFinite(value) ? value : ''}
                          className="tool-input min-w-0"
                          onChange={(e) => {
                            const next = e.currentTarget.valueAsNumber;
                            setPresetDimensions((all) => ({
                              ...all,
                              [presetId]: { width: editorWidth, height: editorHeight, [axis]: next },
                            }));
                          }} />
                      </label>
                    ))}
                  </div>
                )}
                {gate2027 && validSettings && (gateTargetIssues.length ? (
                  <ul className="m-0 pl-5 text-amber-800" aria-live="polite" data-testid="sig-gate-dimension-issues">
                    {gateTargetIssues.map((issue) => <li key={issue}>{issue}</li>)}
                  </ul>
                ) : (
                  <p className="m-0" data-testid="sig-gate-dimensions-ok">Selected pixels and ratio match GATE 2027.</p>
                ))}
                <details className="border-t border-black/10">
                  <summary className="py-2 cursor-pointer">Photo and ink requirements</summary>
                  <p className="m-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {activePreset.dimensionRuleNote}. {activePreset.inkRuleNote}
                  </p>
                  <div className="pt-1 border-t border-black/10">
                    <a
                      href={activePreset.officialSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      Official source: {activePreset.officialSourceName}
                      <ExternalLink size={12} />
                    </a>
                    {activePreset.supplementarySource && <a href={activePreset.supplementarySource.url} target="_blank" rel="noopener noreferrer" className="block underline">{activePreset.supplementarySource.name}</a>}
                    {sscStarter && <a href="https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf#page=71" target="_blank" rel="noopener noreferrer" className="block underline">Annexure IV walk-through (page 71)</a>}
                  </div>
                </details>
              </div>
            ) : (
              <div className="tool-grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                    step="any"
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
                    min={1}
                    max={5000}
                    step="any"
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
            formatHint="JPG, PNG or WebP signature photo"
            disabled={exporting || loading}
            onFilesAccepted={(files, formats) => void handleFileAccepted(files, formats)}
          />

          {loading && <p role="status" className="text-sm">Reading the image on this device…</p>}
          {source && (
            <div className="tool-panel space-y-2 text-sm" data-testid="sig-input-check" aria-live="polite">
              <h2 className="m-0 text-base font-semibold">Original file check</h2>
              <p className="m-0 break-all">{source.file.name}</p>
              <p className="m-0" data-testid="sig-input-facts">
                {source.format === 'jpeg' ? 'JPG' : source.format.toUpperCase()} · {byteText(source.file.size)} bytes · {source.width} × {source.height} px
              </p>
              {validSettings && (inputIssues.length ? (
                <ul className="m-0 pl-5 text-amber-800" data-testid="sig-input-issues">
                  {inputIssues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              ) : (
                <p className="m-0">{gate2027 ? 'Matches the JPG, byte range and displayed pixel checks.' : 'Matches the selected file type and byte range.'}</p>
              ))}
              <p className="m-0 text-xs" style={{ color: 'var(--muted)' }}>{gate2027 ? 'Pixel checks use the image as displayed; check ink, signature coverage and legibility yourself. Nothing is uploaded.' : 'Pixels are reported for reference. Check legibility and any other requirements in your application instructions. Nothing is uploaded.'}</p>
            </div>
          )}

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

              <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-4">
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

              <div className="tool-grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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
        </fieldset>

        <div className="lg:col-span-6 min-w-0 tool-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
            <span>
              Output preview ({targetW}×{targetH} px)
            </span>
            <span>
              {validSettings ? `${byteText(ruleRange.minBytes)}–${byteText(ruleRange.maxBytes)} bytes` : 'Check custom settings'}
            </span>
          </div>

          <div className="bg-white rounded-lg p-4 flex items-center justify-center border border-black/15 min-h-[160px]">
            <canvas
              ref={previewCanvasRef}
              className="max-w-full border border-neutral-200"
              style={{ maxHeight: '240px', width: 'auto', height: 'auto', imageRendering: 'auto' }}
            />
          </div>

          {!validSettings && (
            <p role="alert" className="text-sm text-red-700 m-0">Use whole dimensions from 20–4,000 px and a range from 1–5,000 KB that includes at least one whole byte.</p>
          )}
          {errorMsg && (
            <p role="alert" className="text-sm text-red-700 m-0">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!source || exporting || loading || !validSettings}
              onClick={() => void generateSignature(false)}
              className="tool-btn tool-btn--secondary flex-1"
              data-testid="sig-check-btn"
            >
              {exporting ? 'Checking…' : 'Check result'}
            </button>
            <button
              type="button"
              disabled={!source || exporting || loading || !validSettings}
              onClick={() => void generateSignature(true)}
              className="tool-btn tool-btn--primary flex-1"
              data-testid="sig-download-btn"
            >
              <Download size={16} aria-hidden="true" />
              {exporting ? 'Exporting…' : 'Download JPG'}
            </button>
          </div>

          {result && (
            <div
              aria-live="polite"
              className={`p-3.5 rounded-lg text-sm space-y-1.5 ${result.issues.length === 0 ? 'tool-alert-success' : 'tool-alert-warn'}`}
              data-testid="sig-result-card"
            >
              <div className="flex items-center gap-2 font-medium">
                {result.issues.length === 0 ? (
                  <CheckCircle2 size={17} className="shrink-0" aria-hidden="true" style={{ color: 'var(--accent-text)' }} />
                ) : (
                  <AlertTriangle size={17} className="shrink-0 text-amber-700" aria-hidden="true" />
                )}
                <span>{result.issues.length === 0 ? 'JPG matches the selected file checks' : 'Not ready for this upload'}</span>
              </div>
              <p className="m-0" data-testid="sig-output-facts">JPG · {byteText(result.blob.size)} bytes · {result.width} × {result.height} px</p>
              {result.issues.length > 0 && (
                <>
                  <ul className="pl-5 m-0">
                    {result.issues.map((issue) => <li key={issue}>{issue}</li>)}
                  </ul>
                  <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm whitespace-normal"
                    onClick={() => saveSignature(result.blob, result.width, result.height, true)}>
                    Download anyway (not ready for upload)
                  </button>
                </>
              )}
              <p className="m-0 text-xs">Make sure the signature is legible and follow the official portal instructions.</p>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
