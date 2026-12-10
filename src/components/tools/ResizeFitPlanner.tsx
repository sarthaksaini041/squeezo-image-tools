'use client';
import { useState } from 'react';
import { computeContainDimensions } from '@/lib/image-engine/decode';
import { MAX_PIXELS } from '@/lib/image-engine/magic-bytes';
function dimension(value: string) {
  if (!/^[1-9][0-9]{0,4}$/.test(value)) return null;
  const n = Number(value);
  return n <= 16384 ? n : null;
}
export function ResizeFitPlanner({ width, height, preventUpscale }: { width: number; height: number; preventUpscale: boolean }) {
  const [sw, setSw] = useState('1200');
  const [sh, setSh] = useState('800');
  const w = dimension(sw);
  const h = dimension(sh);
  const results = (() => {
    if (w === null || h === null || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 16384 || height > 16384) return null;
    if (w * h > MAX_PIXELS) return null;
    const contained = computeContainDimensions(w, h, width, height, preventUpscale);
    const scale = preventUpscale ? Math.min(1, w / width, h / height) : 1;
    const cw = Math.max(1, Math.round(width * scale));
    const ch = Math.max(1, Math.round(height * scale));
    const x = preventUpscale ? Math.min(w, width) : width;
    const y = preventUpscale ? Math.min(h, height) : height;
    const delta = w * ch - h * cw;
    return [
      ['Contain', contained.width, contained.height, 'Keeps the whole image in proportion; no padding.'],
      ['Cover', cw, ch, delta > 0 ? 'Center crop trims the left and right edges.' : delta < 0 ? 'Center crop trims the top and bottom edges.' : 'Same proportions; no crop.'],
      ['Stretch', x, y, w * y === h * x ? 'Same proportions; no crop.' : 'Keeps every edge but changes the proportions.'],
    ] as const;
  })();
  return (
    <details className="tool-panel">
      <summary className="cursor-pointer font-medium">Compare resize results before adding a photo</summary>
      <p className="mt-3 text-sm">Enter the original pixel dimensions. This estimates the output shape using the target and enlargement setting above, without reading a photo or changing your settings.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Original width (px)
          <input type="text" inputMode="numeric" className="tool-input mt-1" value={sw} onChange={(e) => setSw(e.target.value)} />
        </label>
        <label className="text-sm">Original height (px)
          <input type="text" inputMode="numeric" className="tool-input mt-1" value={sh} onChange={(e) => setSh(e.target.value)} />
        </label>
      </div>
      <div aria-live="polite" aria-atomic="true" className="mt-3 text-sm">
        {results ? <>
          <p>Target: {width} × {height} px. Enlargement {preventUpscale ? 'prevented' : 'allowed'}.</p>
          <ul className="mt-2 space-y-2">{results.map(([mode, rw, rh, note]) => <li key={mode}><strong>{mode}: {rw} × {rh} px.</strong> {note}</li>)}</ul>
        </> : <p>{w !== null && h !== null && w * h > MAX_PIXELS ? 'The original image must be 50 megapixels or smaller.' : 'Use whole numbers from 1 to 16,384 for all original and target dimensions.'}</p>}
      </div>
    </details>
  );
}
