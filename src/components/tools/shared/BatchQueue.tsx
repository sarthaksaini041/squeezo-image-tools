'use client';

import React, { useState } from 'react';
import { Download, Archive, Trash2, Eye, CheckCircle2, AlertTriangle, Loader2, XCircle } from 'lucide-react';
import {
  calcSavingsPercent,
  downloadFilesAsZip,
  formatBytes,
  triggerBlobDownload,
  type BatchItemResult,
} from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';

interface BatchQueueProps {
  toolSlug: string;
  items: BatchItemResult[];
  isProcessing: boolean;
  zipFilename: string;
  selectedCompareId?: string | null;
  onSelectCompare?: (id: string) => void;
  onCancel?: () => void;
  onRemoveItem?: (id: string) => void;
  onClearAll?: () => void;
}

export function BatchQueue({
  toolSlug,
  items,
  isProcessing,
  zipFilename,
  selectedCompareId,
  onSelectCompare,
  onCancel,
  onRemoveItem,
  onClearAll,
}: BatchQueueProps) {
  const [zipping, setZipping] = useState(false);

  if (items.length === 0) return null;

  const doneItems = items.filter((i) => i.status === 'done' && i.outputBlob && i.outputFilename);
  const totalOriginal = doneItems.reduce((sum, i) => sum + i.originalBytes, 0);
  const totalOutput = doneItems.reduce((sum, i) => sum + (i.outputBytes ?? 0), 0);
  const totalSavedPct = calcSavingsPercent(totalOriginal, totalOutput);
  const completedCount = items.filter((i) => i.status === 'done' || i.status === 'error' || i.status === 'cancelled').length;

  const handleZip = async () => {
    if (doneItems.length === 0 || zipping) return;
    setZipping(true);
    try {
      await downloadFilesAsZip(
        doneItems.map((i) => ({
          filename: i.outputFilename!,
          blob: i.outputBlob!,
        })),
        zipFilename
      );
      trackEvent({ name: 'zip_download', tool: toolSlug, count: doneItems.length });
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border"
        style={{ background: '#f8f9fb', borderColor: 'rgba(11, 12, 14, 0.1)' }}
      >
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span>
            Files: <strong style={{ color: 'var(--ink)' }}>{completedCount}/{items.length}</strong>
          </span>
          {doneItems.length > 0 && (
            <>
              <span style={{ color: 'var(--muted)' }}>
                Original: <strong style={{ color: 'var(--ink)' }}>{formatBytes(totalOriginal)}</strong>
              </span>
              <span style={{ color: 'var(--muted)' }}>
                Output: <strong style={{ color: 'var(--accent-text)' }}>{formatBytes(totalOutput)}</strong>
              </span>
              <span
                className="px-2 py-0.5 rounded text-xs font-medium"
                style={{
                  background: totalSavedPct >= 0 ? '#eef2ff' : '#f1f5f9',
                  color: totalSavedPct >= 0 ? 'var(--accent-text)' : 'var(--ink)',
                }}
              >
                {totalSavedPct >= 0 ? `${totalSavedPct}% smaller` : `+${Math.abs(totalSavedPct)}%`}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isProcessing && onCancel && (
            <button type="button" onClick={onCancel} className="tool-btn tool-btn--secondary tool-btn--sm">
              <XCircle size={15} aria-hidden="true" />
              Cancel
            </button>
          )}
          {!isProcessing && doneItems.length >= 2 && (
            <button
              type="button"
              onClick={() => void handleZip()}
              disabled={zipping}
              className="tool-btn tool-btn--primary tool-btn--sm"
              data-testid="download-zip-btn"
            >
              <Archive size={15} aria-hidden="true" />
              {zipping ? 'Creating ZIP...' : `Download ZIP (${doneItems.length})`}
            </button>
          )}
          {onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              disabled={isProcessing}
              className="tool-btn tool-btn--secondary tool-btn--sm"
            >
              <Trash2 size={15} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      <ul className="space-y-2.5 list-none m-0 p-0">
        {items.map((item) => {
          const savedPct =
            item.outputBytes !== undefined ? calcSavingsPercent(item.originalBytes, item.outputBytes) : 0;
          const isSelected = selectedCompareId === item.id;

          return (
            <li
              key={item.id}
              className="rounded-lg border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                background: '#ffffff',
                borderColor: isSelected ? 'var(--accent)' : 'rgba(11, 12, 14, 0.12)',
              }}
              data-testid="batch-item"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  {item.status === 'processing' && (
                    <Loader2 size={16} className="animate-spin shrink-0" style={{ color: 'var(--accent-text)' }} />
                  )}
                  {item.status === 'done' && (
                    <CheckCircle2 size={16} className="shrink-0" style={{ color: 'var(--accent-text)' }} />
                  )}
                  {item.status === 'error' && (
                    <AlertTriangle size={16} className="shrink-0 text-red-600" />
                  )}
                  <span className="font-medium text-sm truncate" style={{ color: 'var(--ink)' }}>
                    {item.originalFile.name}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                  <span>Before: {formatBytes(item.originalBytes)}</span>
                  {item.originalWidth && item.originalHeight && (
                    <span>
                      {item.originalWidth}×{item.originalHeight}px
                    </span>
                  )}
                  {item.status === 'done' && item.outputBytes !== undefined && (
                    <>
                      <span style={{ color: 'var(--ink)' }}>
                        After: <strong>{formatBytes(item.outputBytes)}</strong>
                      </span>
                      {item.outputWidth && item.outputHeight && (
                        <span>
                          → {item.outputWidth}×{item.outputHeight}px
                        </span>
                      )}
                      {item.meta?.encoder && typeof item.meta.encoder === 'string' && (
                        <span className="font-mono" style={{ color: 'var(--muted)' }}>
                          · {item.meta.encoder}
                        </span>
                      )}
                      <span style={{ color: savedPct >= 0 ? 'var(--accent-text)' : 'var(--muted)', fontWeight: 500 }}>
                        ({savedPct >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct)}%`})
                      </span>
                    </>
                  )}
                  {item.status === 'queued' && <span>Queued</span>}
                  {item.status === 'stale' && <span>Re-compress to download</span>}
                  {item.status === 'processing' && <span>Processing...</span>}
                  {item.status === 'cancelled' && <span>Cancelled</span>}
                  {item.status === 'error' && <span className="text-red-700 font-medium">{item.error}</span>}
                </div>
                {item.meta?.warning && typeof item.meta.warning === 'string' && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 m-0 mt-1">
                    {item.meta.warning}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {item.status === 'done' && onSelectCompare && (
                  <button
                    type="button"
                    onClick={() => onSelectCompare(item.id)}
                    className="tool-btn tool-btn--secondary tool-btn--sm"
                    aria-pressed={isSelected}
                  >
                    <Eye size={14} aria-hidden="true" />
                    Preview
                  </button>
                )}
                {item.status === 'done' && item.outputBlob && item.outputFilename && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerBlobDownload(item.outputBlob!, item.outputFilename!);
                      trackEvent({ name: 'file_download', tool: toolSlug });
                    }}
                    className="tool-btn tool-btn--primary tool-btn--sm"
                    data-testid="download-single-btn"
                  >
                    <Download size={14} aria-hidden="true" />
                    Download
                  </button>
                )}
                {onRemoveItem && !isProcessing && (
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={`Remove ${item.originalFile.name}`}
                    className="tool-btn tool-btn--secondary tool-btn--sm"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
