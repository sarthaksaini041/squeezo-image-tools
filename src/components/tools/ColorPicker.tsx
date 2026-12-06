'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { trackEvent } from '@/lib/analytics';
import { EditorDropZone, PreviewCanvas, downscaleSource, useSourceImages } from './shared/ImageEditorShell';
import styles from './ColorPicker.module.css';

type RGB = [number, number, number];
type Pixel = { rgb: RGB; alpha: number; x: number; y: number };
type Hover = { pixel: Pixel; left: number; top: number };

function inputCoordinate(value: string, max: number) {
  const n = Number(value);
  if (!/^[+-]?\d+$/.test(value.trim()) || !Number.isSafeInteger(n)) return null;
  return Math.max(0, Math.min(max, n));
}

function alphaText(alpha: number) {
  return (alpha / 255).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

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
  const { images, add, clear, busy, error } = useSourceImages('color-picker');
  const source = images[images.length - 1] ?? null;
  const preview = useMemo(() => (source ? downscaleSource(source, 1400).canvas : null), [source]);
  const palette = useMemo(() => (preview ? extractPalette(preview) : []), [preview]);
  const [paletteColor, setPaletteColor] = useState<RGB | null>(null);
  const [picked, setPicked] = useState<Pixel | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [xInput, setXInput] = useState('0');
  const [yInput, setYInput] = useState('0');
  const [errorAxes, setErrorAxes] = useState({ x: false, y: false });
  const coordsId = React.useId();
  const displayRef = useRef<HTMLCanvasElement>(null);

  const readPixel = (x: number, y: number): Pixel | null => {
    if (!source) return null;
    const p = source.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    return { rgb: [p[0], p[1], p[2]], alpha: p[3], x, y };
  };

  const samplePointer = (e: React.PointerEvent): Hover | null => {
    const display = displayRef.current;
    if (!display || !source) return null;
    const r = display.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return null;
    const x = Math.min(source.canvas.width - 1, Math.floor(fx * source.canvas.width));
    const y = Math.min(source.canvas.height - 1, Math.floor(fy * source.canvas.height));
    const pixel = readPixel(x, y);
    return pixel ? { pixel, left: e.clientX - r.left, top: e.clientY - r.top } : null;
  };

  const pickPixel = (pixel: Pixel) => {
    setPicked(pixel);
    setXInput(String(pixel.x));
    setYInput(String(pixel.y));
    setErrorAxes({ x: false, y: false });
    trackEvent({ name: 'process_success', tool: 'color-picker' });
  };

  const sampleCoordinates = (e: React.FormEvent) => {
    e.preventDefault();
    if (!source) return;
    const x = inputCoordinate(xInput, source.canvas.width - 1);
    const y = inputCoordinate(yInput, source.canvas.height - 1);
    setErrorAxes({ x: x === null, y: y === null });
    if (x === null || y === null) return;
    const pixel = readPixel(x, y);
    if (pixel) {
      setHover(null);
      pickPixel(pixel);
    }
  };

  const current = picked ? (picked.alpha ? picked.rgb : null) : paletteColor ?? palette[0] ?? null;
  const pickedOpacity = picked && picked.alpha > 0 && picked.alpha < 255 ? Math.round(picked.alpha / 255 * 1000) / 10 : null;

  if (!source || !preview) {
    return <EditorDropZone multiple={false} busy={busy} error={error} onFiles={(f, fm) => { clear(); void add(f, fm); }} />;
  }

  return (
    <div className="editor">
      <div className="editor-layout">
        <div className="editor-stage">
          <div className="blur-stage" onPointerLeave={() => setHover(null)}>
            <PreviewCanvas
              canvas={preview}
              canvasRef={displayRef}
              className="is-pickable"
              label="Image preview for color sampling"
              onPointerMove={(e) => setHover(samplePointer(e))}
              onPointerDown={(e) => {
                const sample = samplePointer(e);
                if (sample) pickPixel(sample.pixel);
              }}
            />
            {picked && (
              <span className={styles.marker} aria-hidden="true" style={{
                left: `${(picked.x + 0.5) / source.canvas.width * 100}%`,
                top: `${(picked.y + 0.5) / source.canvas.height * 100}%`,
              }} />
            )}
            {hover && (
              <span className={`color-loupe tool-checkerboard ${styles.hover}`} style={{ left: hover.left, top: hover.top }} aria-hidden="true">
                <span style={{ background: `rgba(${hover.pixel.rgb.join(', ')}, ${alphaText(hover.pixel.alpha)})` }} />
              </span>
            )}
          </div>
          <p className="editor-meta">Tap or click the image, or enter exact pixel coordinates.</p>
        </div>

        <div className="editor-panel">
          <form className="editor-field" noValidate onSubmit={sampleCoordinates}>
            <fieldset className={styles.coordinates}>
              <legend className="editor-field__label">Sample a pixel</legend>
              <p className="editor-hint" id={`${coordsId}-hint`}>Start at top left (0, 0). X: 0–{source.canvas.width - 1}; Y: 0–{source.canvas.height - 1}. Values outside the image use the nearest edge.</p>
              <div className={styles.axes}>
                <label className="editor-field">
                  <span>X (column)</span>
                  <input className="tool-input" type="text" inputMode="numeric" value={xInput}
                    onChange={(e) => { setXInput(e.target.value); setErrorAxes((a) => ({ ...a, x: false })); }}
                    aria-invalid={errorAxes.x || undefined}
                    aria-describedby={`${coordsId}-hint${errorAxes.x ? ` ${coordsId}-error` : ''}`} />
                </label>
                <label className="editor-field">
                  <span>Y (row)</span>
                  <input className="tool-input" type="text" inputMode="numeric" value={yInput}
                    onChange={(e) => { setYInput(e.target.value); setErrorAxes((a) => ({ ...a, y: false })); }}
                    aria-invalid={errorAxes.y || undefined}
                    aria-describedby={`${coordsId}-hint${errorAxes.y ? ` ${coordsId}-error` : ''}`} />
                </label>
              </div>
              {(errorAxes.x || errorAxes.y) && <p id={`${coordsId}-error`} className="tool-alert-error text-sm" role="alert">Enter whole numbers for X and Y.</p>}
              <button type="submit" className="tool-btn tool-btn--secondary tool-btn--sm">Sample pixel</button>
            </fieldset>
          </form>
          <p className="editor-hint" role="status" aria-atomic="true" data-testid="color-pixel-result">
            {picked && `Pixel (${picked.x}, ${picked.y}): ${picked.alpha === 0 ? 'fully transparent. No visible color.' :
              `${hex(picked.rgb)}${pickedOpacity === null ? '.' : ` at ${pickedOpacity}% opacity.`}`}`}
          </p>
          {current && (
            <div className="editor-field">
              <span className="editor-field__label">{picked ? 'Picked color' : paletteColor ? 'Palette color' : 'Main color'}</span>
              <div className="color-current">
                <span className={`color-swatch-lg tool-checkerboard ${styles.swatch}`} aria-hidden="true">
                  <span style={{ background: `rgba(${current.join(', ')}, ${alphaText(picked?.alpha ?? 255)})` }} />
                </span>
                <div className="color-values" data-testid="color-values">
                  <CopyValue value={hex(current)} />
                  <CopyValue value={`rgb(${current.join(', ')})`} />
                  <CopyValue value={hsl(current)} />
                  {pickedOpacity !== null && picked && <CopyValue value={`rgba(${current.join(', ')}, ${alphaText(picked.alpha)})`} />}
                </div>
              </div>
            </div>
          )}
          <div className="editor-field">
            <span className="editor-field__label">Color palette</span>
            <div className="color-palette">
              {palette.map((c) => (
                <button key={hex(c)} type="button" className="color-chip" onClick={() => { setPaletteColor(c); setPicked(null); }} aria-label={`Select ${hex(c)}`}>
                  <span style={{ background: hex(c) }} />
                  <span className="font-mono">{hex(c)}</span>
                </button>
              ))}
            </div>
            {palette.length > 0 && <CopyValue value={palette.map(hex).join(', ')} />}
          </div>
          <div className="editor-actions__row">
            <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { clear(); setPicked(null); setPaletteColor(null); setHover(null); setXInput('0'); setYInput('0'); setErrorAxes({ x: false, y: false }); }}>
              New image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
