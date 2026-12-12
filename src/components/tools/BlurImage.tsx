'use client';

import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ChipGroup, ImageEditorShell, PreviewCanvas, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

/** A rectangle in 0..1 image coordinates, so it applies at any resolution. */
interface Area { x: number; y: number; w: number; h: number }
type Effect = 'blur' | 'pixelate' | 'solid';
type Scope = 'areas' | 'whole' | 'tap';
type Point = Pick<Area, 'x' | 'y'>;
type Box = { left: number; top: number; right: number; bottom: number };

function example(): SourceImage {
  const canvas = makeCanvas(1600, 800);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(0, 0, 1600, 800);
  ctx.fillStyle = '#134e4a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('Fictional ticket', 800, 200);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(480, 320, 640, 160);
  ctx.fillStyle = '#172554';
  ctx.font = 'bold 76px monospace';
  ctx.fillText('CODE 1234', 800, 428);
  ctx.font = '52px sans-serif';
  ctx.fillText('Section B · Seat 17', 800, 652);
  return { canvas, id: 'ticket', name: 'sample-ticket.png', format: 'png' };
}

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
  const start = useRef<(Point & { id: number }) | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [corner, setCorner] = useState<Point | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const tapping = scope === 'tap';
  const changeScope = (next: Scope) => {
    if (next === scope) return;
    if (next === 'whole' && effect === 'solid') setEffect('blur');
    start.current = press.current = null;
    setDraft(null);
    setDrawing(false);
    setCorner(null);
    if (tapping) setBoxes([]);
    setScope(next);
  };
  const displayRef = useRef<HTMLCanvasElement>(null);

  const render = ({ canvas: src }: SourceImage) => {
    const out = makeCanvas(src.width, src.height);
    const ctx = out.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0);
    if (tapping) {
      ctx.fillStyle = '#000';
      for (const b of boxes) {
        // Clamp points at input, then round both edges outwards on the final raster.
        const left = Math.floor(b.left * src.width);
        const top = Math.floor(b.top * src.height);
        ctx.fillRect(left, top, Math.ceil(b.right * src.width) - left, Math.ceil(b.bottom * src.height) - top);
      }
      return out;
    }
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

  // Leave touch-action at auto. Scrolling, cancellation and multi-touch never commit a box.
  const moved = (e: React.PointerEvent) => {
    const p = press.current;
    if (p && (p.id !== e.pointerId || Math.hypot(p.x - e.clientX, p.y - e.clientY) > 6)) press.current = null;
  };
  const tap = (e: React.PointerEvent) => {
    moved(e);
    const p = press.current;
    press.current = null;
    if (!p || e.type !== 'pointerup') return;
    const end = point(e);
    if (!corner) return setCorner(end);
    if (corner.x === end.x || corner.y === end.y) return;
    setBoxes(prev => [...prev, {
      left: Math.min(corner.x, end.x), top: Math.min(corner.y, end.y),
      right: Math.max(corner.x, end.x), bottom: Math.max(corner.y, end.y),
    }]);
    setCorner(null);
  };

  const stage = (preview: HTMLCanvasElement) => (
    <div className="blur-stage">
      <PreviewCanvas
        canvas={preview}
        canvasRef={displayRef}
        label={tapping ? 'Preview. Tap two opposite corners to cover an area.' : 'Preview. Drag on the image to select an area to hide.'}
        className={scope === 'areas' ? (drawing ? 'is-drawable' : 'cursor-crosshair') : ''}
        onPointerDown={tapping ? (e) => {
          press.current = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
          if (press.current) e.currentTarget.setPointerCapture(e.pointerId);
        } : scope === 'areas' ? (e) => {
          // Let a swipe scroll until drawing is explicitly enabled. Mouse drags still work.
          if (!e.isPrimary || e.button !== 0 || (e.pointerType === 'touch' && !drawing)) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { ...point(e), id: e.pointerId };
          setDraft(null);
        } : undefined}
        onPointerMove={tapping ? moved : scope === 'areas' ? (e) => { if (start.current?.id === e.pointerId) setDraft(rectFrom(start.current, point(e))); } : undefined}
        onPointerUp={tapping ? tap : scope === 'areas' ? (e) => {
          if (start.current?.id !== e.pointerId) return;
          const r = rectFrom(start.current, point(e));
          start.current = null;
          setDraft(null);
          if (e.type === 'pointerup' && r.w > 0.01 && r.h > 0.01) setAreas((prev) => [...prev, r]);
        } : undefined}
      />
      {tapping && corner && <span aria-hidden="true" style={{
        position: 'absolute', left: `${corner.x * 100}%`, top: `${corner.y * 100}%`,
        transform: 'translate(-50%, -50%)', pointerEvents: 'none', background: '#111',
        width: 14, height: 14, border: '3px solid white', outline: '1px solid #111', borderRadius: '50%',
      }} />}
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
      example={{ label: 'Try a sample', create: example }}
      suffix={tapping ? '-redacted' : '-blurred'}
      pngOnly={tapping ? { ready: boxes.length > 0 && !corner } : undefined}
      onStartOver={() => {
        changeScope('areas'); setEffect('blur'); setStrength(40); setAreas([]); setBoxes([]);
        setDrawing(false); setDraft(null); start.current = press.current = null;
      }}
      multiple={scope === 'whole'}
      render={render}
      stage={stage}
      settingsKey={tapping ? `tap|${JSON.stringify(boxes)}|${!!corner}` : `${scope}|${effect}|${strength}|${JSON.stringify(areas)}`}
      controls={(singleReady) => (
        <>
          <ChipGroup label="What to hide" value={scope} onChange={changeScope}
            options={[{ value: 'areas', label: 'Selected areas' }, { value: 'whole', label: 'Whole image' },
              ...(singleReady ? [{ value: 'tap' as const, label: 'Tap to redact' }] : [])]} />
          {tapping ? <>
            <p role="status" className="editor-hint">
              {boxes.length} {boxes.length === 1 ? 'box' : 'boxes'} · {corner ? 'Tap the opposite corner.' : 'Tap the first corner of a box.'}
            </p>
            {(corner || boxes.length > 0) && <button type="button" className="tool-btn tool-btn--secondary" onClick={() => {
              if (corner) setCorner(null);
              else setBoxes(prev => prev.slice(0, -1));
            }}>{corner ? 'Cancel corner' : 'Undo last box'}</button>}
            <p className="editor-hint">Cover the whole detail with room around it. Check the PNG before sharing. Only the boxes in this copy become opaque black. Your original stays unchanged. Switching modes clears these boxes.</p>
          </> : <>
            {scope === 'areas' && (
              <>
                <div className="blur-touch">
                  <button type="button" className="tool-btn tool-btn--secondary" aria-pressed={drawing} onClick={() => {
                    start.current = null;
                    setDraft(null);
                    setDrawing(!drawing);
                  }}>{drawing ? 'Finish drawing' : 'Draw on image'}</button>
                  <p className="editor-hint">{drawing ? 'Drag to mark an area. Finish drawing to scroll again.' : 'Swipe to scroll. Turn on drawing to mark an area.'}</p>
                </div>
                {areas.length > 0 ? (
                  <p className="editor-hint">
                    {areas.length} {areas.length === 1 ? 'area' : 'areas'} selected.{' '}
                    <button type="button" className="editor-reset" onClick={() => setAreas([])}>Clear</button>
                  </p>
                ) : <p className="editor-hint blur-drag-hint">Drag on the image over a face, number plate or text.</p>}
              </>
            )}
            <ChipGroup label="Effect" value={effect} onChange={setEffect}
              options={[{ value: 'blur', label: 'Blur' }, { value: 'pixelate', label: 'Pixelate' }, ...(scope === 'areas' ? [{ value: 'solid' as Effect, label: 'Black box' }] : [])]} />
            {effect !== 'solid' && <RangeField id="blur-strength" label="Strength" value={strength} min={5} max={100} step={5} unit="%" onChange={setStrength} />}
          </>}
        </>
      )}
    />
  );
}
