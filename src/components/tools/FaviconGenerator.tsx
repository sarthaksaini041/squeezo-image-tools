'use client';

import { Checkbox } from '@/components/ui';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Copy, Check } from 'lucide-react';
import {
  bitmapToImageData,
  createSurface,
  decodeImageBlob,
  downloadFilesAsZip,
  encodePngsToIco,
  encodeSurface,
  getSurfaceContext,
  lanczosResizeRgba,
  optimizePngRgba,
  sanitizeSvgText,
  validateImageFile,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { getFaviconInstallation } from '@/lib/favicon-install';
import { DropZone } from './shared/DropZone';

// Keep the editable draft intact so IME composition is never cut mid-character.
function displayMonogram(draft: string) {
  const invalid = (reason: string) => ({ text: '', pair: false, reason });
  if (draft.length > 128) return invalid('Entry is too long. Enter just your initials or symbols.');
  const input = (draft || 'B').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD');
  if (typeof Intl.Segmenter !== 'function') {
    if (/^[\x20-\x7E]+$/.test(input)) return { text: input.slice(0, 2), pair: input.length > 1, reason: '' };
    if (Array.from(input).length === 1) return { text: input, pair: false, reason: '' };
    return invalid('This browser cannot safely split these characters. Use one symbol, two basic Latin initials, or a newer browser.');
  }
  const parts: string[] = [];
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(input)) {
    parts.push(segment);
    if (parts.length === 2) break;
  }
  return { text: parts.join(''), pair: parts.length === 2, reason: '' };
}

function xmlText(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface LoadedLogo {
  bitmap: ImageBitmap;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  svgText?: string;
}

function paddedIconBox(size: number, paddingPct: number) {
  return Math.max(2, Math.round(size * (1 - (paddingPct / 100) * 2)));
}

function monogramFontSize(box: number, pair: boolean) {
  return Math.round(box * (pair ? 0.56 : 0.7));
}

export function FaviconGenerator() {
  const [sourceMode, setSourceMode] = useState<'logo' | 'text'>('text');
  const [logo, setLogo] = useState<LoadedLogo | null>(null);
  const [logoName, setLogoName] = useState<string>('');
  const [logoFitMode, setLogoFitMode] = useState<'contain' | 'cover'>('contain');

  const [siteName, setSiteName] = useState('Squeezo');
  const [monogram, setMonogram] = useState('B');
  const monogramIssue = sourceMode === 'text' ? displayMonogram(monogram).reason : '';
  const [textColor, setTextColor] = useState('#ffffff');
  const [bgColor, setBgColor] = useState('#15171c');
  const [transparentBg, setTransparentBg] = useState(false);
  const [paddingPct, setPaddingPct] = useState(12);
  const [radiusPct, setRadiusPct] = useState(20);

  const [exporting, setExporting] = useState(false);
  const [installPath, setInstallPath] = useState('');
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);
  const [manualSnippet, setManualSnippet] = useState<string | null>(null);
  const [previewUrls, setPreviewUrls] = useState<{ s32: string; s180: string }>({ s32: '', s180: '' });
  const [generatedList, setGeneratedList] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const installation = getFaviconInstallation(installPath);
  const copied = installation !== null && copiedSnippet === installation.html;

  useEffect(() => {
    if (copiedSnippet === null) return;
    const timeout = setTimeout(() => setCopiedSnippet(null), 1800);
    return () => clearTimeout(timeout);
  }, [copiedSnippet]);

  useEffect(() => {
    return () => {
      logo?.bitmap.close();
    };
  }, [logo]);

  const drawIconAtSize = useCallback(
    (size: number, extraSafeZonePct = 0, forceOpaqueBg?: string): HTMLCanvasElement | OffscreenCanvas => {
      const surf = createSurface(size, size);
      const ctx = getSurfaceContext(surf);
      ctx.clearRect(0, 0, size, size);

      const radiusPx = ((forceOpaqueBg ? 0 : radiusPct) / 100) * size;
      ctx.save();
      if (radiusPx > 0) {
        ctx.beginPath();
        ctx.roundRect(0, 0, size, size, radiusPx);
        ctx.clip();
      }

      if (forceOpaqueBg || !transparentBg) {
        ctx.fillStyle = forceOpaqueBg || bgColor;
        ctx.fillRect(0, 0, size, size);
      }

      const box = paddedIconBox(size, paddingPct + extraSafeZonePct);
      const offset = Math.round((size - box) / 2);

      if (sourceMode === 'logo' && logo) {
        let sx = 0;
        let sy = 0;
        let sw = logo.width;
        let sh = logo.height;
        let dw = box;
        let dh = box;
        let dx = offset;
        let dy = offset;

        if (logoFitMode === 'cover') {
          const side = Math.min(logo.width, logo.height);
          sx = (logo.width - side) / 2;
          sy = (logo.height - side) / 2;
          sw = side;
          sh = side;
        } else {
          // Contain preserves wide horizontal or tall logos without slicing off brand mark edges
          const aspect = logo.width / logo.height;
          if (aspect >= 1) {
            dh = Math.max(1, Math.round(box / aspect));
            dy = Math.round((size - dh) / 2);
          } else {
            dw = Math.max(1, Math.round(box * aspect));
            dx = Math.round((size - dw) / 2);
          }
        }

        const resized = lanczosResizeRgba(logo.rgba, logo.width, logo.height, dw, dh, {
          srcX: sx,
          srcY: sy,
          srcWidth: sw,
          srcHeight: sh,
          linearLight: true,
        });
        const iconTile = createSurface(dw, dh);
        getSurfaceContext(iconTile).putImageData(
          new ImageData(new Uint8ClampedArray(resized.data), dw, dh),
          0,
          0
        );
        ctx.drawImage(iconTile, dx, dy, dw, dh);
      } else {
        const { text: cleanText, pair } = displayMonogram(monogram);
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${monogramFontSize(box, pair)}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(cleanText, size / 2, size / 2 + size * 0.03);
      }
      ctx.restore();
      return surf;
    },
    [bgColor, logo, logoFitMode, monogram, paddingPct, radiusPct, sourceMode, textColor, transparentBg]
  );

  useEffect(() => {
    const c = previewRef.current;
    if (!c) return;
    c.width = 180;
    c.height = 180;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const drawn = drawIconAtSize(180);
    ctx.clearRect(0, 0, 180, 180);
    ctx.drawImage(drawn as HTMLCanvasElement, 0, 0);

    let cancelled = false;
    void encodeSurface(drawIconAtSize(32), 'image/png').then((blob) => {
      if (cancelled) return;
      const u = URL.createObjectURL(blob);
      setPreviewUrls((prev) => {
        if (prev.s32) URL.revokeObjectURL(prev.s32);
        return { ...prev, s32: u };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [drawIconAtSize]);

  const handleLogoUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setErrorMsg(null);
    trackEvent({ name: 'files_added', tool: 'favicon-generator', count: 1 });
    try {
      const val = await validateImageFile(file, ['png', 'jpeg', 'webp', 'svg']);
      if (!val.valid) {
        setErrorMsg(val.error || 'Invalid logo file.');
        return;
      }

      let safeSvg: string | undefined;
      if (val.format === 'svg') {
        const sanitized = sanitizeSvgText(await file.text());
        if (!sanitized.safe) {
          setErrorMsg(sanitized.reason || 'Unsafe SVG rejected.');
          return;
        }
        safeSvg = sanitized.cleaned;
      }

      const decoded = await decodeImageBlob(file);
      const srcImg = bitmapToImageData(decoded.bitmap);
      logo?.bitmap.close();
      setLogo({
        bitmap: decoded.bitmap,
        rgba: srcImg.data,
        width: decoded.width,
        height: decoded.height,
        svgText: safeSvg,
      });
      setLogoName(file.name);
      setSourceMode('logo');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not decode logo.');
    }
  };

  const buildSvgString = async (pngDataBlob: Blob): Promise<string> => {
    const rx = Math.round((radiusPct / 100) * 128);
    const bgRect = transparentBg ? '' : `<rect width="128" height="128" rx="${rx}" fill="${bgColor}"/>`;

    if (sourceMode === 'text') {
      const rx64 = Math.round((radiusPct / 100) * 64);
      const bg64 = transparentBg ? '' : `<rect width="64" height="64" rx="${rx64}" fill="${bgColor}"/>`;
      const { text, pair } = displayMonogram(monogram);
      const escText = xmlText(text);
      const fontSize = monogramFontSize(paddedIconBox(64, paddingPct), pair);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${bg64}<text x="32" y="34" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,sans-serif" font-weight="600" font-size="${fontSize}" fill="${textColor}">${escText}</text></svg>`;
    }

    // Preserve real uploaded vector SVG artwork cleanly rather than embedding rasterized base64 PNG
    if (sourceMode === 'logo' && logo?.svgText) {
      const innerSize = Math.max(8, Math.round(128 * (1 - (paddingPct * 2) / 100)));
      const innerOffset = Math.round((128 - innerSize) / 2);
      const vbMatch = logo.svgText.match(/viewBox=["']([^"']+)["']/i);
      const innerMatch = logo.svgText.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
      if (innerMatch) {
        const vb = vbMatch ? vbMatch[1] : `0 0 ${logo.width} ${logo.height}`;
        const preserve = logoFitMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet';
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${bgRect}<svg x="${innerOffset}" y="${innerOffset}" width="${innerSize}" height="${innerSize}" viewBox="${vb}" preserveAspectRatio="${preserve}">${innerMatch[1]}</svg></svg>`;
      }
    }

    const bytes = new Uint8Array(await pngDataBlob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><image href="data:image/png;base64,${b64}" width="128" height="128"/></svg>`;
  };

  const renderOptimizedPng = async (size: number, extraSafeZonePct = 0, forceOpaqueBg?: string): Promise<Blob> => {
    const surf = drawIconAtSize(size, extraSafeZonePct, forceOpaqueBg);
    const data = getSurfaceContext(surf).getImageData(0, 0, size, size).data;
    const res = await optimizePngRgba(data, size, size, { mode: 'lossless' });
    return res.blob;
  };

  const generateZipBundle = async () => {
    if (exporting || !installation || monogramIssue) return;
    if (sourceMode === 'logo' && !logo) {
      setErrorMsg('Upload a logo image or switch to Text Icon mode.');
      return;
    }
    setExporting(true);
    setErrorMsg(null);
    try {
      const [png16, png32, png48, png128, png180, png192, png512, pngMaskable512] = await Promise.all([
        renderOptimizedPng(16),
        renderOptimizedPng(32),
        renderOptimizedPng(48),
        renderOptimizedPng(128),
        renderOptimizedPng(180, 0, transparentBg ? '#ffffff' : bgColor),
        renderOptimizedPng(192),
        renderOptimizedPng(512),
        renderOptimizedPng(512, 12, transparentBg ? '#ffffff' : bgColor),
      ]);

      const icoBytes = encodePngsToIco([
        { width: 16, height: 16, pngBytes: new Uint8Array(await png16.arrayBuffer()) },
        { width: 32, height: 32, pngBytes: new Uint8Array(await png32.arrayBuffer()) },
        { width: 48, height: 48, pngBytes: new Uint8Array(await png48.arrayBuffer()) },
      ]);
      const icoBlob = new Blob([icoBytes.buffer as ArrayBuffer], { type: 'image/x-icon' });

      const svgText = await buildSvgString(png128);
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml' });

      const manifestObj = {
        name: siteName.trim() || 'Website',
        short_name: siteName.trim() || 'Website',
        icons: installation.manifestIcons,
        theme_color: bgColor,
        background_color: bgColor,
        display: 'standalone',
      };
      const manifestBlob = new Blob([JSON.stringify(manifestObj, null, 2)], {
        type: 'application/manifest+json',
      });

      const entries = [
        { filename: 'favicon.ico', blob: icoBlob },
        { filename: 'favicon-16x16.png', blob: png16 },
        { filename: 'favicon-32x32.png', blob: png32 },
        { filename: 'favicon-48x48.png', blob: png48 },
        { filename: 'favicon.svg', blob: svgBlob },
        { filename: 'apple-touch-icon.png', blob: png180 },
        { filename: 'android-chrome-192x192.png', blob: png192 },
        { filename: 'android-chrome-512x512.png', blob: png512 },
        { filename: 'android-chrome-maskable-512x512.png', blob: pngMaskable512 },
        { filename: 'site.webmanifest', blob: manifestBlob },
      ];

      await downloadFilesAsZip(entries, 'squeezo-favicons.zip');
      setGeneratedList(entries.map((e) => e.filename));
      trackEvent({ name: 'process_success', tool: 'favicon-generator', format: 'zip', count: entries.length });
      trackEvent({ name: 'zip_download', tool: 'favicon-generator', count: entries.length });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Favicon generation failed.');
    } finally {
      setExporting(false);
    }
  };

  const copyHtml = async () => {
    if (!installation) return;
    try {
      await navigator.clipboard.writeText(installation.html);
      setManualSnippet(null);
      setCopiedSnippet(installation.html);
    } catch {
      setCopiedSnippet(null);
      setManualSnippet(installation.html);
    }
  };

  return (
    <div className="space-y-6">
      <div className="tool-grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSourceMode('logo')}
              className={`tool-chip ${sourceMode === 'logo' ? 'is-active' : ''}`}
              data-testid="favicon-mode-logo"
            >
              Upload Logo
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('text')}
              className={`tool-chip ${sourceMode === 'text' ? 'is-active' : ''}`}
              data-testid="favicon-mode-text"
            >
              Text Monogram Icon
            </button>
          </div>

          {sourceMode === 'logo' ? (
            <div className="space-y-3">
              <DropZone
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
                multiple={false}
                allowedFormats={['png', 'jpeg', 'webp', 'svg']}
                formatHint="PNG, SVG, JPG, or WebP logo"
                onFilesAccepted={(files) => void handleLogoUpload(files)}
              />
              {logo && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span style={{ color: 'var(--accent-text)' }}>
                    Loaded logo: {logoName} ({logo.width}×{logo.height}px{logo.svgText ? ' · Vector SVG preserved' : ''})
                  </span>
                  <div className="flex items-center gap-1.5" role="group" aria-label="Logo framing">
                    <button
                      type="button"
                      onClick={() => setLogoFitMode('contain')}
                      className={`tool-chip text-xs ${logoFitMode === 'contain' ? 'is-active' : ''}`}
                      data-testid="favicon-fit-contain"
                    >
                      Fit whole logo
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogoFitMode('cover')}
                      className={`tool-chip text-xs ${logoFitMode === 'cover' ? 'is-active' : ''}`}
                      data-testid="favicon-fit-cover"
                    >
                      Square crop
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="tool-panel tool-grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="fav-chars" className="text-sm font-medium block mb-1.5">
                  Monogram
                </label>
                <input
                  id="fav-chars"
                  type="text"
                  aria-describedby="fav-monogram-help"
                  aria-invalid={Boolean(monogramIssue)}
                  value={monogram}
                  onChange={(e) => setMonogram(e.target.value)}
                  className="tool-input font-mono"
                  data-testid="favicon-monogram-input"
                />
                <p id="fav-monogram-help" className="mt-1 text-xs">
                  {monogramIssue || 'Use one or two initials or symbols. The preview uses the first two whole characters.'}
                </p>
              </div>
              <div>
                <label htmlFor="fav-text-color" className="text-sm font-medium block mb-1.5">
                  Letter color
                </label>
                <input
                  id="fav-text-color"
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  className="w-full h-11 rounded border border-black/20 bg-white cursor-pointer"
                />
              </div>
            </div>
          )}

          <div className="tool-panel space-y-4">
            <div>
              <label htmlFor="fav-app-name" className="text-sm font-medium block mb-1.5">
                Site name (for site.webmanifest)
              </label>
              <input
                id="fav-app-name"
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                className="tool-input"
              />
            </div>

            <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label htmlFor="fav-bg-color" className="text-sm font-medium block mb-1.5">
                  Background color
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="fav-bg-color"
                    type="color"
                    disabled={transparentBg}
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-12 h-10 rounded border border-black/20 bg-white cursor-pointer"
                  />
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={transparentBg}
                      onChange={(e) => setTransparentBg(e.target.checked)}
                    />
                    <span>Transparent</span>
                  </label>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="fav-pad">Padding</label>
                  <span className="font-mono">{paddingPct}%</span>
                </div>
                <input
                  id="fav-pad"
                  type="range"
                  min={0}
                  max={30}
                  value={paddingPct}
                  onChange={(e) => setPaddingPct(Number(e.target.value))}
                  className="w-full"
                />

                <div className="flex justify-between text-xs mt-3 mb-1">
                  <label htmlFor="fav-rad">Corner radius</label>
                  <span className="font-mono">{radiusPct}%</span>
                </div>
                <input
                  id="fav-rad"
                  type="range"
                  min={0}
                  max={50}
                  value={radiusPct}
                  onChange={(e) => setRadiusPct(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 space-y-4">
          <div className="tool-panel space-y-4">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
              <span>Live preview (180×180 &amp; Browser Tab)</span>
              <span>Lanczos-3 · Multi-size ICO + PNG + SVG</span>
            </div>

            <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="tool-checkerboard rounded-lg p-6 flex items-center justify-center border border-black/10">
                <canvas ref={previewRef} width={180} height={180} className="w-28 h-28" />
              </div>

              <div className="space-y-2.5">
                <div className="rounded-md border border-black/15 bg-neutral-900 px-3 py-2 flex items-center gap-2.5">
                  {previewUrls.s32 && <img src={previewUrls.s32} alt="Dark browser tab preview" className="w-4 h-4" />}
                  <span className="text-xs truncate text-neutral-200">{siteName || 'Website'} — Dark tab</span>
                </div>
                <div className="rounded-md border border-neutral-300 bg-white px-3 py-2 flex items-center gap-2.5">
                  {previewUrls.s32 && <img src={previewUrls.s32} alt="Light browser tab preview" className="w-4 h-4" />}
                  <span className="text-xs truncate text-neutral-900">{siteName || 'Website'} — Light tab</span>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="fav-install-path" className="text-sm font-medium block mb-1.5">
                Icon folder on your site (optional)
              </label>
              <input
                id="fav-install-path"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="tool-input font-mono"
                placeholder="/"
                value={installPath}
                disabled={exporting}
                aria-invalid={!installation}
                aria-describedby={installation ? 'fav-install-help' : 'fav-install-help fav-install-error'}
                onChange={(e) => {
                  setInstallPath(e.target.value);
                  setCopiedSnippet(null);
                  setGeneratedList([]);
                }}
              />
              <p id="fav-install-help" className="text-xs mt-1.5 mb-0" style={{ color: 'var(--muted)' }}>
                Leave blank for your site root, or enter a URL path like <code>/my-project/icons/</code>.
              </p>
              {!installation && (
                <p id="fav-install-error" role="alert" className="text-xs text-red-700 mt-1.5 mb-0">
                  Start with one slash. Use folder names with letters, numbers, hyphens, underscores or dots. No spaces or full URLs.
                </p>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="text-sm text-red-700 m-0">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              disabled={exporting || !installation || Boolean(monogramIssue)}
              onClick={() => void generateZipBundle()}
              className="tool-btn tool-btn--primary w-full"
              data-testid="favicon-download-zip"
            >
              <Archive size={16} aria-hidden="true" />
              {exporting ? 'Packing favicon bundle...' : 'Generate & Download Favicon ZIP (10 files)'}
            </button>

            {generatedList.length > 0 && (
              <p className="text-xs m-0 font-mono" style={{ color: 'var(--accent-text)' }} data-testid="favicon-generated-list">
                Packaged: {generatedList.join(', ')}
              </p>
            )}
          </div>

          <div className="tool-panel space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium" style={{ color: 'var(--ink)' }}>
                HTML &lt;head&gt; installation tags
              </span>
              <button
                type="button"
                disabled={!installation}
                onClick={() => void copyHtml()}
                className="tool-btn tool-btn--secondary tool-btn--sm"
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy snippet'}
              </button>
            </div>
            {installation && (
              <>
                <p className="text-xs m-0 break-words" style={{ color: 'var(--muted)' }}>
                  Extract all 10 files together where they’ll be served at <code>{installation.directory}</code>.
                  Paste these tags into your page’s <code>&lt;head&gt;</code>. If you change the folder, download a fresh ZIP.
                </p>
                {manualSnippet === installation.html ? (
                  <div>
                    <p role="status" id="fav-manual-copy-help">Automatic copy is unavailable. Select the HTML below and copy it manually.</p>
                    <textarea
                      aria-label="Favicon installation HTML for manual copying"
                      aria-describedby="fav-manual-copy-help"
                      readOnly
                      rows={5}
                      value={installation.html}
                      onFocus={(e) => e.currentTarget.select()}
                      className="tool-input w-full font-mono text-xs"
                    />
                  </div>
                ) : (
                  <pre
                    tabIndex={0}
                    aria-label="Favicon installation snippet"
                    className="m-0 p-3.5 rounded border border-black/10 text-xs font-mono overflow-x-auto"
                    style={{ background: '#ffffff', color: '#0b0c0e' }}
                  >
                    <code>{installation.html}</code>
                  </pre>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
