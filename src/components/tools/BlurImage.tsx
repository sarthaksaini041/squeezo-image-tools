'use client';

import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ChipGroup, ImageEditorShell, PreviewCanvas, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

/** A rectangle in 0..1 image coordinates, so it applies at any resolution. */
interface Area { x: number; y: number; w: number; h: number }
type Effect = 'blur' | 'pixelate' | 'solid';
type Scope = 'areas' | 'whole';

/** Separable box blur on RGBA data; three passes approximate a Gaussian blur. */
function boxBlur(data: Uint8ClampedArray, w: number, h: number, radius: number) {
  if (radius < 1) return;
  const tmp = new Float32Array(data.length);
  const pass = (src: ArrayLike<number>, dst: Float32Array | Uint8ClampedArray, horizontal: boolean) => {
    const outer = horizontal ? h : w;
    const inner = horizontal ? w : h;
    const stride = horizontal ? 4 : w * 4;
    const div = radius * 2 + 1;
    for (let o = 0; o < outer; o++) {
      const base = horizontal ? o * w * 4 : o * 4;
      for (let ch = 0; ch < 4; ch++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += src[base + Math.min(inner - 1, Math.max(0, k)) * stride + ch];
        for (let i = 0; i < inner; i++) {
          dst[base + i * stride + ch] = sum / div;
          const add = Math.min(inner - 1, i + radius + 1);
          const sub = Math.max(0, i - radius);
          sum += src[base + add * stride + ch] - src[base + sub * stride + ch];
        }
      }
    }
  };
  for (let n = 0; n < 3; n++) {
    pass(data, tmp, true);
    pass(tmp, data, false);
  }
}

function applyEffect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, effect: Effect, strength: number, short: number) {
  x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
  w = Math.min(ctx.canvas.width - x, Math.ceil(w)); h = Math.min(ctx.canvas.height - y, Math.ceil(h));
  if (w < 1 || h < 1) return;
  if (effect === 'solid') { ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); return; }
  if (effect === 'pixelate') {
    const block = Math.max(2, Math.round(short * strength * 0.0008));
    const small = makeCanvas(Math.max(1, w / block), Math.max(1, h / block));
    const sctx = small.getContext('2d')!;
    sctx.drawImage(ctx.canvas, x, y, w, h, 0, 0, small.width, small.height);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    ctx.restore();
    return;
  }
  const radius = Math.max(1, Math.round(short * strength * 0.0004));
  // Blur a padded region so edges blend from real neighbouring pixels.
  const pad = radius * 3;
  const px = Math.max(0, x - pad), py = Math.max(0, y - pad);
  const pw = Math.min(ctx.canvas.width - px, w + pad * 2), ph = Math.min(ctx.canvas.height - py, h + pad * 2);
  const img = ctx.getImageData(px, py, pw, ph);
  boxBlur(img.data, pw, ph, radius);
  const region = makeCanvas(pw, ph);
  region.getContext('2d')!.putImageData(img, 0, 0);
  ctx.clearRect(x, y, w, h);
  ctx.drawImage(region, x - px, y - py, w, h, x, y, w, h);
}

export function BlurImage() {
  const [scope, setScope] = useState<Scope>('areas');
  const [effect, setEffect] = useState<Effect>('blur');
  const [strength, setStrength] = useState(40);
  const [areas, setAreas] = useState<Area[]>([]);
  const [draft, setDraft] = useState<Area | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);

  const render = ({ canvas: src }: SourceImage) => {
    const out = makeCanvas(src.width, src.height);
    const ctx = out.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0);
    const short = Math.min(src.width, src.height);
    const list = scope === 'whole' ? [{ x: 0, y: 0, w: 1, h: 1 }] : areas;
    for (const a of list) applyEffect(ctx, a.x * src.width, a.y * src.height, a.w * src.width, a.h * src.height, effect, strength, short);
    return out;
  };

  const point = (e: React.PointerEvent) => {
    const r = displayRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const rectFrom = (a: { x: number; y: number }, b: { x: number; y: number }): Area =>
    ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

  const stage = (preview: HTMLCanvasElement) => (
    <div className="blur-stage">
      <PreviewCanvas
        canvas={preview}
        canvasRef={displayRef}
        label="Preview. Drag on the image to select an area to hide."
        className={scope === 'areas' ? 'is-drawable' : ''}
        onPointerDown={scope === 'areas' ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e); setDraft(null); } : undefined}
        onPointerMove={scope === 'areas' ? (e) => { if (start.current) setDraft(rectFrom(start.current, point(e))); } : undefined}
        onPointerUp={scope === 'areas' ? (e) => {
          if (!start.current) return;
          const r = rectFrom(start.current, point(e));
          start.current = null;
          setDraft(null);
          if (r.w > 0.01 && r.h > 0.01) setAreas((prev) => [...prev, r]);
        } : undefined}
      />
      {scope === 'areas' && [...areas, ...(draft ? [draft] : [])].map((a, i) => (
        <span key={i} className={`blur-area ${i >= areas.length ? 'is-draft' : ''}`}
          style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` }}>
          {i < areas.length && (
            <button type="button" aria-label={`Remove area ${i + 1}`} onClick={() => setAreas((prev) => prev.filter((_, j) => j !== i))}>
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
    </div>
  );

  return (
    <ImageEditorShell
      tool="blur-image"
      suffix="-blurred"
      multiple={scope === 'whole'}
      render={render}
      stage={stage}
      settingsKey={`${scope}|${effect}|${strength}|${JSON.stringify(areas)}`}
      controls={
        <>
          <ChipGroup label="What to hide" value={scope} onChange={setScope}
            options={[{ value: 'areas', label: 'Selected areas' }, { value: 'whole', label: 'Whole image' }]} />
          {scope === 'areas' && (
            <p className="editor-hint">
              {areas.length ? `${areas.length} area${areas.length > 1 ? 's' : ''} selected. Drag again to add more.` : 'Drag on the image over a face, number plate or text.'}
              {areas.length > 0 && <> <button type="button" className="editor-reset" onClick={() => setAreas([])}>Clear</button></>}
            </p>
          )}
          <ChipGroup label="Effect" value={effect} onChange={setEffect}
            options={[{ value: 'blur', label: 'Blur' }, { value: 'pixelate', label: 'Pixelate' }, ...(scope === 'areas' ? [{ value: 'solid' as Effect, label: 'Black box' }] : [])]} />
          {effect !== 'solid' && <RangeField id="blur-strength" label="Strength" value={strength} min={5} max={100} step={5} unit="%" onChange={setStrength} />}
        </>
      }
    />
  );
}
