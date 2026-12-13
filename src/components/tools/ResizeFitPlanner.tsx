'use client';
import { useState } from 'react';
import { printFit, printPlan, type PrintUnit } from '@/lib/image-engine/print-plan';
import { computeContainDimensions } from '@/lib/image-engine/decode';
import { MAX_PIXELS } from '@/lib/image-engine/magic-bytes';
function dimension(value: string) {
  if (!/^[1-9][0-9]{0,4}$/.test(value)) return null;
  const n = Number(value);
  return n <= 16384 ? n : null;
}
// Match the long edge to the largest whole-pixel pair that fits the cap.
function budgetBox(w: number, h: number, raw: string) {
  if (!/^(?:0|[1-9][0-9]?)(?:\.[0-9]{1,6})?$/.test(raw)) return null;
  const [whole, decimal = ''] = raw.split('.');
  const cap = Number(whole) * 1_000_000 + Number(decimal.padEnd(6, '0'));
  if (cap < 1 || cap > MAX_PIXELS) return null;
  const long = Math.max(w, h), short = Math.min(w, h);
  const other = (n: number) => Math.max(1, Math.round(n * short / long));
  let lo = 1, hi = long;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (mid * other(mid) <= cap) lo = mid; else hi = mid - 1;
  }
  return w >= h ? [lo, other(lo)] : [other(lo), lo];
}
// The resize worker centers a fractional source rectangle before resampling.
function CoverCropWindow({ w, h, outputW, outputH }: { w: number; h: number; outputW: number; outputH: number }) {
  const delta = w * outputH - h * outputW;
  const cropW = delta > 0 ? Math.max(1, h * outputW / outputH) : w;
  const cropH = delta < 0 ? Math.max(1, w * outputH / outputW) : h;
  const side = Math.max(0, (w - cropW) / 2);
  const top = Math.max(0, (h - cropH) / 2);
  const amount = Math.max(side, top);
  const margin = amount > 0 && amount < 0.1 ? 'less than 0.1' : Number(amount.toFixed(1)).toLocaleString('en-US');
  return <details className="mt-3">
    <summary className="cursor-pointer font-medium">See the Cover crop window</summary>
    <p className="mt-2">The outline is the part kept from the center of the original; shading is cropped away.</p>
    <svg aria-hidden="true" className="my-2" width="210" height="104" style={{ maxWidth: '100%' }} viewBox={`0 0 ${w} ${h}`}>
      <rect width={w} height={h} fill="currentColor" opacity="0.25" />
      <rect x={side} y={top} width={cropW} height={cropH} fill="var(--bg)" />
      <rect x={side} y={top} width={cropW} height={cropH} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
    <p data-testid="cover-crop-margins">{amount > 0 ? `Cover trims ${Number.isInteger(amount) || amount < 0.1 ? '' : 'about '}${margin} source pixels from ${side > 0 ? 'each side (left and right)' : 'both the top and bottom (each)'}. Choose Contain to keep the whole image.` : 'Cover keeps the entire original; no edges are cropped.'}</p>
  </details>;
}

type Apply = (w: number, h: number) => void;

function PrintPlanner({ w, h, preventUpscale, apply }: { w: number | null; h: number | null; preventUpscale: boolean; apply: Apply }) {
  const [unit, setUnit] = useState<PrintUnit>('in');
  const [width, setWidth] = useState('6');
  const [height, setHeight] = useState('4');
  const [ppi, setPpi] = useState('300');
  const plan = printPlan(width, height, unit, ppi, w, h);
  const fit = plan && w && h ? printFit(width, height, unit, w, h) : null;
  const length = (n: number) => n < 0.001 ? 'less than 0.001' : String(Math.round(n * 1000) / 1000);
  return <details className="mt-4 text-sm">
    <summary className="cursor-pointer font-medium">Calculate pixels for a print size</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label>Print width
        <input type="text" inputMode="decimal" className="tool-input mt-1" value={width} onChange={e => setWidth(e.target.value)} />
      </label>
      <label>Print height
        <input type="text" inputMode="decimal" className="tool-input mt-1" value={height} onChange={e => setHeight(e.target.value)} />
      </label>
      <label>Units for both numbers
        <select className="tool-input mt-1" value={unit} onChange={e => setUnit(e.target.value as PrintUnit)}>
          <option value="in">Inches</option>
          <option value="cm">Centimeters</option>
          <option value="mm">Millimeters</option>
        </select>
      </label>
      <label>Pixels per inch (PPI)
        <input type="text" inputMode="numeric" className="tool-input mt-1" value={ppi} onChange={e => setPpi(e.target.value)} />
      </label>
    </div>
    <div role="status" className="mt-3 space-y-2">
      {!plan ? <p>Use positive print sizes up to 99,999.999 with a decimal point if needed, and whole PPI from 1 to 65,535.</p> : <>
        <p><strong>{plan.x} × {plan.y} px</strong> minimum at {plan.ppi} PPI, rounded up on each edge.</p>
        {plan.tooLarge ? <p>This target exceeds the resizer’s 16,384 px edge or 50 megapixel limit. Reduce the print size or PPI.</p>
          : plan.maxPpi === null ? <p>Check the original dimensions above to compare available detail.</p>
          : <p>At this print size, the {w} × {h} px original above supports {plan.maxPpi === 0 ? 'less than 1' : 'up to ' + plan.maxPpi + ' whole'} PPI without enlargement. {plan.maxPpi < plan.ppi
            ? preventUpscale ? 'Enlargement is off, so Cover will output fewer pixels than requested.' : 'Enlargement is on. Extra pixels won’t add missing detail.'
            : 'No enlargement needed.'}</p>}
        {fit && <p className="mt-2" data-testid="print-contain">
          <strong>Print without cropping:</strong> center the full original in this print area. Approximate photo size: {length(fit.width)} × {length(fit.height)} {unit}; {fit.axis
            ? `${fit.gap < 0.001 ? '' : 'about '}${length(fit.gap)} ${unit} unused at the ${fit.axis} each.`
            : 'no unused space.'} Available detail: {fit.ppi || 'less than 1'} whole PPI. {fit.ppi < plan.ppi ? 'Below your requested PPI. ' : ''}
          Choose Fit in the print dialog, not Fill. Use the printable area after printer margins. This estimate adds no borders to the file.
        </p>}
      </>}
    </div>
    {plan && !plan.tooLarge && <button type="button" className="tool-chip mt-2" onClick={() => apply(plan.x, plan.y)}>Set Cover target to {plan.x} × {plan.y} px</button>}
    <p className="mt-2">Cover crops from the center. Check the crop window above after setting the target. This sets pixel dimensions, not the file’s DPI tag or printer settings.</p>
  </details>;
}

export function ResizeFitPlanner({ hidden, width, height, preventUpscale, applyBudget, applyPrint }: { hidden: boolean; width: number; height: number; preventUpscale: boolean; applyBudget: Apply; applyPrint: Apply }) {
  const [sw, setSw] = useState('1200');
  const [sh, setSh] = useState('800');
  const [mp, setMp] = useState('1');
  const w = dimension(sw);
  const h = dimension(sh);
  const planned = w !== null && h !== null && w * h <= MAX_PIXELS ? budgetBox(w, h, mp) : null;
  // The budget is a bounding box. A second rounding inside Contain can shrink an edge.
  const fitted = planned && w && h ? computeContainDimensions(w, h, planned[0], planned[1], preventUpscale) : null;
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
    <details hidden={hidden} className="tool-panel">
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
          <ul className="mt-2 space-y-2">{results.map(([mode, rw, rh, note]) => <li key={mode}><strong>{mode}: {rw} × {rh} px.</strong> {rw * rh > MAX_PIXELS ? 'Not exportable: exceeds the 50 megapixel output limit.' : note}</li>)}</ul>
          {w !== null && h !== null && <CoverCropWindow w={w} h={h} outputW={results[1][1]} outputH={results[1][2]} />}
        </> : <p>{w !== null && h !== null && w * h > MAX_PIXELS ? 'The original image must be 50 megapixels or smaller.' : 'Use whole numbers from 1 to 16,384 for all original and target dimensions.'}</p>}
      </div>
      <PrintPlanner w={w} h={h} preventUpscale={preventUpscale} apply={applyPrint} />
      <details className="mt-4">
        <summary className="cursor-pointer font-medium">Find dimensions for a megapixel limit</summary>
        <p className="mt-2 text-sm">Use the original dimensions above. One megapixel is 1,000,000 pixels; this limit does not predict file size in KB.</p>
        <label className="mt-2 block text-sm">Maximum megapixels (MP)
          <input className="tool-input mt-1" type="text" inputMode="decimal" value={mp} onChange={e => setMp(e.target.value)} />
        </label>
        <p role="status" className="mt-2 text-sm">{planned && fitted ? <><strong>{fitted.width} × {fitted.height} px</strong> ({(fitted.width * fitted.height).toLocaleString('en-US')} pixels). {fitted.width !== planned[0] || fitted.height !== planned[1] ? `Contain fits the original inside a ${planned[0]} × ${planned[1]} px target. ` : ''} {planned[0] === w && planned[1] === h ? 'The original is already within the limit.' : 'Rounded to whole pixels without enlarging the original.'}</> : 'Enter valid original dimensions (up to 50 MP) and a limit from 0.000001 to 50 MP, with up to six decimal places.'}</p>
        {planned && <button type="button" className="tool-chip mt-2" onClick={() => applyBudget(planned[0], planned[1])}>Use this target with Contain</button>}
      </details>
    </details>
  );
}
