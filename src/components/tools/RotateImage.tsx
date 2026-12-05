'use client';

import { useState } from 'react';
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import { ImageEditorShell, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

export function RotateImage() {
  const [quarter, setQuarter] = useState(0); // 0..3, multiples of 90°
  const [angle, setAngle] = useState(0); // fine angle, -45..45
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [fill, setFill] = useState<'transparent' | 'white' | 'black'>('transparent');

  const totalDeg = quarter * 90 + angle;

  const render = ({ canvas: src }: SourceImage) => {
    const rad = (totalDeg * Math.PI) / 180;
    const sin = Math.abs(Math.sin(rad));
    const cos = Math.abs(Math.cos(rad));
    const w = Math.round(src.width * cos + src.height * sin);
    const h = Math.round(src.width * sin + src.height * cos);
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
      render={render}
      settingsKey={`${quarter}|${angle}|${flipH}|${flipV}|${fill}`}
      controls={
        <>
          <div className="editor-field">
            <span className="editor-field__label">Rotate and flip</span>
            <div className="editor-chips">
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => setQuarter((q) => (q + 3) % 4)}>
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
          {angle % 90 !== 0 && (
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
          {(quarter || angle || flipH || flipV) ? (
            <button type="button" className="editor-reset" onClick={() => { setQuarter(0); setAngle(0); setFlipH(false); setFlipV(false); }}>Reset</button>
          ) : null}
        </>
      }
    />
  );
}
