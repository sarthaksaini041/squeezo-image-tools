'use client';

import { ContinueEditing, useImageSession } from './SessionWorkspace';

import React, { useEffect, useState } from 'react';
import { Download, Archive, Trash2, Eye, CheckCircle2, AlertTriangle, Loader2, XCircle, ImageIcon } from 'lucide-react';
import {
  calcSavingsPercent,
  downloadFilesAsZip,
  formatBytes,
  triggerBlobDownload,
} from '@/lib/image-engine/download';
import type { BatchItemResult } from '@/lib/image-engine/types';
import { trackEvent } from '@/lib/analytics';

interface BatchQueueProps {
  toolSlug: string;
  items: BatchItemResult[];
  isProcessing: boolean;
  zipFilename: string;
  isChecking?: boolean;
  omitOverLimitFromZip?: boolean;
  uploadAction?: React.ReactNode;
  retryAction?: React.ReactNode;
  selectedCompareId?: string | null;
  onSelectCompare?: (id: string) => void;
  onCancel?: () => void;
  onRemoveItem?: (id: string) => void;
  onClearAll?: () => void;
}

function FileThumbnail({ blob, busy }: { blob: Blob; busy: boolean }) {
  const [url, setUrl] = useState<string>();
  const [failedUrl, setFailedUrl] = useState<string>();

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  return (
    <span className="kb-file-thumbnail" aria-hidden="true" data-working={busy ? '' : undefined}>
      {url && failedUrl !== url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />
      ) : <ImageIcon size={18} />}
      {busy && (
        <span className="kb-file-thumbnail-spinner">
          <Loader2 size={21} className="motion-safe:animate-spin" />
        </span>
      )}
    </span>
  );
}

export function BatchQueue({
  toolSlug,
  items,
  isProcessing,
  zipFilename,
  isChecking = false,
  omitOverLimitFromZip = false,
  uploadAction,
  retryAction,
  selectedCompareId,
  onSelectCompare,
  onCancel,
  onRemoveItem,
  onClearAll,
}: BatchQueueProps) {
  const workspace = useImageSession();
  const [zipping, setZipping] = useState(false);

  const hasItems = items.length > 0;
  if (!hasItems && !uploadAction) return null;

  const doneItems = items.filter((i) => i.status === 'done' && i.outputBlob && i.outputFilename);
  const zipItems = omitOverLimitFromZip ? doneItems.filter((item) => item.meta?.targetReached === true) : doneItems;
  const overLimitCount = omitOverLimitFromZip ? doneItems.filter((item) => item.meta?.targetReached === false).length : 0;
  const totalOriginal = doneItems.reduce((sum, i) => sum + i.originalBytes, 0);
  const totalOutput = doneItems.reduce((sum, i) => sum + (i.outputBytes ?? 0), 0);
  const totalSavedPct = calcSavingsPercent(totalOriginal, totalOutput);
  const completedCount = items.filter((i) => i.status === 'done' || i.status === 'error' || i.status === 'cancelled').length;

  let status = items.length === 1 ? '1 image' : `${items.length} images`;
  if (isChecking) {
    status = 'Checking image sizes…';
  } else if (isProcessing) {
    status = items.length === 1 ? 'Compressing image…' : `Compressing images · ${completedCount} of ${items.length} finished`;
  } else if (overLimitCount > 0) {
    status = `${zipItems.length} within limit · ${overLimitCount} over limit`;
  } else if (doneItems.length === items.length) {
    status = items.length === 1 ? 'Image ready' : `${items.length} images ready`;
  }

  const handleZip = async () => {
    if (zipItems.length === 0 || zipping) return;
    setZipping(true);
    try {
      await downloadFilesAsZip(
        zipItems.map((i) => ({
          filename: i.outputFilename!,
          blob: i.outputBlob!,
        })),
        zipFilename
      );
      trackEvent({ name: 'zip_download', tool: toolSlug, count: zipItems.length });
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className={uploadAction ? (hasItems ? 'kb-image-list' : undefined) : 'standard-image-list space-y-4'}>
      <div
        className={uploadAction ? (hasItems ? 'kb-image-toolbar' : undefined) : 'flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border'}
        data-working={uploadAction && (isProcessing || isChecking) ? '' : undefined}
        style={uploadAction ? undefined : { background: '#f8f9fb', borderColor: 'rgba(11, 12, 14, 0.1)' }}
      >
        {hasItems && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {uploadAction ? (
              <span role="status" className="font-semibold">
                {status}
              </span>
            ) : (
              <span>
                Files: <strong style={{ color: 'var(--ink)' }}>{completedCount}/{items.length}</strong>
              </span>
            )}
            {doneItems.length > 0 && !uploadAction && (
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
                    background: '#f1f3f6',
                    color: totalSavedPct >= 0 ? 'var(--accent-text)' : 'var(--ink)',
                  }}
                >
                  {toolSlug === 'png-compressor' && totalSavedPct === 0
                    ? totalOriginal === totalOutput ? 'Unchanged size' : totalOutput < totalOriginal ? 'Less than 1% smaller' : 'Less than 1% larger'
                    : totalSavedPct >= 0 ? `${totalSavedPct}% smaller` : `+${Math.abs(totalSavedPct)}%`}
                </span>
              </>
            )}
          </div>
        )}

        <div className={hasItems ? 'batch-toolbar-actions flex flex-wrap items-center gap-2' : undefined}>
          {uploadAction}
          {hasItems && !isProcessing && !isChecking && retryAction}
          {isProcessing && onCancel && (
            <button type="button" onClick={onCancel} className="tool-btn tool-btn--secondary tool-btn--sm">
              <XCircle size={15} aria-hidden="true" />
              Cancel
            </button>
          )}
          {!isChecking && !isProcessing && zipItems.length >= 2 && (
            <button
              type="button"
              onClick={() => void handleZip()}
              disabled={zipping}
              className="tool-btn tool-btn--primary tool-btn--sm"
              data-testid="download-zip-btn"
            >
              <Archive size={15} aria-hidden="true" />
              {zipping ? 'Creating ZIP...' : overLimitCount ? `Download ZIP (${zipItems.length} within limit)` : `Download ZIP (${zipItems.length})`}
            </button>
          )}
          {hasItems && onClearAll && (!uploadAction || (!isProcessing && !isChecking)) && (
            <button
              type="button"
              onClick={() => { workspace?.release(); onClearAll(); }}
              disabled={isProcessing || isChecking}
              className="tool-btn tool-btn--secondary tool-btn--sm"
            >
              <Trash2 size={15} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {overLimitCount > 0 && zipItems.length >= 2 && !isChecking && !isProcessing && (
        <p className="m-0 px-3 text-xs">The ZIP leaves out images over the limit. You can still download those individually.</p>
      )}
      {hasItems && <ul className={uploadAction ? "kb-image-rows list-none m-0 p-0" : "space-y-2.5 list-none m-0 p-0"}>
        {items.map((item) => {
          const savedPct =
            item.outputBytes !== undefined ? calcSavingsPercent(item.originalBytes, item.outputBytes) : 0;
          const isSelected = selectedCompareId === item.id;
          const warning = item.meta?.warning;
          const resultNotes = [];
          if (uploadAction && item.status === 'done') {
            if (item.meta?.targetReached === false) resultNotes.push(`Over the ${item.meta.targetKb} KB limit`);
            if (item.meta?.resized) resultNotes.push('Image resized');
            if (typeof warning === 'string' && warning.includes('GIF files are exported as a still image')) {
              resultNotes.push('Saved as a still image');
            }
          }

          return (
            <li
              key={item.id}
              className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${uploadAction ? "kb-image-row" : "rounded-lg border"}`}
              style={{
                background: uploadAction && isSelected ? '#f7f8fa' : '#ffffff',
                borderColor: uploadAction ? undefined : isSelected ? 'var(--accent)' : 'rgba(11, 12, 14, 0.12)',
              }}
              data-testid="batch-item"
            >
              <div className={uploadAction ? 'kb-image-file flex items-center gap-3 min-w-0' : 'min-w-0'}>
                {uploadAction && (
                  <FileThumbnail
                    blob={item.previewOriginalBlob ?? item.originalFile}
                    busy={item.status === 'queued' || item.status === 'processing'}
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    {!uploadAction && item.status === 'processing' && (
                      <Loader2 size={16} className="motion-safe:animate-spin shrink-0" aria-hidden="true" style={{ color: 'var(--accent-text)' }} />
                    )}
                    {!uploadAction && item.status === 'done' && (
                      <CheckCircle2 size={16} className="shrink-0" style={{ color: 'var(--accent-text)' }} />
                    )}
                    {item.status === 'error' && (
                      <AlertTriangle size={16} className="shrink-0 text-red-600" />
                    )}
                    <span className="kb-image-filename font-medium text-sm truncate" style={{ color: 'var(--ink)' }}>
                      {item.originalFile.name}
                    </span>
                  </div>

                  <div className="kb-image-file-details flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                    {uploadAction ? (
                      <span className="kb-image-size-change">
                        {formatBytes(item.originalBytes)}
                        {item.status === 'done' && item.outputBytes !== undefined && (
                          <> <span aria-hidden="true">→</span><span className="sr-only"> to </span> <strong data-testid="output-exact-bytes">{item.outputBytes.toLocaleString('en-US')} bytes</strong></>
                        )}
                      </span>
                    ) : <span>Before: {formatBytes(item.originalBytes)}</span>}
                    {uploadAction && item.status === 'done' && item.outputWidth && item.outputHeight ? (
                      <span>{item.outputWidth} × {item.outputHeight} px</span>
                    ) : null}
                    {!uploadAction && item.originalWidth && item.originalHeight && (
                      <span>
                        {item.originalWidth}×{item.originalHeight}px
                      </span>
                    )}
                    {!uploadAction && item.status === 'done' && item.outputBytes !== undefined && (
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
                          <span className="batch-encoder font-mono" style={{ color: 'var(--muted)' }}>
                            · {item.meta.encoder}
                          </span>
                        )}
                        <span style={{ color: savedPct >= 0 ? 'var(--accent-text)' : 'var(--muted)', fontWeight: 500 }}>
                          ({toolSlug === 'png-compressor' && savedPct === 0
                            ? item.originalBytes === item.outputBytes ? 'unchanged size' : (item.outputBytes ?? 0) < item.originalBytes ? 'less than 1% smaller' : 'less than 1% larger'
                            : savedPct >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct)}%`})
                        </span>
                      </>
                    )}
                    {item.status === 'queued' && <span>{isChecking ? 'Checking target…' : 'Queued'}</span>}
                    {item.status === 'stale' && <span>Re-compress to download</span>}
                    {item.status === 'processing' && (uploadAction ? (items.length > 1 && <span>Compressing…</span>) : <span>Processing...</span>)}
                    {item.status === 'cancelled' && <span>Cancelled</span>}
                    {item.status === 'error' && <span className="text-red-700 font-medium">{item.error}</span>}
                  </div>
                  {resultNotes.length > 0 && (
                    <p className={`kb-image-result-note text-xs m-0 ${item.meta?.targetReached === false ? 'text-amber-800' : 'text-[var(--muted)]'}`}>
                      {resultNotes.join(' · ')}
                    </p>
                  )}
                  {typeof item.meta?.note === 'string' && (
                    <p className="text-xs m-0 mt-1" style={{ color: 'var(--muted)' }}>{item.meta.note}</p>
                  )}
                  {!uploadAction && typeof warning === 'string' && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 m-0 mt-1">
                      {warning}
                    </p>
                  )}
                </div>
              </div>

              <div className="kb-image-row-actions flex flex-wrap items-center gap-2 max-w-full">
                {item.status === 'done' && item.outputBlob && item.outputFilename &&
                  /^(image\/(png|webp|jpeg))$/.test(item.outputBlob.type) && (
                  <ContinueEditing source={item.originalFile} disabled={isProcessing || isChecking}
                    output={async () => ({ blob: item.outputBlob!, filename: item.outputFilename! })} />
                )}
                {item.status === 'done' && onSelectCompare && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCompare(item.id);
                      if (!uploadAction && window.matchMedia('(max-width: 639px)').matches) {
                        requestAnimationFrame(() => document.getElementById('tool-comparison')?.scrollIntoView({ block: 'start' }));
                      }
                    }}
                    aria-controls={uploadAction ? undefined : 'tool-comparison'}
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
                {onRemoveItem && !isProcessing && !isChecking && (!uploadAction || items.length > 1) && (
                  <button
                    type="button"
                    onClick={() => { workspace?.release(item.originalFile); onRemoveItem(item.id); }}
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
      </ul>}
    </div>
  );
}
