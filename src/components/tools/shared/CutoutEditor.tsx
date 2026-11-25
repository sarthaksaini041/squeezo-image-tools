'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Eraser, RotateCcw, RotateCw, Brush } from 'lucide-react';
import { fitImage, makeMaskImage, paintCutout, type Background, type Point, type Stroke } from '@/lib/background-removal/cutout';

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
};

export function CutoutEditor({ file, mask, width, height, background, strokes, redo, onStroke, onUndo, onRedo }: Props) {
  const [before, setBefore] = useState(false);
  const [mode, setMode] = useState<Stroke['mode']>('erase');
  const [brushSize, setBrushSize] = useState(6);
  const [source, setSource] = useState<ImageBitmap | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const stage = useRef<HTMLCanvasElement>(null);
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const active = useRef<{ pointer: number; stroke: Stroke; bounds: DOMRect } | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const baseMask = useMemo(() => makeMaskImage(mask), [mask]);
  const preview = fitImage(width, height, 800);

  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | undefined;
    void createImageBitmap(file, {
      imageOrientation: 'from-image',
      resizeWidth: preview.width,
      resizeHeight: preview.height,
      resizeQuality: 'high',
    }).then((result) => {
      bitmap = result;
      if (cancelled) bitmap.close();
      else setSource(bitmap);
    }).catch(() => {
      if (!cancelled) setPreviewFailed(true);
    });
    return () => {
      cancelled = true;
      bitmap?.close();
    };
  }, [file, preview.width, preview.height]);

  function paint() {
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
    paintCutout(output, scratch.current, source, baseMask, draft ? [...strokes, draft] : strokes, background);
  }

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
  });

  function point(event: PointerEvent<HTMLCanvasElement>, bounds: DOMRect): Point {
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  return (
    <div className="cutout-editor">
      <div className="cutout-preview-header">
        <p className="cutout-preview-name" title={file.name}>{file.name}</p>
        <div className="cutout-compare" role="group" aria-label="Image view">
          <button type="button" className="tool-chip" aria-pressed={!before}
            onClick={() => setBefore(false)}>Cutout</button>
          <button type="button" className="tool-chip" aria-pressed={before}
            onClick={() => setBefore(true)}>Original</button>
        </div>
      </div>
      <div className="cutout-stage tool-checkerboard">
        <canvas
          ref={stage}
          width={preview.width}
          height={preview.height}
          aria-label={before ? 'Original image' : 'Background removal preview'}
          role="img"
          className={editing && !before ? 'is-brushing' : undefined}
          onPointerDown={(event) => {
            if (!editing || before || !source || event.button !== 0 || active.current) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            event.currentTarget.setPointerCapture(event.pointerId);
            active.current = {
              pointer: event.pointerId, bounds,
              stroke: { mode, size: brushSize / 100, points: [point(event, bounds)] },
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
            active.current = null;
            onStroke(draft.stroke);
          }}
          onLostPointerCapture={() => {
            if (!active.current) return;
            active.current = null;
            schedulePaint();
          }}
        />
      </div>
      {previewFailed && <p role="alert" className="text-sm">Preview unavailable. You can still try downloading the cutout.</p>}
      <details className="cutout-refine" onToggle={(event) => {
        const open = event.currentTarget.open;
        setEditing(open);
        if (open) setBefore(false);
      }}>
        <summary>Refine edges</summary>
        <div className="cutout-brushes" role="group" aria-label="Retouch brush">
          <button type="button" aria-pressed={mode === 'erase'} className="tool-btn tool-btn--secondary"
            onClick={() => { setMode('erase'); setBefore(false); }}><Eraser size={16} aria-hidden="true" /> Erase</button>
          <button type="button" aria-pressed={mode === 'restore'} className="tool-btn tool-btn--secondary"
            onClick={() => { setMode('restore'); setBefore(false); }}><Brush size={16} aria-hidden="true" /> Restore</button>
          <button type="button" className="tool-btn tool-btn--secondary" aria-label="Undo brush stroke" onClick={onUndo}
            disabled={!strokes.length}><RotateCcw size={16} aria-hidden="true" /></button>
          <button type="button" className="tool-btn tool-btn--secondary" aria-label="Redo brush stroke" onClick={onRedo}
            disabled={!redo.length}><RotateCw size={16} aria-hidden="true" /></button>
        </div>
        <label className="cutout-brush-size">
          Brush size
          <input type="range" min={1} max={30} value={brushSize} onChange={(event) => setBrushSize(event.target.valueAsNumber)} />
        </label>
        <p className="text-sm">Drag on the image to touch up the edges. Close this section to scroll over the image again.</p>
      </details>
    </div>
  );
}
