'use client';

import { useState } from 'react';
import { ImageEditorShell, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

interface Adjust {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  warmth: number; // -100..100
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
  threshold?: number;
}

const NEUTRAL: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, grayscale: false, sepia: false, invert: false };

const PRESETS: Array<{ id: string; label: string; adjust: Adjust }> = [
  { id: 'original', label: 'Original', adjust: NEUTRAL },
  { id: 'bw', label: 'Black & white', adjust: { ...NEUTRAL, grayscale: true } },
  { id: 'bw-contrast', label: 'B&W high contrast', adjust: { ...NEUTRAL, grayscale: true, contrast: 35 } },
  { id: 'threshold', label: 'Pure black & white', adjust: { ...NEUTRAL, threshold: 128 } },
  { id: 'sepia', label: 'Sepia', adjust: { ...NEUTRAL, sepia: true } },
  { id: 'vintage', label: 'Vintage', adjust: { ...NEUTRAL, sepia: true, contrast: -12, brightness: 6, saturation: -20 } },
  { id: 'vivid', label: 'Vivid', adjust: { ...NEUTRAL, saturation: 40, contrast: 12 } },
  { id: 'warm', label: 'Warm', adjust: { ...NEUTRAL, warmth: 35, saturation: 8 } },
  { id: 'cool', label: 'Cool', adjust: { ...NEUTRAL, warmth: -35 } },
  { id: 'fade', label: 'Faded', adjust: { ...NEUTRAL, contrast: -30, brightness: 10, saturation: -25 } },
  { id: 'invert', label: 'Negative', adjust: { ...NEUTRAL, invert: true } },
];

export function applyAdjustments(src: HTMLCanvasElement, a: Adjust) {
  const out = makeCanvas(src.width, src.height);
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  if (JSON.stringify(a) === JSON.stringify(NEUTRAL)) return out;

  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  const b = (a.brightness / 100) * 255 * 0.5;
  const c = 1 + a.contrast / 100;
  const cf = c > 1 ? c * c : c; // stronger response when increasing contrast
  const s = 1 + a.saturation / 100;
  const warmR = a.warmth * 0.3;
  const warmB = -a.warmth * 0.3;

  // Lookup table for brightness + contrast keeps the inner loop cheap.
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = (i - 128) * cf + 128 + b;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], bl = d[i + 2];
    if (a.threshold !== undefined) {
      const value = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * bl) >= a.threshold ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = value;
      continue;
    }
    if (a.grayscale || a.sepia) {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      if (a.sepia) { r = y * 1.07 + 20; g = y * 0.95 + 8; bl = y * 0.78; } else { r = g = bl = Math.round(y); }
    } else if (s !== 1) {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      r = y + (r - y) * s; g = y + (g - y) * s; bl = y + (bl - y) * s;
    }
    r += warmR; bl += warmB;
    r = lut[r < 0 ? 0 : r > 255 ? 255 : r | 0];
    g = lut[g < 0 ? 0 : g > 255 ? 255 : g | 0];
    bl = lut[bl < 0 ? 0 : bl > 255 ? 255 : bl | 0];
    if (a.invert) { r = 255 - r; g = 255 - g; bl = 255 - bl; }
    d[i] = r; d[i + 1] = g; d[i + 2] = bl;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function makeFilterExample(): SourceImage {
  const canvas = makeCanvas(256, 128);
  const ctx = canvas.getContext("2d")!;
  const ramp = ctx.createImageData(256, 32);
  for (let i = 0; i < ramp.data.length; i += 4) {
    const gray = (i / 4) % 256;
    ramp.data[i] = ramp.data[i + 1] = ramp.data[i + 2] = gray;
    ramp.data[i + 3] = 255;
  }
  ctx.putImageData(ramp, 0, 0);
  for (const [i, color] of ["#ff0000", "#00ff00", "#0000ff", "#f4a261"].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(i * 64, 32, 64, 96);
  }
  return { id: "filter-example", name: "filter-example.png", format: "png", canvas };
}

export function ImageFilters({ initialPreset = 'bw' }: { initialPreset?: string }) {
  const [preset, setPreset] = useState(initialPreset);
  const initialAdjust = PRESETS.find((p) => p.id === initialPreset)?.adjust ?? NEUTRAL;
  const [adjust, setAdjust] = useState<Adjust>(initialAdjust);

  const update = (patch: Partial<Adjust>) => { setAdjust((prev) => ({ ...prev, ...patch })); setPreset('custom'); };

  return (
    <ImageEditorShell
      tool="photo-filters"
      onStartOver={() => { setPreset(initialPreset); setAdjust(initialAdjust); }}
      phonePreviewMaxSide={1024}
      example={{ label: "Try a sample", create: makeFilterExample }}
      suffix={adjust.threshold !== undefined ? '-pure-bw' : adjust.grayscale ? '-bw' : '-edited'}
      render={({ canvas }: SourceImage) => applyAdjustments(canvas, adjust)}
      settingsKey={JSON.stringify(adjust)}
      controls={
        <>
          <div className="editor-field">
            <span className="editor-field__label">Filter</span>
            <div className="editor-chips" role="group" aria-label="Filter">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className={`tool-chip ${preset === p.id ? 'is-active' : ''}`} aria-pressed={preset === p.id}
                  onClick={() => { setPreset(p.id); setAdjust(p.adjust); }} data-testid={`filter-${p.id}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          {adjust.threshold !== undefined ? (
            <>
              <RangeField id="f-threshold" label="Black/white cutoff" value={adjust.threshold} min={0} max={255} onChange={(v) => setAdjust((prev) => ({ ...prev, threshold: v }))} />
              <p className="editor-hint">Raise the cutoff for more black. Save as PNG to keep exact black and white pixels and transparency.</p>
            </>
          ) : (
            <>
              <RangeField id="f-brightness" label="Brightness" value={adjust.brightness} min={-100} max={100} onChange={(v) => update({ brightness: v })} />
              <RangeField id="f-contrast" label="Contrast" value={adjust.contrast} min={-100} max={100} onChange={(v) => update({ contrast: v })} />
              {!adjust.grayscale && !adjust.sepia && (
                <RangeField id="f-saturation" label="Saturation" value={adjust.saturation} min={-100} max={100} onChange={(v) => update({ saturation: v })} />
              )}
              <RangeField id="f-warmth" label="Warmth" value={adjust.warmth} min={-100} max={100} onChange={(v) => update({ warmth: v })} />
            </>
          )}
        </>
      }
    />
  );
}
