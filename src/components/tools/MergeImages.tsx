'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import { formatBytes, triggerBlobDownload } from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { Select } from '@/components/ui';
import { DropZone } from './shared/DropZone';
import {
  ChipGroup, EDITOR_FORMATS, EDITOR_INPUTS, EDITOR_INPUT_HINT, EditorDropZone, MAX_EDITOR_SIDE, PreviewCanvas, RangeField,
  canvasToBlob, flattenForJpeg, makeCanvas, type EditorFormat, useSourceImages,
} from './shared/ImageEditorShell';

type Layout = 'horizontal' | 'vertical' | 'grid';

function compose(images: HTMLCanvasElement[], layout: Layout, columns: number, gapPct: number, background: string, maxSide: number) {
  if (!images.length) return null;
  const cols = layout === 'horizontal' ? images.length : layout === 'vertical' ? 1 : Math.min(columns, images.length);
  const rows = Math.ceil(images.length / cols);
  // Match sizes: same height in a row layout, same width in a column layout, square-ish cells in a grid.
  let cellW: number, cellH: number;
  if (layout === 'horizontal') { cellH = Math.min(...images.map((i) => i.height)); cellW = 0; }
  else if (layout === 'vertical') { cellW = Math.min(...images.map((i) => i.width)); cellH = 0; }
  else {
    cellW = Math.min(...images.map((i) => i.width));
    cellH = Math.round(cellW * (images.reduce((s, i) => s + i.height / i.width, 0) / images.length));
  }
  const sized = images.map((img) => {
    if (layout === 'horizontal') return { img, w: Math.round((img.width * cellH) / img.height), h: cellH };
    if (layout === 'vertical') return { img, w: cellW, h: Math.round((img.height * cellW) / img.width) };
    return { img, w: cellW, h: cellH };
  });
  const base = layout === 'horizontal' ? cellH : cellW;
  const gap = Math.round((base * gapPct) / 100);
  let width: number, height: number;
  if (layout === 'horizontal') { width = sized.reduce((s, c) => s + c.w, 0) + gap * (sized.length + 1); height = cellH + gap * 2; }
  else if (layout === 'vertical') { width = cellW + gap * 2; height = sized.reduce((s, c) => s + c.h, 0) + gap * (sized.length + 1); }
  else { width = cols * cellW + gap * (cols + 1); height = rows * cellH + gap * (rows + 1); }

  const scale = Math.min(1, maxSide / Math.max(width, height));
  const out = makeCanvas(width * scale, height * scale);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  if (background !== 'transparent') { ctx.fillStyle = background; ctx.fillRect(0, 0, out.width, out.height); }
  let x = gap, y = gap;
  sized.forEach(({ img, w, h }, index) => {
    if (layout === 'grid') {
      x = gap + (index % cols) * (cellW + gap);
      y = gap + Math.floor(index / cols) * (cellH + gap);
      // Cover-crop each image into its cell.
      const r = Math.max(w / img.width, h / img.height);
      const sw = w / r, sh = h / r;
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x * scale, y * scale, w * scale, h * scale);
      return;
    }
    ctx.drawImage(img, x * scale, y * scale, w * scale, h * scale);
    if (layout === 'horizontal') x += w + gap; else y += h + gap;
  });
  return out;
}

export function MergeImages() {
  const { images, setImages, add, remove, clear, busy, error, setError } = useSourceImages('merge-images');
  const [layout, setLayout] = useState<Layout>('horizontal');
  const [columns, setColumns] = useState(2);
  const [gap, setGap] = useState(0);
  const [background, setBackground] = useState('#ffffff');
  const [format, setFormat] = useState<EditorFormat>('jpeg');
  const [done, setDone] = useState<string | null>(null);

  const canvases = useMemo(() => images.map((i) => i.canvas), [images]);
  const preview = useMemo(() => compose(canvases, layout, columns, gap, background, 1400), [canvases, layout, columns, gap, background]);

  const move = (index: number, dir: -1 | 1) => setImages((prev) => {
    const next = [...prev];
    const j = index + dir;
    if (j < 0 || j >= next.length) return prev;
    [next[index], next[j]] = [next[j], next[index]];
    return next;
  });

  const download = async () => {
    setError(null);
    try {
      let canvas = compose(canvases, layout, columns, gap, background, MAX_EDITOR_SIDE)!;
      if (format === 'jpeg') canvas = flattenForJpeg(canvas, background === 'transparent' ? '#ffffff' : background);
      const { blob, format: used } = await canvasToBlob(canvas, format);
      triggerBlobDownload(blob, `merged-image.${EDITOR_FORMATS[used].ext}`);
      setDone(`Downloaded ${EDITOR_FORMATS[used].label}, ${canvas.width} × ${canvas.height} px, ${formatBytes(blob.size)}.`);
      trackEvent({ name: 'file_download', tool: 'merge-images', format: used, count: images.length });
    } catch {
      setError('The merged image could not be saved. Try fewer or smaller images.');
    }
  };

  if (!images.length) return <EditorDropZone busy={busy} error={error} onFiles={(f, fm) => void add(f, fm)} />;

  return (
    <div className="editor">
      <div className="editor-layout">
        <div className="editor-stage">
          {preview && <PreviewCanvas canvas={preview} label={`Preview of ${images.length} merged images`} />}
          {images.length < 2 && <p className="editor-meta">Add at least one more image to merge.</p>}
        </div>
        <div className="editor-panel">
          <ChipGroup label="Layout" value={layout} onChange={(v) => { setLayout(v); setDone(null); }}
            options={[{ value: 'horizontal', label: 'Side by side' }, { value: 'vertical', label: 'Stacked' }, { value: 'grid', label: 'Grid' }]} />
          {layout === 'grid' && <RangeField id="merge-cols" label="Columns" value={columns} min={2} max={6} onChange={setColumns} />}
          <RangeField id="merge-gap" label="Spacing" value={gap} min={0} max={10} unit="%" onChange={setGap} />
          <div className="editor-field editor-field--inline">
            <label htmlFor="merge-bg">Background</label>
            <input id="merge-bg" type="color" className="editor-color" value={background === 'transparent' ? '#ffffff' : background} onChange={(e) => setBackground(e.target.value)} />
            <button type="button" className={`tool-chip ${background === 'transparent' ? 'is-active' : ''}`} onClick={() => { setBackground('transparent'); setFormat('png'); }}>Transparent</button>
          </div>

          <div className="editor-field">
            <span className="editor-field__label">Order ({images.length} images)</span>
            <ol className="merge-list">
              {images.map((img, i) => (
                <li key={img.id}>
                  <span className="merge-list__name" title={img.name}>{img.name}</span>
                  <button type="button" className="tool-icon-button" aria-label={`Move ${img.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
                  <button type="button" className="tool-icon-button" aria-label={`Move ${img.name} down`} disabled={i === images.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
                  <button type="button" className="tool-icon-button" aria-label={`Remove ${img.name}`} onClick={() => remove(img.id)}><X size={14} aria-hidden="true" /></button>
                </li>
              ))}
            </ol>
            <DropZone compact accept="image/*,.heic,.heif" allowedFormats={EDITOR_INPUTS} formatHint={EDITOR_INPUT_HINT}
              disabled={busy} onFilesAccepted={(f, fm) => void add(f, fm)} />
          </div>

          <div className="editor-field">
            <label htmlFor="merge-format">Save as</label>
            <Select id="merge-format" value={format} onChange={(e) => setFormat(e.target.value as EditorFormat)}>
              {(Object.keys(EDITOR_FORMATS) as EditorFormat[]).map((f) => <option key={f} value={f}>{EDITOR_FORMATS[f].label}</option>)}
            </Select>
          </div>
          <div className="editor-actions">
            <button type="button" className="tool-btn tool-btn--primary" disabled={images.length < 2} onClick={() => void download()} data-testid="editor-download">
              <Download size={16} aria-hidden="true" /> Download merged image
            </button>
            <div className="editor-actions__row">
              <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => { clear(); setDone(null); }}>Start over</button>
            </div>
          </div>
        </div>
      </div>
      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      {done && <p role="status" className="tool-alert-success text-sm p-3 rounded-lg">{done}</p>}
    </div>
  );
}
