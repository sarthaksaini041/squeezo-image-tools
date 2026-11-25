'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatBytes } from '@/lib/image-engine/download';

interface CompareSliderProps {
  beforeBlob: Blob;
  afterBlob: Blob;
  originalBytes?: number;
  beforeLabel?: string;
  afterLabel?: string;
  checkerboard?: boolean;
  zoomBelow?: boolean;
}

type ZoomLevel = 'fit' | 1 | 2;

export function CompareSlider({
  beforeBlob,
  afterBlob,
  originalBytes = beforeBlob.size,
  beforeLabel = 'Original',
  afterLabel = 'Processed',
  checkerboard = false,
  zoomBelow = false,
}: CompareSliderProps) {
  const [beforeUrl, setBeforeUrl] = useState<string>('');
  const [afterUrl, setAfterUrl] = useState<string>('');
  const positionRef = useRef(50);
  const originalLayerRef = useRef<HTMLDivElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<ZoomLevel>('fit');
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<
    | { mode: 'split'; offsetX: number; dividerX: number; width: number }
    | { mode: 'pan'; startX: number; startY: number; limitX: number; limitY: number }
    | null
  >(null);

  useEffect(() => {
    const u1 = URL.createObjectURL(beforeBlob);
    const u2 = URL.createObjectURL(afterBlob);
    setBeforeUrl(u1);
    setAfterUrl(u2);
    setNaturalDims(null);
    setPan({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(u1);
      URL.revokeObjectURL(u2);
    };
  }, [beforeBlob, afterBlob]);

  if (!beforeUrl || !afterUrl) return null;

  const isZoomed = zoom !== 'fit' && naturalDims !== null;

  const handleZoomChange = (next: ZoomLevel) => {
    setZoom(next);
    setPan({ x: 0, y: 0 });
  };

  const updatePosition = (position: number) => {
    positionRef.current = position;
    if (rangeRef.current) rangeRef.current.value = String(position);
    if (originalLayerRef.current) originalLayerRef.current.style.clipPath = `inset(0 ${100 - position}% 0 0)`;
    if (dividerRef.current) dividerRef.current.style.left = `${position}%`;
  };

  const stopDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    delete event.currentTarget.dataset.draggingSplit;
  };

  const zoomControls = (
    <div className="comparison-zoom flex items-center gap-1" role="group" aria-label="Comparison zoom level">
      <button
        type="button"
        onClick={() => handleZoomChange('fit')}
        aria-pressed={zoom === 'fit'}
        className={`px-2 py-0.5 rounded border text-xs font-medium ${
          zoom === 'fit' ? 'text-white border-transparent' : 'bg-white'
        }`}
        style={
          zoom === 'fit'
            ? { background: 'var(--comparison-zoom-active, var(--accent))' }
            : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
        }
      >
        Fit
      </button>
      <button
        type="button"
        onClick={() => handleZoomChange(1)}
        aria-pressed={zoom === 1}
        disabled={!naturalDims}
        className={`px-2 py-0.5 rounded border text-xs font-medium ${
          zoom === 1 ? 'text-white border-transparent' : 'bg-white'
        }`}
        style={
          zoom === 1
            ? { background: 'var(--comparison-zoom-active, var(--accent))' }
            : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
        }
      >
        100%
      </button>
      <button
        type="button"
        onClick={() => handleZoomChange(2)}
        aria-pressed={zoom === 2}
        disabled={!naturalDims}
        className={`px-2 py-0.5 rounded border text-xs font-medium ${
          zoom === 2 ? 'text-white border-transparent' : 'bg-white'
        }`}
        style={
          zoom === 2
            ? { background: 'var(--comparison-zoom-active, var(--accent))' }
            : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
        }
      >
        200%
      </button>
    </div>
  );

  return (
    <div className="space-y-2.5">
      <div className="comparison-toolbar flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--muted)' }}>
        <div className="comparison-file-sizes flex flex-wrap items-center gap-3">
          <span>
            {beforeLabel}: <strong style={{ color: 'var(--ink)' }}>{formatBytes(originalBytes)}</strong>
          </span>
          <span>
            {afterLabel}: <strong style={{ color: 'var(--accent-text)' }}>{formatBytes(afterBlob.size)}</strong>
          </span>
          {naturalDims && (
            <span className="comparison-dimensions font-mono" style={{ color: 'var(--muted)' }}>
              {naturalDims.w}×{naturalDims.h}px
            </span>
          )}
        </div>

        {!zoomBelow && zoomControls}
      </div>

      <div className="comparison-mobile-labels">
        <span>{beforeLabel} <strong>{formatBytes(originalBytes)}</strong></span>
        <span>{afterLabel} <strong>{formatBytes(afterBlob.size)}</strong></span>
      </div>

      <div
        className={`comparison-stage relative overflow-hidden rounded-lg border select-none ${checkerboard ? 'tool-checkerboard' : ''}`}
        style={{
          borderColor: 'var(--comparison-stage-border, rgba(11, 12, 14, 0.12))',
          backgroundColor: checkerboard ? undefined : '#f1f3f7',
          height: 'var(--comparison-stage-height, clamp(220px, 38vh, 400px))',
          cursor: isZoomed ? 'grab' : 'ew-resize',
          touchAction: isZoomed ? 'none' : 'pan-y',
          contain: 'paint',
        }}
        onPointerDown={(e) => {
          if (!isZoomed || e.button !== 0) return;
          const stage = e.currentTarget;
          stage.setPointerCapture(e.pointerId);
          if ((e.target as HTMLElement).closest('.comparison-handle')) {
            stage.dataset.draggingSplit = '';
            dragRef.current = {
              mode: 'split',
              offsetX: e.clientX,
              dividerX: positionRef.current,
              width: stage.clientWidth,
            };
          } else {
            dragRef.current = {
              mode: 'pan',
              startX: e.clientX - pan.x,
              startY: e.clientY - pan.y,
              limitX: Math.max(0, (naturalDims.w * zoom - stage.clientWidth) / 2),
              limitY: Math.max(0, (naturalDims.h * zoom - stage.clientHeight) / 2),
            };
          }
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag) return;
          if (drag.mode === 'split') {
            const next = drag.dividerX + (e.clientX - drag.offsetX) / drag.width * 100;
            updatePosition(Math.round(Math.max(0, Math.min(100, next))));
            return;
          }
          setPan({
            x: Math.max(-drag.limitX, Math.min(drag.limitX, e.clientX - drag.startX)),
            y: Math.max(-drag.limitY, Math.min(drag.limitY, e.clientY - drag.startY)),
          });
        }}
        onLostPointerCapture={stopDrag}
      >
        {/* After layer */}
        {isZoomed ? (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <img
              src={afterUrl}
              alt={afterLabel}
              className="shrink-0"
              style={{
                width: `${naturalDims.w * zoom}px`,
                height: `${naturalDims.h * zoom}px`,
                maxWidth: 'none',
                maxHeight: 'none',
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                imageRendering: zoom >= 2 ? 'pixelated' : 'auto',
              }}
            />
          </div>
        ) : (
          <img
            src={afterUrl}
            alt={afterLabel}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
          />
        )}

        {/* Before layer clipped at split position */}
        <div
          ref={originalLayerRef}
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'inherit', clipPath: `inset(0 ${100 - positionRef.current}% 0 0)` }}
        >
          {isZoomed ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <img
                src={beforeUrl}
                alt={beforeLabel}
                className="shrink-0"
                style={{
                  width: `${naturalDims.w * zoom}px`,
                  height: `${naturalDims.h * zoom}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate(${pan.x}px, ${pan.y}px)`,
                  imageRendering: zoom >= 2 ? 'pixelated' : 'auto',
                }}
              />
            </div>
          ) : (
            <img
              src={beforeUrl}
              alt={beforeLabel}
              className="absolute inset-0 w-full h-full object-contain"
            />
          )}
        </div>

        <div
          aria-hidden="true"
          ref={dividerRef}
          className="comparison-divider absolute top-0 bottom-0 w-0.5 pointer-events-none"
          style={{
            left: `${positionRef.current}%`,
            backgroundColor: 'var(--accent)',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
          }}
        >
          {zoomBelow && <span className="comparison-handle" data-zoomed={isZoomed ? '' : undefined} />}
        </div>

        <span
          className="comparison-overlay-label absolute top-2.5 left-2.5 px-2.5 py-1 rounded text-xs font-medium pointer-events-none border"
          style={{ background: 'rgba(255,255,255,0.92)', color: '#0b0c0e', borderColor: 'rgba(11,12,14,0.12)' }}
        >
          {beforeLabel}
        </span>
        <span
          className="comparison-overlay-label absolute top-2.5 right-2.5 px-2.5 py-1 rounded text-xs font-medium pointer-events-none"
          style={{ background: 'var(--accent-text)', color: '#ffffff' }}
        >
          {afterLabel}
        </span>

        {!isZoomed && (
          <input
            ref={rangeRef}
            type="range"
            min={0}
            max={100}
            defaultValue={positionRef.current}
            aria-label="Before and after comparison position"
            onInput={(e) => updatePosition(e.currentTarget.valueAsNumber)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize m-0"
          />
        )}
      </div>

      {zoomBelow && <div className="comparison-zoom-footer">{zoomControls}</div>}

      {isZoomed && (
        <div className="comparison-pan flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
          <span>Drag image to pan ({zoom * 100}%)</span>
          <input
            ref={rangeRef}
            type="range"
            min={0}
            max={100}
            defaultValue={positionRef.current}
            aria-label="Before and after comparison position"
            onInput={(e) => updatePosition(e.currentTarget.valueAsNumber)}
            className="min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={() => setPan({ x: 0, y: 0 })}
            className="px-2 py-0.5 rounded border bg-white text-xs"
            style={{ color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }}
          >
            Center
          </button>
        </div>
      )}
    </div>
  );
}
