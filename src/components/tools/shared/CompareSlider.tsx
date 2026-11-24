'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatBytes } from '@/lib/image-engine';

interface CompareSliderProps {
  beforeBlob: Blob;
  afterBlob: Blob;
  originalBytes?: number;
  beforeLabel?: string;
  afterLabel?: string;
  checkerboard?: boolean;
}

type ZoomLevel = 'fit' | 1 | 2;

export function CompareSlider({
  beforeBlob,
  afterBlob,
  originalBytes = beforeBlob.size,
  beforeLabel = 'Original',
  afterLabel = 'Processed',
  checkerboard = false,
}: CompareSliderProps) {
  const [beforeUrl, setBeforeUrl] = useState<string>('');
  const [afterUrl, setAfterUrl] = useState<string>('');
  const [position, setPosition] = useState<number>(50);
  const [zoom, setZoom] = useState<ZoomLevel>('fit');
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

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
    if (next === 'fit') {
      setPan({ x: 0, y: 0 });
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--muted)' }}>
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {beforeLabel}: <strong style={{ color: 'var(--ink)' }}>{formatBytes(originalBytes)}</strong>
          </span>
          <span>
            {afterLabel}: <strong style={{ color: 'var(--accent-text)' }}>{formatBytes(afterBlob.size)}</strong>
          </span>
          {naturalDims && (
            <span className="font-mono" style={{ color: 'var(--muted)' }}>
              {naturalDims.w}×{naturalDims.h}px
            </span>
          )}
        </div>

        <div className="flex items-center gap-1" role="group" aria-label="Comparison zoom level">
          <button
            type="button"
            onClick={() => handleZoomChange('fit')}
            className={`px-2 py-0.5 rounded border text-xs font-medium ${
              zoom === 'fit' ? 'text-white border-transparent' : 'bg-white'
            }`}
            style={
              zoom === 'fit'
                ? { background: 'var(--accent)' }
                : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
            }
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() => handleZoomChange(1)}
            disabled={!naturalDims}
            className={`px-2 py-0.5 rounded border text-xs font-medium ${
              zoom === 1 ? 'text-white border-transparent' : 'bg-white'
            }`}
            style={
              zoom === 1
                ? { background: 'var(--accent)' }
                : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
            }
          >
            100%
          </button>
          <button
            type="button"
            onClick={() => handleZoomChange(2)}
            disabled={!naturalDims}
            className={`px-2 py-0.5 rounded border text-xs font-medium ${
              zoom === 2 ? 'text-white border-transparent' : 'bg-white'
            }`}
            style={
              zoom === 2
                ? { background: 'var(--accent)' }
                : { color: 'var(--ink)', borderColor: 'rgba(11,12,14,0.14)' }
            }
          >
            200%
          </button>
        </div>
      </div>

      <div
        className={`relative overflow-hidden rounded-lg border select-none ${checkerboard ? 'tool-checkerboard' : ''}`}
        style={{
          borderColor: 'rgba(11, 12, 14, 0.12)',
          backgroundColor: checkerboard ? undefined : '#f1f3f7',
          height: 'clamp(220px, 38vh, 400px)',
          cursor: isZoomed ? 'grab' : 'ew-resize',
          touchAction: isZoomed ? 'none' : 'pan-y',
        }}
        onPointerDown={(e) => {
          if (!isZoomed) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
        }}
        onPointerMove={(e) => {
          if (!isZoomed || !dragRef.current.active) return;
          setPan({
            x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
            y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
          });
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
      >
        {/* After layer */}
        {isZoomed ? (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <img
              src={afterUrl}
              alt={afterLabel}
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
          className="absolute inset-0 pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {isZoomed ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <img
                src={beforeUrl}
                alt={beforeLabel}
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
          className="absolute top-0 bottom-0 w-0.5 pointer-events-none"
          style={{
            left: `${position}%`,
            backgroundColor: 'var(--accent)',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
          }}
        />

        <span
          className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded text-xs font-medium pointer-events-none border"
          style={{ background: 'rgba(255,255,255,0.92)', color: '#0b0c0e', borderColor: 'rgba(11,12,14,0.12)' }}
        >
          {beforeLabel}
        </span>
        <span
          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded text-xs font-medium pointer-events-none"
          style={{ background: 'var(--accent-text)', color: '#ffffff' }}
        >
          {afterLabel}
        </span>

        {!isZoomed && (
          <input
            type="range"
            min={0}
            max={100}
            value={position}
            aria-label="Before and after comparison position"
            onChange={(e) => setPosition(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize m-0"
          />
        )}
      </div>

      {isZoomed && (
        <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
          <span>Drag image to pan ({zoom * 100}%)</span>
          <input
            type="range"
            min={0}
            max={100}
            value={position}
            aria-label="Before and after comparison position"
            onChange={(e) => setPosition(Number(e.target.value))}
            className="flex-1"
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
