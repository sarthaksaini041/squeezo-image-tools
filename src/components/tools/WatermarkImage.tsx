'use client';

import { useState } from 'react';
import { ChipGroup, ImageEditorShell, RangeField, makeCanvas, type SourceImage } from './shared/ImageEditorShell';

type Position = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br' | 'tile';

const POSITIONS: Array<{ value: Position; label: string }> = [
  { value: 'tl', label: 'Top left' }, { value: 'tc', label: 'Top' }, { value: 'tr', label: 'Top right' },
  { value: 'ml', label: 'Left' }, { value: 'mc', label: 'Center' }, { value: 'mr', label: 'Right' },
  { value: 'bl', label: 'Bottom left' }, { value: 'bc', label: 'Bottom' }, { value: 'br', label: 'Bottom right' },
];

export function WatermarkImage() {
  const [text, setText] = useState('© Your Name');
  const [size, setSize] = useState(5); // % of the shorter side
  const [opacity, setOpacity] = useState(60);
  const [color, setColor] = useState('#ffffff');
  const [position, setPosition] = useState<Position>('br');
  const [angle, setAngle] = useState(-30);
  const [weight, setWeight] = useState<'400' | '700'>('700');
  const [shadow, setShadow] = useState(true);

  const render = ({ canvas: src }: SourceImage) => {
    const out = makeCanvas(src.width, src.height);
    const ctx = out.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const label = text.trim();
    if (!label) return out;

    const short = Math.min(src.width, src.height);
    const fontPx = Math.max(8, Math.round((short * size) / 100));
    ctx.font = `${weight} ${fontPx}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    ctx.fillStyle = color;
    ctx.globalAlpha = opacity / 100;
    if (shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = Math.max(2, fontPx * 0.12);
      ctx.shadowOffsetY = Math.max(1, fontPx * 0.04);
    }
    const metrics = ctx.measureText(label);
    const tw = metrics.width;
    const th = fontPx;

    if (position === 'tile') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const stepX = tw + fontPx * 3;
      const stepY = th * 4;
      const diag = Math.hypot(src.width, src.height);
      ctx.translate(src.width / 2, src.height / 2);
      ctx.rotate((angle * Math.PI) / 180);
      let row = 0;
      for (let y = -diag / 2; y < diag / 2 + stepY; y += stepY, row++) {
        const offset = row % 2 ? stepX / 2 : 0;
        for (let x = -diag / 2 - offset; x < diag / 2 + stepX; x += stepX) ctx.fillText(label, x, y);
      }
      return out;
    }

    const margin = Math.round(short * 0.03);
    const col = position[1];
    const rowKey = position[0];
    const x = col === 'l' ? margin : col === 'r' ? src.width - margin - tw : (src.width - tw) / 2;
    const y = rowKey === 't' ? margin + th * 0.8 : rowKey === 'b' ? src.height - margin - th * 0.2 : src.height / 2 + th * 0.3;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x, y);
    return out;
  };

  return (
    <ImageEditorShell
      tool="add-watermark"
      suffix="-watermarked"
      render={render}
      settingsKey={[text, size, opacity, color, position, angle, weight, shadow].join('|')}
      controls={
        <>
          <div className="editor-field">
            <label htmlFor="wm-text">Watermark text</label>
            <input id="wm-text" className="tool-input" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="© Your Name" data-testid="watermark-text" />
          </div>
          <div className="editor-field">
            <span className="editor-field__label">Position</span>
            <div className="editor-position" role="group" aria-label="Position">
              {POSITIONS.map((p) => (
                <button key={p.value} type="button" aria-label={p.label} title={p.label} aria-pressed={position === p.value}
                  className={position === p.value ? 'is-active' : ''} onClick={() => setPosition(p.value)} />
              ))}
            </div>
            <button type="button" className={`tool-chip ${position === 'tile' ? 'is-active' : ''}`} aria-pressed={position === 'tile'} onClick={() => setPosition('tile')}>
              Repeat across image
            </button>
          </div>
          <RangeField id="wm-size" label="Size" value={size} min={1} max={25} unit="%" onChange={setSize} />
          <RangeField id="wm-opacity" label="Opacity" value={opacity} min={5} max={100} step={5} unit="%" onChange={setOpacity} />
          {position === 'tile' && <RangeField id="wm-angle" label="Angle" value={angle} min={-90} max={90} step={5} unit="°" onChange={setAngle} />}
          <div className="editor-field editor-field--inline">
            <label htmlFor="wm-color">Color</label>
            <input id="wm-color" type="color" className="editor-color" value={color} onChange={(e) => setColor(e.target.value)} />
            {['#ffffff', '#000000', '#f5c518'].map((c) => (
              <button key={c} type="button" className="editor-swatch" style={{ background: c }} aria-label={`Use ${c}`} onClick={() => setColor(c)} />
            ))}
          </div>
          <ChipGroup label="Style" value={weight} onChange={setWeight} options={[{ value: '700', label: 'Bold' }, { value: '400', label: 'Regular' }]} />
          <label className="editor-check">
            <input type="checkbox" className="tool-checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} /> Shadow for readability
          </label>
        </>
      }
    />
  );
}
