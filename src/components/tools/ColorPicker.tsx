'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { trackEvent } from '@/lib/analytics';
import { EditorDropZone, PreviewCanvas, downscaleSource, useSourceImages } from './shared/ImageEditorShell';

type RGB = [number, number, number];

const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function contrast(first: RGB, second: RGB) {
  const luminance = (rgb: RGB) => {
    const [r, g, b] = rgb.map(value => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function hsl([r, g, b]: RGB) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

/** Finds dominant colors by bucketing pixels and merging similar buckets. */
function extractPalette(canvas: HTMLCanvasElement, count = 8): RGB[] {
  const scale = Math.min(1, 160 / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * scale)), h = Math.max(1, Math.round(canvas.height * scale));
  const small = document.createElement('canvas');
  small.width = w; small.height = h;
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n++; bucket.r += d[i]; bucket.g += d[i + 1]; bucket.b += d[i + 2];
    buckets.set(key, bucket);
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n).map((b) => [b.r / b.n, b.g / b.n, b.b / b.n].map(Math.round) as RGB);
  const picked: RGB[] = [];
  for (const c of sorted) {
    if (picked.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 48)) picked.push(c);
    if (picked.length >= count) break;
  }
  return picked;
}

function CopyValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="color-value" onClick={() => {
      void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });
    }} aria-label={`Copy ${value}`}>
      <span className="font-mono">{value}</span>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    </button>
  );
}

export function ColorPicker() {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const { images, setImages, add, clear, busy, error } = useSourceImages('color-picker');
  const source = images[images.length - 1] ?? null;
  const preview = useMemo(() => (source ? downscaleSource(source, 1400).canvas : null), [source]);
  const palette = useMemo(() => (preview ? extractPalette(preview) : []), [preview]);
  type Pixel = { rgb: RGB; alpha: number; x: number; y: number };
  const [reference, setReference] = useState<Pixel | null>(null);
  const [picked, setPicked] = useState<Pixel | RGB | null>(null);
  const [hover, setHover] = useState<{ rgb: RGB; x: number; y: number } | null>(null);
  const [coords, setCoords] = useState({ x: '', y: '' });
  const displayRef = useRef<HTMLCanvasElement>(null);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);

  if (!source || !preview) {
    return (
      <fieldset className="min-w-0 space-y-4" style={{ margin: 0, padding: 0, border: 0 }} disabled={!ready} aria-label="Open an image">
        <EditorDropZone multiple={false} busy={busy} error={error} onFiles={(f, fm) => { clear(); void add(f, fm); }} />
        <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={busy} onClick={() => {
          clear();
          const canvas = document.createElement('canvas');
          canvas.width = 1600; canvas.height = 900;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#2563EB'; ctx.fillRect(0, 0, 800, 900);
          ctx.fillStyle = '#F97316'; ctx.fillRect(800, 0, 800, 900);
          ctx.fillStyle = '#15803D'; ctx.fillRect(799, 0, 1, 900);
          setImages([{ id: 'pixel-demo', name: 'stripes.png', format: 'png', canvas }]);
        }}>{ready ? 'Try a one-pixel stripe' : 'Loading picker…'}</button>
      </fieldset>
    );
  }

  const { width, height } = source.canvas;
  const readPixel = (x: number, y: number): Pixel => {
    const p = source.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    return { rgb: [p[0], p[1], p[2]], alpha: p[3], x, y };
  };

  const sample = (e: React.PointerEvent) => {
    const r = displayRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return null;
    return readPixel(Math.floor(fx * width), Math.floor(fy * height));
  };

  const select = (point: Pixel) => {
    setPicked(point);
    setCoords({ x: String(point.x), y: String(point.y) });
    trackEvent({ name: 'process_success', tool: 'color-picker' });
  };
  const valid = (value: string, size: number) => /^\d+$/.test(value) && Number(value) < size;
  const canPick = valid(coords.x, width) && valid(coords.y, height);
  const pixel = picked && !Array.isArray(picked) ? picked : null;
  const editing = !picked && !!(coords.x || coords.y);
  const ratio = reference && pixel?.alpha === 255 ? contrast(reference.rgb, pixel.rgb) : null;
  const current = editing ? null : pixel ? (pixel.alpha === 0 ? null : pixel.rgb) : Array.isArray(picked) ? picked : palette[0];

  return (
    <div className="editor">
      <div className="editor-layout">
        <div className="editor-stage">
          <div className="blur-stage" onPointerLeave={() => { press.current = null; setHover(null); }}>
            <PreviewCanvas
              canvas={preview}
              canvasRef={displayRef}
              className="is-pickable"
              label="Your image. Tap to pick a color or enter pixel coordinates below."
              onPointerDown={(e) => {
                press.current = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
              }}
              onPointerMove={(e) => {
                const start = press.current;
                if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) press.current = null;
                if (e.pointerType !== 'mouse') return;
                const point = sample(e);
                const rect = e.currentTarget.getBoundingClientRect();
                setHover(point?.alpha ? { rgb: point.rgb, x: e.clientX - rect.left, y: e.clientY - rect.top } : null);
              }}
              onPointerUp={(e) => {
                const start = press.current;
                press.current = null;
                if (e.type !== 'pointerup' || !start || start.id !== e.pointerId ||
                    Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
                const point = sample(e);
                if (point) select(point);
              }}
            />
            {hover && (
              <span className="color-loupe" style={{ left: hover.x, top: hover.y, background: hex(hover.rgb) }} aria-hidden="true" />
            )}
          </div>
          <p className="editor-meta">Tap to pick a color. Swipe to scroll.</p>
        </div>

        <div className="editor-panel">
          <form className="editor-field" onSubmit={(e) => {
            e.preventDefault();
            if (canPick) select(readPixel(Number(coords.x), Number(coords.y)));
          }}>
            <p className="editor-field__label">Pick by pixel · {width} × {height}</p>
            {source.id === 'pixel-demo' && <p className="text-sm">Find the green stripe at X 799, Y 450. Compare X 798 and 800.</p>}
            <div className="grid grid-cols-2 gap-2">
              {(['x', 'y'] as const).map(axis => {
                const size = axis === 'x' ? width : height;
                return (
                  <label key={axis} className="min-w-0 text-sm">{axis.toUpperCase()} (0–{size - 1})
                    <input type="text" inputMode="numeric" className="tool-input w-full" value={coords[axis]}
                      aria-invalid={!!coords[axis] && !valid(coords[axis], size)}
                      onChange={(e) => { setPicked(null); setCoords({ ...coords, [axis]: e.target.value }); }} />
                  </label>
                );
              })}
            </div>
            <p className="text-sm">Top left is 0, 0. Use whole numbers in the ranges shown.</p>
            <button type="submit" className="tool-btn tool-btn--secondary tool-btn--sm" disabled={!canPick}>Pick pixel</button>
          </form>
          <div role="status" className="text-sm">
            {editing && (canPick ? 'Choose Pick pixel to sample this position.' : 'Enter valid X and Y coordinates.')}
            {pixel && <>X {pixel.x}, Y {pixel.y}: {pixel.alpha === 0 ? 'Fully transparent. No visible color.' :
              <>{hex(pixel.rgb)}{pixel.alpha < 255 && ` · alpha ${pixel.alpha}/255 (before blending)`}</>}</>}
          </div>
          {(reference || pixel) && (
            <div className="editor-field text-sm">
              <span className="editor-field__label">Text contrast</span>
              {reference ? (
                <>
                  <p>Reference: {hex(reference.rgb)} at {reference.x}, {reference.y}</p>
                  <div role="status">
                    {ratio !== null ? (
                      <>{Math.floor(ratio * 1000) / 1000}:1 · {ratio >= 4.5 ? 'Meets normal and large text thresholds' :
                        ratio >= 3 ? 'Meets large text threshold only' : 'Below both text thresholds'}</>
                    ) : 'Pick another opaque pixel to compare.'}
                  </div>
                  <p>WCAG AA: 4.5:1 for normal text, 3:1 for large. Ratio shown rounded down. Sample solid areas away from blurred edges. This checks only the pair.</p>
                  <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => setReference(null)}>Clear reference</button>
                </>
              ) : pixel?.alpha === 255 ? (
                <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => setReference(pixel)}>Use as contrast reference</button>
              ) : <p>Pick an opaque pixel. Transparency changes the visible color.</p>}
            </div>
          )}
          {current && (
            <div className="editor-field">
              <span className="editor-field__label">{picked ? 'Picked color' : 'Main color'}</span>
              <div className="color-current">
                <span className="color-swatch-lg" style={{ background: hex(current) }} />
                <div key={hex(current)} className="color-values" data-testid="color-values">
                  <CopyValue value={hex(current)} />
                  <CopyValue value={`rgb(${current.join(', ')})`} />
                  <CopyValue value={hsl(current)} />
                </div>
              </div>
            </div>
          )}
          <div className="editor-field">
            <span className="editor-field__label">Color palette</span>
            <div className="color-palette">
              {palette.map((c) => (
                <button key={hex(c)} type="button" className="color-chip" onClick={() => { setPicked(c); setCoords({ x: '', y: '' }); }} aria-label={`Select ${hex(c)}`}>
                  <span style={{ background: hex(c) }} />
                  <span className="font-mono">{hex(c)}</span>
                </button>
              ))}
            </div>
            {palette.length > 0 && <CopyValue value={palette.map(hex).join(', ')} />}
          </div>
          <div className="editor-actions__row">
            <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { clear(); setReference(null); setPicked(null); setHover(null); setCoords({ x: '', y: '' }); press.current = null; }}>
              New image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
