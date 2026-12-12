'use client';

import { useRef, useState } from 'react';
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import { ImageEditorShell, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

function bounds(width: number, height: number, degrees: number) {
  if (degrees % 180 === 0) return { width, height };
  if (degrees % 90 === 0) return { width: height, height: width };
  const radians = degrees * Math.PI / 180;
  const sin = Math.abs(Math.sin(radians)), cos = Math.abs(Math.cos(radians));
  return { width: Math.ceil(width * cos + height * sin), height: Math.ceil(width * sin + height * cos) };
}

function horizonSample(): SourceImage {
  const canvas = makeCanvas(240, 140), ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e0f2fe'; ctx.fillRect(0, 0, 240, 140);
  ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.moveTo(0, 48); ctx.lineTo(240, 72);
  ctx.lineTo(240, 140); ctx.lineTo(0, 140); ctx.closePath(); ctx.fill();
  return { id: 'tilted-horizon-sample', name: 'tilted-horizon.png', format: 'png', canvas };
}

export function RotateImage() {
  const rotateLeft = useRef<HTMLButtonElement>(null);
  const [quarter, setQuarter] = useState(0); // 0..3, multiples of 90°
  const [angle, setAngle] = useState(0); // fine angle, -45..45
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [fill, setFill] = useState<'transparent' | 'white' | 'black'>('transparent');

  const [fixedFrame, setFixedFrame] = useState(false);
  const [run, setRun] = useState('');
  const [drop, setDrop] = useState('');
  const validPx = (s: string) => /^[+-]?\d{1,7}$/.test(s);
  const valid = validPx(run) && Number(run) > 0 && validPx(drop) && Math.abs(Number(drop)) <= Number(run);
  const correction = valid ? Math.round((-Math.atan2(Number(drop), Number(run)) * 180 / Math.PI) * 2) / 2 : null;
  const totalDeg = quarter * 90 + angle;

  const frame = (width: number, height: number) => fixedFrame ? { width, height } : bounds(width, height, totalDeg);
  const reset = () => {
    setQuarter(0); setAngle(0); setFlipH(false); setFlipV(false);
    setFill('transparent'); setRun(''); setDrop(''); setFixedFrame(false);
  };

  const render = ({ canvas: src }: SourceImage) => {
    const rad = (totalDeg * Math.PI) / 180;
    const { width: w, height: h } = frame(src.width, src.height);
    const out = makeCanvas(w, h);
    const ctx = out.getContext('2d')!;
    if (fill !== 'transparent') { ctx.fillStyle = fill; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return out;
  };

  return (
    <ImageEditorShell
      tool="rotate-image"
      suffix="-rotated"
      example={{ label: 'Try the tilted horizon sample', create: horizonSample }}
      dimensions={frame}
      onStartOver={reset}
      render={render}
      settingsKey={`${quarter}|${angle}|${flipH}|${flipV}|${fill}|${fixedFrame}`}
      controls={
        <>
          <div className="editor-field">
            <span className="editor-field__label">Rotate and flip</span>
            <div className="editor-chips">
              <button ref={rotateLeft} type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => setQuarter((q) => (q + 3) % 4)}>
                <RotateCcw size={16} aria-hidden="true" /> Left
              </button>
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => setQuarter((q) => (q + 1) % 4)} data-testid="rotate-right">
                <RotateCw size={16} aria-hidden="true" /> Right
              </button>
              <button type="button" className={`tool-btn tool-btn--sm ${flipH ? 'tool-btn--primary' : 'tool-btn--secondary'}`} aria-pressed={flipH} onClick={() => setFlipH((v) => !v)}>
                <FlipHorizontal2 size={16} aria-hidden="true" /> Mirror
              </button>
              <button type="button" className={`tool-btn tool-btn--sm ${flipV ? 'tool-btn--primary' : 'tool-btn--secondary'}`} aria-pressed={flipV} onClick={() => setFlipV((v) => !v)}>
                <FlipVertical2 size={16} aria-hidden="true" /> Flip
              </button>
            </div>
          </div>
          <RangeField id="rotate-angle" label="Straighten" value={angle} min={-45} max={45} step={0.5} unit="°" onChange={setAngle} />
          <details className="editor-field">
            <summary>Level a measured horizon</summary>
            <p className="editor-hint">On the original upright image, measure from left to right along a line that should be horizontal. A lower right endpoint is a positive drop; a higher right endpoint is negative. For the sample, use 160 px across and +16 px down. Applying sets rotation from the original and turns off flips.</p>
            <label>Distance across (px)<input type="text" inputMode="numeric" className="tool-input w-full" value={run} onChange={e => setRun(e.target.value)} /></label>
            <label>Drop (px; negative if it rises)<input type="text" className="tool-input w-full" value={drop} onChange={e => setDrop(e.target.value)} /></label>
            <p role="status" className="editor-hint">{correction === null ? 'Enter whole pixels: a positive distance across and a drop no greater in magnitude than that distance (up to 45°).' : correction === 0 ? 'No correction at the nearest half degree.' : `Correction: ${Math.abs(correction)}° ${correction < 0 ? 'counterclockwise' : 'clockwise'} (nearest half degree).`}</p>
            <button type="button" className="tool-btn tool-btn--secondary" disabled={correction === null} onClick={() => {
              if (correction !== null) { setQuarter(0); setFlipH(false); setFlipV(false); setAngle(correction); }
            }}>Apply correction</button>
          </details>
          <label className="editor-field">
            <span><input type="checkbox" checked={fixedFrame} onChange={e => setFixedFrame(e.target.checked)} /> Keep original canvas size</span>
            <span className="editor-hint">Rotate around the centre without resizing. Parts outside the frame are cropped; uncovered corners use the corner fill.</span>
          </label>
          {(angle % 90 !== 0 || fixedFrame) && (
            <div className="editor-field">
              <span className="editor-field__label">Corners</span>
              <div className="editor-chips" role="group" aria-label="Corner fill">
                {(['transparent', 'white', 'black'] as const).map((f) => (
                  <button key={f} type="button" className={`tool-chip ${fill === f ? 'is-active' : ''}`} aria-pressed={fill === f} onClick={() => setFill(f)}>
                    {f[0].toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="editor-hint">Total rotation: {((totalDeg % 360) + 360) % 360}°</p>
          {(quarter || angle || flipH || flipV || fill !== 'transparent' || run || drop || fixedFrame) ? (
            <button type="button" className="editor-reset" onClick={() => {
              reset();
              rotateLeft.current?.focus();
            }}>Reset</button>
          ) : null}
        </>
      }
    />
  );
}
