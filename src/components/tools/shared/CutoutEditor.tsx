'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Eraser, RotateCcw, RotateCw, Brush } from 'lucide-react';
import { cutoutExportDimensions, fitImage, makeMaskImage, paintCutout, type Background, type Matte, type Point, type Stroke } from '@/lib/background-removal/cutout';

import type { AlphaMask } from '@/lib/background-removal/protocol';

type Props = {
  file: File;
  mask: AlphaMask;
  width: number;
  height: number;
  background: Background;
  strokes: Stroke[];
  redo: Stroke[];
  onStroke: (stroke: Stroke) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveMask: (variant: Exclude<Matte, false>) => void;
  transferBusy: boolean;
};

type Backdrop = 'checkerboard' | 'dark' | 'light' | 'mask' | 'inverse' | 'overlay' | 'partial';

function CutoutPreviewSurface({ backdrop, setBackdrop, showBackdrop, failed, children, onSaveMask, transferBusy }: { backdrop: Backdrop; setBackdrop: (value: Backdrop) => void; showBackdrop: boolean; failed: boolean; children: ReactNode; onSaveMask: (variant: Exclude<Matte, false>) => void; transferBusy: boolean }) {
  const [cutoff, setCutoff] = useState(128);
  const [stencilOpen, setStencilOpen] = useState(false);
  const preview = !showBackdrop ? 'checkerboard' : backdrop === 'mask' && stencilOpen ? 'stencil' : backdrop;
  const fieldId = useId();
  const stencilId = 'cutout-stencil-' + fieldId.replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <div className="cutout-preview-surface">
      {showBackdrop && (
        <div className="cutout-preview-backdrop">
          <label htmlFor={fieldId}>Preview display</label>
          <select id={fieldId} aria-describedby={`${fieldId}-note`} className="tool-input" value={backdrop} onChange={(event) => {
            const value = event.currentTarget.value;
            setStencilOpen(false);
            setBackdrop(value === 'dark' || value === 'light' || value === 'mask' || value === 'inverse' || value === 'overlay' || value === 'partial' ? value : 'checkerboard');
          }}>
            <option value="checkerboard">Checkerboard</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="overlay">Red overlay on original</option>
            <option value="mask">Grayscale mask</option>
            <option value="partial">Highlight partial transparency</option>
            <option value="inverse">Background mask (inverted)</option>
          </select>
          <span id={`${fieldId}-note`} className="cutout-preview-backdrop-note">{backdrop === 'partial' ? 'White shows partially transparent areas in this scaled preview. Solid and fully clear areas are black. Use it to spot faint leftovers or soft edges. Downloads stay unchanged.' : backdrop === 'overlay' ? 'Red marks transparent areas of the edited cutout over the original, including existing transparency. Fainter red means partly kept. Switch to Checkerboard to hide it. The overlay is never saved.' : backdrop === 'inverse' ? 'White selects areas left transparent in the cutout, including areas already transparent in your original. Black protects the subject; gray partly selects soft edges. This mask does not recover missing background pixels.' : preview === 'stencil' ? 'Stencil preview. White meets the cutoff; black falls below it. Close the stencil section to see the soft grayscale mask again.' : backdrop === 'mask' ? 'White is kept, black is removed, and gray is partly transparent. Download image still saves your cutout; Download mask PNG saves these tones separately. Open the stencil for a hard-edge color PNG.' : 'Preview only. This backdrop is not added to your download.'}</span>
          {(backdrop === 'mask' || backdrop === 'inverse') && <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy} onClick={() => onSaveMask(backdrop === 'inverse' ? 'inverse' : true)}>{backdrop === 'inverse' ? 'Download background mask PNG' : 'Download mask PNG'}</button>}
          {backdrop === 'mask' && <details>
            <summary>Use as a CSS mask</summary>
            <p className="my-2 text-sm">Save a white silhouette without the photo’s colors. Transparency keeps soft edges and brush edits at the full export size.</p>
            <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
              onClick={() => onSaveMask('alpha')}>Download alpha mask PNG</button>
          </details>}
          {backdrop === 'mask' && <details open={stencilOpen} onToggle={(event) => setStencilOpen(event.currentTarget.open)}>
            <summary>Export a black-and-white stencil</summary>
            <p className="my-2 text-sm">Use a hard silhouette instead of gray edges. At or above the cutoff, pixels are white; the rest are black. A higher cutoff can remove fine hairs. Adjust the cutoff to inspect the silhouette before downloading. The preview is scaled to fit; the PNG uses the full export size.</p>
            <label htmlFor={`${fieldId}-cutoff`}>Opacity cutoff: {cutoff} / 255</label>
            <input id={`${fieldId}-cutoff`} type="range" min={1} max={255} step={1} value={cutoff}
              onChange={(event) => setCutoff(Number(event.currentTarget.value))} />
            <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
              onClick={() => onSaveMask({ cutoff })}>Download stencil PNG</button>
            <p className="my-2 text-sm">For logos, keep the colors with a hard edge. White areas (at or above the cutoff) become opaque; black areas turn transparent. Soft hair, glass and shadows can look rough or disappear. Download image keeps the softer cutout edges.</p>
            <button type="button" className="tool-btn tool-btn--secondary" aria-disabled={transferBusy}
              onClick={() => onSaveMask({ cutoff, color: true })}>Download hard-edge PNG</button>
          </details>}
        </div>
      )}
      <div id={`${stencilId}-stage`} className={`cutout-stage cutout-stage--${preview}${preview === 'checkerboard' ? ' tool-checkerboard' : ''}`} hidden={failed}
        style={failed ? { display: 'none' } : preview === 'mask' || preview === 'stencil' || preview === 'partial' ? { background: '#000' } : preview === 'inverse' ? { background: '#fff' } : undefined}>
        {(preview === 'stencil' || preview === 'partial') && <>
          <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
            <defs><filter id={stencilId} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feComponentTransfer>
                <feFuncR type="linear" slope="0" intercept="1" />
                <feFuncG type="linear" slope="0" intercept="1" />
                <feFuncB type="linear" slope="0" intercept="1" />
                {/* The two end bins exclude clear and solid pixels. For a stencil, threshold at cutoff. */}
                {preview === 'partial'
                  ? <feFuncA type="discrete" tableValues={'0 ' + '1 '.repeat(254) + '0'} />
                  : <feFuncA type="linear" slope="255" intercept={1 - cutoff} />}
              </feComponentTransfer>
            </filter></defs>
          </svg>
          <style>{`#${stencilId}-stage canvas { filter: url("#${stencilId}"); }`}</style>
        </>}
        {preview === 'mask' && <style>{'.cutout-stage--mask canvas { filter: brightness(0) invert(1); }'}</style>}
        {preview === 'inverse' && <style>{'.cutout-stage--inverse canvas { filter: brightness(0); }'}</style>}
        {children}
      </div>
    </div>
  );
}

export function CutoutEditor({ file, mask, width, height, background, strokes, redo, onStroke, onUndo, onRedo, onSaveMask, transferBusy }: Props) {
  const [backdrop, setBackdrop] = useState<Backdrop>('checkerboard');
  const overlay = backdrop === 'overlay' && background === 'transparent';
  const [before, setBefore] = useState(false);
  const [mode, setMode] = useState<Stroke['mode']>('erase');
  const [halfStrength, setHalfStrength] = useState(false);
  const [brushSize, setBrushSize] = useState(6);
  const [oval, setOval] = useState(false);
  const [pixelSpot, setPixelSpot] = useState(false);
  const [lineStart, setLineStart] = useState<Point | null>(null);
  const [source, setSource] = useState<ImageBitmap | HTMLCanvasElement | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const pickButton = useRef<HTMLButtonElement>(null);
  const coordinates = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  useLayoutEffect(() => {
    if (picking || !picked.current) return;
    picked.current = false;
    // Return to the chosen values after the pick prompt has disappeared.
    // Focusing the group rather than an input keeps phone keyboards closed.
    coordinates.current?.focus({ preventScroll: true });
    coordinates.current?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }, [picking]);
  const [spotX, setSpotX] = useState(() => String(Math.floor(width / 2)));
  const [spotY, setSpotY] = useState(() => String(Math.floor(height / 2)));
  const pixel = (text: string, length: number) => /^\d{1,8}$/.test(text) && Number(text) < length ? Number(text) : null;
  const px = pixel(spotX, width);
  const py = pixel(spotY, height);
  const samePoint = lineStart && lineStart.x === px && lineStart.y === py;
  const center = (x: number, y: number) => ({ x: (x + 0.5) / width, y: (y + 0.5) / height });
  const grid = cutoutExportDimensions(width, height);
  // Retain every export cell touched by the inclusive source rectangle.
  const keepBox = lineStart && px !== null && py !== null && !samePoint ? {
    left: Math.floor(Math.min(lineStart.x, px) * grid.width / width),
    top: Math.floor(Math.min(lineStart.y, py) * grid.height / height),
    right: Math.ceil((Math.max(lineStart.x, px) + 1) * grid.width / width),
    bottom: Math.ceil((Math.max(lineStart.y, py) + 1) * grid.height / height),
  } : null;
  const stage = useRef<HTMLCanvasElement>(null);
  const revealStage = useRef(false);
  // On phones the open controls push the preview below the fold. Reveal
  // it once after a pointer activation; keyboard users stay at the controls.
  useLayoutEffect(() => {
    if ((!picking && !editing) || !revealStage.current) return;
    revealStage.current = false;
    const target = stage.current?.parentElement;
    if (!target) return;
    const bounds = target.getBoundingClientRect();
    const layout = getComputedStyle(document.documentElement);
    if (bounds.top < (parseFloat(layout.scrollPaddingTop) || 0) ||
        bounds.bottom > window.innerHeight - (parseFloat(layout.scrollPaddingBottom) || 0)) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
  }, [picking, editing]);
  const brushToggle = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const redoButton = useRef<HTMLButtonElement>(null);
  const historyFocus = useRef<'undo' | 'redo' | null>(null);
  useEffect(() => {
    const pending = historyFocus.current;
    if (!pending) return;
    historyFocus.current = null;
    const from = pending === 'undo' ? redoButton.current : undoButton.current;
    const to = pending === 'undo' ? undoButton.current : redoButton.current;
    if (from?.disabled && to && !to.disabled && (document.activeElement === document.body || document.activeElement === from)) {
      to.focus({ preventScroll: true });
    }
  }, [strokes, redo]);
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const preparedMask = useRef<{ base: HTMLCanvasElement; strokes: Stroke[]; width: number; height: number } | null>(null);
  const active = useRef<{ pointer: number; stroke: Stroke; bounds: DOMRect } | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const baseMask = useMemo(() => makeMaskImage(mask), [mask]);
  const preview = fitImage(width, height, 800);

  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | undefined;
    let thumbnail: HTMLCanvasElement | undefined;
    let image: HTMLImageElement | undefined;
    let url: string | undefined;
    function releaseImage() {
      if (image) {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
        image = undefined;
      }
      if (url) URL.revokeObjectURL(url);
      url = undefined;
    }
    setSource(null);
    setPreviewFailed(false);
    setEditing(false);
    async function decode() {
      try {
        const result = await createImageBitmap(file, {
          imageOrientation: 'from-image', resizeWidth: preview.width,
          resizeHeight: preview.height, resizeQuality: 'high',
        });
        if (cancelled) { result.close(); return; }
        bitmap = result;
        setSource(result);
        return;
      } catch {
        if (cancelled) return;
      }
      // Some mobile decoders support this file but not the resized bitmap overload.
      // Let the native image decoder apply orientation, then retain only a thumbnail.
      try {
        const element = new Image();
        image = element;
        element.onload = () => {
          if (cancelled) return;
          try {
            thumbnail = document.createElement('canvas');
            thumbnail.width = preview.width;
            thumbnail.height = preview.height;
            const ctx = thumbnail.getContext('2d');
            if (!ctx) throw new Error('Preview canvas unavailable');
            ctx.drawImage(element, 0, 0, preview.width, preview.height);
            setSource(thumbnail);
          } catch { setPreviewFailed(true); }
          finally { releaseImage(); }
        };
        element.onerror = () => {
          if (!cancelled) setPreviewFailed(true);
          releaseImage();
        };
        url = URL.createObjectURL(file);
        element.src = url;
      } catch {
        releaseImage();
        if (!cancelled) setPreviewFailed(true);
      }
    }
    void decode();
    return () => {
      cancelled = true;
      bitmap?.close();
      releaseImage();
      if (thumbnail) thumbnail.width = thumbnail.height = 0;
    };
  }, [file, preview.width, preview.height, attempt]);

  const paint = useCallback(() => {
    const output = stage.current;
    if (!output || !source) return;
    if (before) {
      const ctx = output.getContext('2d')!;
      ctx.clearRect(0, 0, output.width, output.height);
      ctx.drawImage(source, 0, 0, output.width, output.height);
      return;
    }
    scratch.current ??= document.createElement('canvas');
    const draft = active.current?.stroke;
    const last = preparedMask.current;
    const reuseMask = !draft && last?.base === baseMask && last.strokes === strokes &&
      last.width === output.width && last.height === output.height;
    paintCutout(output, scratch.current, source, baseMask, draft ? [...strokes, draft] : strokes, background, reuseMask);
    if (overlay) {
      // Paint behind the edited cutout so opaque pixels stay untouched.
      const ctx = output.getContext('2d')!;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
      ctx.fillRect(0, 0, output.width, output.height);
      ctx.drawImage(source, 0, 0, output.width, output.height);
      ctx.restore();
    }
    // Output color changes do not invalidate the mask. Never reuse a pending pointer stroke.
    preparedMask.current = draft ? null : { base: baseMask, strokes, width: output.width, height: output.height };
  }, [background, baseMask, before, overlay, source, strokes]);

  // Coalesce pointer updates without re-rendering the controls on each move.
  function schedulePaint() {
    if (frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      paint();
    });
  }

  useEffect(() => {
    paint();
    return () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, [paint, preview.width, preview.height]);

  // Leaving brush mode cancels an unfinished gesture, even while another finger
  // or keyboard control is active before the captured pointer is lifted.
  function finishBrushing() {
    const draft = active.current;
    active.current = null;
    const canvas = stage.current;
    if (draft && canvas?.hasPointerCapture(draft.pointer)) canvas.releasePointerCapture(draft.pointer);
    if (draft) schedulePaint();
    setEditing(false);
  }

  // Tab can move to the adjacent download controls while the canvas is still
  // locked for drawing or a line is pending. Escape cancels one step at a time.
  useEffect(() => {
    if (!editing && !picking && !lineStart) return;
    const result = stage.current?.closest('.cutout-result');
    function cancelFromExport(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof Element) || !result?.contains(event.target) ||
        !event.target.closest('.cutout-export') ||
        event.target.closest('input, select, textarea, [contenteditable="true"], [aria-expanded="true"], [role="dialog"]')) return;
      event.preventDefault();
      if (picking) setPicking(false);
      else if (editing) finishBrushing();
      else setLineStart(null);
    }
    document.addEventListener('keydown', cancelFromExport);
    return () => document.removeEventListener('keydown', cancelFromExport);
  });

  // The pointer mode may have revealed the canvas far from its control.
  // A focused button does not scroll back into view on a second focus().
  function returnToTool(button: HTMLButtonElement | null) {
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }

  function point(event: PointerEvent<HTMLCanvasElement>, bounds: DOMRect): Point {
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  const ovalMode = oval && Boolean(lineStart);

  return (
    <div className="cutout-editor" onKeyDown={(event) => {
      // Brush and pick modes promise Escape even when Tab has moved focus to X or Y.
      const coordinateField = event.target instanceof HTMLInputElement && event.target.hasAttribute('data-cutout-coordinate');
      if (!(editing || picking || lineStart) || event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (!coordinateField && event.target instanceof Element && event.target.closest('input:not([type="range"]):not([type="checkbox"]), select, textarea, [contenteditable="true"]'))) return;
      event.preventDefault();
      event.stopPropagation();
      if (picking) { setPicking(false); if (!coordinateField) returnToTool(pickButton.current); return; }
      if (!editing && lineStart) {
        // Cancel removes the box actions. Keep focus in the coordinate tools.
        if (event.target === stage.current || (event.target instanceof Element && event.target.closest('[data-cutout-box]'))) pickButton.current?.focus();
        setLineStart(null);
        return;
      }
      finishBrushing();
      // The toggle may be off screen when editing coordinates on a phone.
      if (!coordinateField) returnToTool(brushToggle.current);
    }}>
      <div className="cutout-preview-header">
        <p className="cutout-preview-name" title={file.name}>{file.name}</p>
        <div className="cutout-compare" role="group" aria-label="Image view">
          <button type="button" className="tool-chip" aria-pressed={!before}
            onClick={() => setBefore(false)}>Cutout</button>
          <button type="button" className="tool-chip" aria-pressed={before}
            onClick={() => { finishBrushing(); setPicking(false); setBefore(true); }}>Original</button>
        </div>
      </div>
      <CutoutPreviewSurface backdrop={backdrop} setBackdrop={setBackdrop} onSaveMask={onSaveMask} transferBusy={transferBusy} showBackdrop={Boolean(source) && !previewFailed && !before && background === 'transparent'} failed={previewFailed}>
        <canvas
          ref={stage}
          style={{ gridArea: '1 / 1' }}
          tabIndex={editing || lineStart ? -1 : undefined}
          width={preview.width}
          height={preview.height}
          aria-label={before ? 'Original image' : 'Background removal preview'}
          role="img"
          className={editing && !before ? 'is-brushing' : undefined}
          onClick={(event) => {
            if (!picking || !source) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const index = (offset: number, span: number, pixels: number) => String(Math.max(0, Math.min(pixels - 1, Math.floor(offset / span * pixels))));
            picked.current = true;
            setSpotX(index(event.clientX - rect.left, rect.width, width));
            setSpotY(index(event.clientY - rect.top, rect.height, height));
            setPicking(false);
          }}
          onPointerDown={(event) => {
            if (!editing || before || !source || event.button !== 0 || active.current) return;
            event.currentTarget.focus({ preventScroll: true });
            const bounds = event.currentTarget.getBoundingClientRect();
            event.currentTarget.setPointerCapture(event.pointerId);
            active.current = {
              pointer: event.pointerId, bounds,
              stroke: { mode, size: brushSize / 100, strength: halfStrength ? 0.5 : 1, points: [point(event, bounds)] },
            };
            schedulePaint();
          }}
          onPointerMove={(event) => {
            const draft = active.current;
            if (!draft || draft.pointer !== event.pointerId) return;
            const next = point(event, draft.bounds);
            const previous = draft.stroke.points.at(-1)!;
            if (Math.hypot(next.x - previous.x, next.y - previous.y) < 0.002) return;
            draft.stroke.points.push(next);
            schedulePaint();
          }}
          onPointerUp={(event) => {
            const draft = active.current;
            if (!draft || draft.pointer !== event.pointerId) return;
            const next = point(event, draft.bounds);
            const previous = draft.stroke.points.at(-1)!;
            if (next.x !== previous.x || next.y !== previous.y) draft.stroke.points.push(next);
            active.current = null;
            onStroke(draft.stroke);
          }}
          onLostPointerCapture={(event) => {
            if (active.current?.pointer !== event.pointerId) return;
            active.current = null;
            schedulePaint();
          }}
        />
        {!editing && lineStart && px !== null && py !== null && !samePoint && (
          <svg aria-hidden="true" focusable="false" width={preview.width} height={preview.height}
            viewBox={`0 0 ${grid.width} ${grid.height}`} preserveAspectRatio="none"
            style={{ gridArea: '1 / 1', zIndex: 1, pointerEvents: 'none', maxInlineSize: '100%', inlineSize: 'auto', blockSize: 'auto', maxBlockSize: 'min(60dvh, 540px)' }}>
            {['black', 'white'].map(color => (
              <g key={color} fill="none" stroke={color} strokeWidth={color === 'black' ? 3 : 1}>
                {oval && keepBox ? (
                  <ellipse cx={(keepBox.left + keepBox.right) / 2} cy={(keepBox.top + keepBox.bottom) / 2}
                    rx={(keepBox.right - keepBox.left) / 2} ry={(keepBox.bottom - keepBox.top) / 2}
                    strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
                ) : <>
                  {keepBox && <rect x={keepBox.left} y={keepBox.top} width={keepBox.right - keepBox.left}
                    height={keepBox.bottom - keepBox.top} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />}
                  <line x1={(lineStart.x + 0.5) * grid.width / width} y1={(lineStart.y + 0.5) * grid.height / height}
                    x2={(px + 0.5) * grid.width / width} y2={(py + 0.5) * grid.height / height} vectorEffect="non-scaling-stroke" />
                </>}
              </g>
            ))}
          </svg>
        )}
      </CutoutPreviewSurface>
      {previewFailed && <p role="alert" className="text-sm">Preview unavailable. You can still download the cutout. <button type="button" className="tool-chip" onClick={() => setAttempt(n => n + 1)}>Retry preview</button></p>}
      <details className="cutout-refine" onToggle={(event) => {
        const open = event.currentTarget.open;
        if (!open) { finishBrushing(); setPicking(false); setLineStart(null); }
      }}>
        <summary onClick={(event) => {
          // Native toggle is queued; cancel immediately before a pending pointerup.
          if ((event.currentTarget.parentElement as HTMLDetailsElement).open) finishBrushing();
        }}>Refine edges</summary>
        <button type="button" className="tool-btn tool-btn--secondary" disabled={!source}
          ref={brushToggle} aria-keyshortcuts={editing ? 'Escape' : undefined} aria-pressed={editing} onClick={(event) => {
            revealStage.current = !editing && event.detail > 0;
            setBefore(false);
            setPicking(false);
            if (editing) finishBrushing();
            else setEditing(true);
          }}>
          {editing ? 'Finish brushing' : 'Brush on image'}
        </button>
        <p className="text-sm">{editing ? 'Drag to brush. Tap Finish brushing or press Escape to scroll again. Escape discards an unfinished stroke.' : 'Swipe the image to scroll. Turn on the brush to draw.'}</p>
        <div className="cutout-brushes" role="group" aria-label="Retouch brush">
          <button type="button" aria-pressed={mode === 'erase'} className="tool-btn tool-btn--secondary"
            onClick={() => { setMode('erase'); setBefore(false); }}><Eraser size={16} aria-hidden="true" /> Erase</button>
          <button type="button" aria-pressed={mode === 'restore'} className="tool-btn tool-btn--secondary"
            onClick={() => { setMode('restore'); setBefore(false); }}><Brush size={16} aria-hidden="true" /> Restore</button>
          <button type="button" className="tool-btn tool-btn--secondary" ref={undoButton} aria-label="Undo brush stroke" onClick={(event) => {
              if (event.detail === 0 && strokes.length === 1 && document.activeElement === event.currentTarget) historyFocus.current = 'redo';
              setBefore(false); onUndo();
            }}
            disabled={!strokes.length}><RotateCcw size={16} aria-hidden="true" /></button>
          <button type="button" className="tool-btn tool-btn--secondary" ref={redoButton} aria-label="Redo brush stroke" onClick={(event) => {
              if (event.detail === 0 && redo.length === 1 && document.activeElement === event.currentTarget) historyFocus.current = 'undo';
              setBefore(false); onRedo();
            }}
            disabled={!redo.length}><RotateCw size={16} aria-hidden="true" /></button>
        </div>
        <label><input type="checkbox" checked={halfStrength} onChange={(event) => setHalfStrength(event.target.checked)} /> Half-strength brush for translucent edges</label>
        <label className="cutout-brush-size">
          Brush size
          <input type="range" min={1} max={30} value={brushSize} onChange={(event) => setBrushSize(event.target.valueAsNumber)} />
        </label>
        <details className="mt-3" onToggle={(event) => { if (!event.currentTarget.open) { setPicking(false); setLineStart(null); } }}>
          <summary>Place a brush spot by coordinates</summary>
          <p className="my-2 text-sm">Use the original {width} × {height} pixel grid. X starts at 0 on the left; Y starts at 0 at the top. The spot uses the selected brush and strength.</p>
          <button type="button" className="tool-btn tool-btn--secondary" ref={pickButton} disabled={!source || previewFailed} aria-pressed={picking}
            onClick={(event) => {
              finishBrushing();
              revealStage.current = !picking && event.detail > 0;
              setPicking(!picking);
            }}>
            {picking ? 'Cancel coordinate pick' : 'Pick coordinates on image'}
          </button>
          {picking && <p role="status" className="text-sm">Tap the preview or type a coordinate before applying a brush edit. Swipe to scroll, or press Escape to cancel.</p>}
          <label className="text-sm flex items-center gap-2 my-2">
            <input type="checkbox" disabled={Boolean(lineStart)} checked={pixelSpot} onChange={(event) => setPixelSpot(event.currentTarget.checked)} />
            Edit one mask pixel at export size
          </label>
          <div ref={coordinates} role="group" aria-label="Brush coordinates" tabIndex={-1} className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">X pixel (0–{width - 1})
              <input className="tool-input" type="text" inputMode="numeric" data-cutout-coordinate="" value={spotX}
                aria-invalid={px === null} onChange={(event) => { setPicking(false); setSpotX(event.currentTarget.value); }} />
            </label>
            <label className="text-sm">Y pixel (0–{height - 1})
              <input className="tool-input" type="text" inputMode="numeric" data-cutout-coordinate="" value={spotY}
                aria-invalid={py === null} onChange={(event) => { setPicking(false); setSpotY(event.currentTarget.value); }} />
            </label>
          </div>
          {lineStart && <label className="my-2 flex items-center gap-2 text-sm" data-cutout-box="">
            <input type="checkbox" checked={oval} onChange={(event) => setOval(event.currentTarget.checked)} />
            Use an oval instead of a box
          </label>}
          <div className="mt-2 flex flex-wrap gap-2">
            {!ovalMode && <button type="button" className="tool-btn tool-btn--secondary" disabled={picking || !source || px === null || py === null || Boolean(samePoint)}
              onClick={() => {
                if (px === null || py === null || !source || samePoint) return;
                finishBrushing(); setPicking(false); setBefore(false);
                const end = center(px, py);
                onStroke({ mode, size: brushSize / 100, strength: halfStrength ? 0.5 : 1,
                  points: lineStart ? [center(lineStart.x, lineStart.y), end] : [end],
                  ...(pixelSpot && !lineStart ? { pixelGrid: cutoutExportDimensions(width, height) } : {}) });
                setLineStart(null);
              }}>{lineStart ? 'Apply straight line' : 'Apply brush spot'}</button>}
            {lineStart && (ovalMode ? ['inside', 'restore'] as const : ['outside', 'inside', 'restore'] as const).map(boxMode => <button key={boxMode} type="button" data-cutout-box="" className="tool-btn tool-btn--secondary"
              disabled={picking || !source || !keepBox}
              onClick={(event) => {
                if (picking || !source || px === null || py === null || !keepBox) return;
                finishBrushing(); setBefore(false);
                onStroke({ mode: boxMode === 'restore' ? 'restore' : 'erase', size: 0, keepBox, pixelGrid: grid,
                  clearInside: boxMode === 'inside', oval: ovalMode,
                  points: [center(lineStart.x, lineStart.y), center(px, py)] });
                setLineStart(null);
                // The activated box action disappears. Keep keyboard focus in view.
                pickButton.current?.focus({ preventScroll: event.detail !== 0 });
              }}>{ovalMode ? (boxMode === 'inside' ? 'Clear inside oval' : 'Restore inside oval') : boxMode === 'outside' ? 'Clear outside box' : boxMode === 'inside' ? 'Clear inside box' : 'Restore inside box'}</button>)}
            {!pixelSpot && <button type="button" className="tool-btn tool-btn--secondary" disabled={!lineStart && (picking || !source || px === null || py === null)}
              onClick={() => {
                finishBrushing(); setPicking(false);
                if (lineStart) setLineStart(null);
                else if (px !== null && py !== null) { setOval(false); setLineStart({ x: px, y: py }); }
              }}>{lineStart ? 'Cancel line' : 'Set as line start'}</button>}
          </div>
          <p role="status" className="text-sm">
            {lineStart && `Start: (${lineStart.x}, ${lineStart.y}). Pick or type a different endpoint. Escape cancels a pick or brush first, then the start. `}
            {keepBox && `${ovalMode ? 'Oval' : 'Box'} spans ${keepBox.right - keepBox.left} × ${keepBox.bottom - keepBox.top} export pixels. `}
            {px === null || py === null ? 'Enter whole pixel coordinates inside the image.' : `Applied brush strokes: ${strokes.length}.`}
          </p>
          {ovalMode ? <p className="text-sm">Use opposite corners to fit an oval over a hole, such as a cup handle. Clear removes the inside with a smooth edge. Restore brings back the original there, including background. Undo reverses the edit exactly.</p>
            : !pixelSpot && <p className="text-sm">Set a line start and pick a second point. The line shows the brush path. For a thin box, keep X or Y the same and check the export size below the buttons. Clear outside box keeps only the area within the dashed box. Clear inside box removes that area instead, leaving the rest untouched. Restore inside box brings back original pixels, including background, without changing anything outside. Pick on Original to find missing details. Guides aren’t saved. Undo reverses the edit.</p>}
        </details>
      </details>
    </div>
  );
}
