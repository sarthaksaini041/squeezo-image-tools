'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { trackEvent } from '@/lib/analytics';
import { EditorDropZone, PreviewCanvas, downscaleSource, useSourceImages } from './shared/ImageEditorShell';

type RGB = [number, number, number];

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
  const [picked, setPicked] = useState<RGB | null>(null);
  const [hover, setHover] = useState<{ rgb: RGB; x: number; y: number } | null>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);

  const sample = (e: React.PointerEvent): { rgb: RGB; x: number; y: number } | null => {
    const display = displayRef.current;
    if (!display || !source) return null;
    const r = display.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return null;
    // Sample the full-resolution original, not the preview.
    const x = Math.min(source.canvas.width - 1, Math.floor(fx * source.canvas.width));
    const y = Math.min(source.canvas.height - 1, Math.floor(fy * source.canvas.height));
    const p = source.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    return { rgb: [p[0], p[1], p[2]], x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const current = picked ?? palette[0] ?? null;

  if (!source || !preview) {
    return <EditorDropZone multiple={false} busy={busy} error={error} onFiles={(f, fm) => { clear(); void add(f, fm); }} />;
  }

  return (
    <div className="editor">
      <div className="editor-layout">
        <div className="editor-stage">
          <div className="blur-stage">
            <PreviewCanvas
              canvas={preview}
              canvasRef={displayRef}
              className="is-pickable"
              label="Your image. Click anywhere to pick a color."
              onPointerMove={(e) => setHover(sample(e))}
              onPointerDown={(e) => {
                const s = sample(e);
                if (s) { setPicked(s.rgb); trackEvent({ name: 'process_success', tool: 'color-picker' }); }
              }}
            />
            {hover && (
              <span className="color-loupe" style={{ left: hover.x, top: hover.y, background: hex(hover.rgb) }} aria-hidden="true" />
            )}
          </div>
          <p className="editor-meta">Click anywhere on the image to pick a color.</p>
        </div>

        <div className="editor-panel">
          {current && (
            <div className="editor-field">
              <span className="editor-field__label">{picked ? 'Picked color' : 'Main color'}</span>
              <div className="color-current">
                <span className="color-swatch-lg" style={{ background: hex(current) }} />
                <div className="color-values" data-testid="color-values">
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
                <button key={hex(c)} type="button" className="color-chip" onClick={() => setPicked(c)} aria-label={`Select ${hex(c)}`}>
                  <span style={{ background: hex(c) }} />
                  <span className="font-mono">{hex(c)}</span>
                </button>
              ))}
            </div>
            {palette.length > 0 && <CopyValue value={palette.map(hex).join(', ')} />}
          </div>
          <div className="editor-actions__row">
            <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { clear(); setPicked(null); setHover(null); }}>
              New image
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
