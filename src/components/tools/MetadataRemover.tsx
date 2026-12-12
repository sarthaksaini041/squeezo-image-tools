'use client';

import { Checkbox } from '@/components/ui';

import React, { useEffect, useRef, useState } from 'react';
import { Download, ShieldCheck, AlertTriangle, Trash2, Archive } from 'lucide-react';
import {
  downloadFilesAsZip,
  formatBytes,
  readMetadata,
  removeImageMetadata,
  replaceFileExtension,
  triggerBlobDownload,
  validateImageFile,
  type DetectedFormat,
  type MetadataStripOptions,
  type MetadataSummary,
} from '@/lib/image-engine';
import { readDpi, type DpiInfo } from '@/lib/image-engine/dpi';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

interface AuditedFile {
  id: string;
  file: File;
  format: DetectedFormat;
  before: MetadataSummary;
  cleanedBlob?: Blob;
  cleanedOptionsKey?: number;
  outputFormat?: DetectedFormat;
  after?: MetadataSummary;
  outputDensity?: DpiInfo;
  methodUsed?: string;
}

// A batch owns Files for auditing, but only the visible preview needs a Blob URL.
function AuditPreview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => {
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return <img ref={ref} alt={file.name} className="max-h-60 object-contain" />;
}

function metadataOptionsKey(options: MetadataStripOptions) {
  return Number(options.stripExifGps) * 16 + Number(options.stripXmp) * 8
    + Number(options.stripIptc) * 4 + Number(options.stripComments) * 2 + Number(Boolean(options.stripIcc));
}

export function MetadataRemover() {
  const [options, setOptions] = useState<MetadataStripOptions>({
    stripExifGps: true,
    stripXmp: true,
    stripIptc: true,
    stripComments: true,
    stripIcc: false,
  });
  const [auditedFiles, setAuditedFiles] = useState<AuditedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleLoaded, setSampleLoaded] = useState(false);
  const uploadControl = useRef<HTMLDivElement>(null);
  const optionsBeforeSample = useRef<MetadataStripOptions | null>(null);

  useEffect(() => setEditorReady(true), []);

  const current = auditedFiles.find((f) => f.id === selectedId) || auditedFiles[0] || null;

  const optionsKey = metadataOptionsKey(options);
  const matchesOptions = (file: AuditedFile | null) =>
    !!file?.cleanedBlob && file.cleanedOptionsKey === optionsKey;
  const isCurrentResult = !loading && matchesOptions(current);

  const inspectFiles = async (files: File[], sample = false) => {
    if (files.length === 0) return;
    setLoading(true);
    setErrorMsg(null);
    if (!sample) trackEvent({ name: 'files_added', tool: 'remove-image-metadata', count: files.length });

    try {
      const nextEntries: AuditedFile[] = [];
      let rejectedReason: string | null = null;

      for (const file of files) {
        const val = await validateImageFile(file, ['jpeg', 'png', 'webp', 'heic', 'heif']);
        if (!val.valid) {
          rejectedReason = val.error || 'Unsupported format.';
          continue;
        }
        const summary = await readMetadata(file);
        nextEntries.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          format: val.format,
          before: summary,
        });
      }

      if (rejectedReason && nextEntries.length === 0) {
        setErrorMsg(rejectedReason);
        return;
      }

      setAuditedFiles((prev) => [...prev, ...nextEntries]);
      if (nextEntries[0]) {
        if (sample) {
          optionsBeforeSample.current = options;
          setSampleLoaded(true);
        }
        setSelectedId((cur) => cur || nextEntries[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read image metadata.');
    } finally {
      setLoading(false);
    }
  };

  const clearAudit = () => {
    setAuditedFiles([]);
    setSelectedId(null);
    setSampleLoaded(false);
    setErrorMsg(null);
    if (optionsBeforeSample.current) {
      setOptions(optionsBeforeSample.current);
      optionsBeforeSample.current = null;
    }
    requestAnimationFrame(() => uploadControl.current?.querySelector<HTMLButtonElement>('button')?.focus());
  };

  const loadSample = async () => {
    if (!editorReady || sampleLoading || loading || auditedFiles.length) return;
    setSampleLoading(true);
    setErrorMsg(null);
    try {
      const { makeMetadataSample } = await import('@/lib/image-engine/metadata-sample');
      await inspectFiles([makeMetadataSample()], true);
    } catch {
      setErrorMsg('The sample could not load. Try again or choose your own image.');
    } finally {
      setSampleLoading(false);
    }
  };

  const cleanTargetFiles = async (stripAllOverride: boolean, targetAll = false) => {
    const targets = targetAll ? auditedFiles : current ? [current] : [];
    if (targets.length === 0 || loading) return;

    setLoading(true);
    setErrorMsg(null);

    const activeOpts: MetadataStripOptions = stripAllOverride
      ? { stripExifGps: true, stripXmp: true, stripIptc: true, stripComments: true, stripIcc: true }
      : options;

    if (stripAllOverride) {
      setOptions(activeOpts);
    }

    try {
      for (const item of targets) {
        const start = performance.now();
        const res = await removeImageMetadata(item.file, item.format, activeOpts);
        const outputDensity = res.outputFormat === 'jpeg' || res.outputFormat === 'png'
          ? readDpi(new Uint8Array(await res.cleanedBlob.slice(0, 512 * 1024).arrayBuffer()), { requireBothAxes: true })
          : undefined;
        setAuditedFiles((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  cleanedBlob: res.cleanedBlob,
                  cleanedOptionsKey: metadataOptionsKey(activeOpts),
                  outputFormat: res.outputFormat,
                  after: res.afterSummary,
                  methodUsed: res.method,
                  outputDensity,
                }
              : x
          )
        );
        trackEvent({
          name: 'process_success',
          tool: 'remove-image-metadata',
          format: res.outputFormat,
          durationMs: Math.round(performance.now() - start),
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Metadata removal failed.');
      trackEvent({ name: 'process_error', tool: 'remove-image-metadata' });
    } finally {
      setLoading(false);
    }
  };

  const getCleanFilename = (item: AuditedFile) => {
    const fmt = item.outputFormat || item.format;
    const ext = fmt === 'png' ? 'png' : fmt === 'webp' ? 'webp' : 'jpg';
    return replaceFileExtension(item.file.name, ext, '-clean');
  };

  const downloadCleaned = (item: AuditedFile | null) => {
    if (loading || !item?.cleanedBlob || !matchesOptions(item)) return;
    triggerBlobDownload(item.cleanedBlob, getCleanFilename(item));
    trackEvent({ name: 'file_download', tool: 'remove-image-metadata' });
  };

  const readyFiles = auditedFiles.filter(matchesOptions);
  const cleanedCount = readyFiles.length;

  const downloadAllZip = async () => {
    const ready = readyFiles;
    if (loading || ready.length < 2) return;
    await downloadFilesAsZip(
      ready.map((f) => ({ filename: getCleanFilename(f), blob: f.cleanedBlob! })),
      'squeezo-cleaned-metadata.zip'
    );
    trackEvent({ name: 'zip_download', tool: 'remove-image-metadata', count: ready.length });
  };

  const isWideGamutIcc =
    current?.before.hasIcc &&
    current.before.iccProfileName &&
    (current.before.iccProfileName.includes('P3') ||
      current.before.iccProfileName.includes('Adobe') ||
      current.before.iccProfileName.includes('ProPhoto'));

  return (
    <div className="space-y-6">
      <div ref={uploadControl}>
        <DropZone
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
          multiple
          allowedFormats={['jpeg', 'png', 'webp', 'heic', 'heif']}
          formatHint="JPG, PNG, WebP, HEIC/HEIF (single or batch upload)"
          disabled={loading || sampleLoading || sampleLoaded}
          onFilesAccepted={(files) => void inspectFiles(files)}
        />
      </div>

      {auditedFiles.length === 1 && (
        <button
          type="button"
          className="tool-btn tool-btn--secondary tool-btn--sm"
          disabled={loading || sampleLoading}
          onClick={clearAudit}
        >
          Clear image
        </button>
      )}

      {(auditedFiles.length === 0 || sampleLoaded) && (
        <div className="space-y-1">
          <button
            type="button"
            className="tool-btn tool-btn--secondary tool-btn--sm"
            disabled={!editorReady}
            aria-disabled={!editorReady || loading || sampleLoading || auditedFiles.length > 0}
            onClick={() => void loadSample()}
          >
            {!editorReady ? 'Loading editor…' : sampleLoading ? 'Loading sample…' : sampleLoaded ? 'Sample loaded' : 'Try a sample image'}
          </button>
          <p className="editor-hint">{sampleLoaded
            ? 'This sample has a fictional location and comment. Clear it to choose your own image.'
            : 'A generated picture with a fictional location and comment. No personal photo needed.'}</p>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="tool-alert-error p-3.5 rounded-lg text-sm">
          {errorMsg}
        </div>
      )}

      {auditedFiles.length > 1 && (
        <div className="tool-panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium" style={{ color: 'var(--ink)' }}>
              Batch queue ({auditedFiles.length} files · {cleanedCount} cleaned)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void cleanTargetFiles(true, true)}
                className="tool-btn tool-btn--primary tool-btn--sm"
                data-testid="metadata-strip-batch-btn"
              >
                <Trash2 size={14} aria-hidden="true" />
                Remove supported tags ({auditedFiles.length})
              </button>
              {!loading && cleanedCount >= 2 && (
                <button
                  type="button"
                  onClick={() => void downloadAllZip()}
                  className="tool-btn tool-btn--secondary tool-btn--sm"
                  data-testid="metadata-zip-btn"
                >
                  <Archive size={14} aria-hidden="true" />
                  Download ZIP ({cleanedCount})
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={clearAudit}
                className="tool-btn tool-btn--secondary tool-btn--sm"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {auditedFiles.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedId(f.id)}
                className={`tool-chip text-xs ${current?.id === f.id ? 'is-active' : ''}`}
              >
                <span className="truncate max-w-[140px]">{f.file.name}</span>
                <span className="font-mono">
                  {matchesOptions(f) && f.after ? ` (${f.after.tagCount} tags left)` : ` (${f.before.tagCount} tags)`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {current && (
        <div className="tool-grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="tool-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-medium m-0" style={{ color: 'var(--ink)' }}>
                  Detected metadata ({current.before.tagCount} tags)
                </h2>
                <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
                  {current.format.toUpperCase()} · {formatBytes(current.file.size)}
                  {current.before.width && current.before.height
                    ? ` · ${current.before.width}×${current.before.height}px`
                    : ''}
                </span>
              </div>

              {current.before.hasGps && (
                <div
                  className="tool-alert-warn p-3.5 rounded-lg text-xs flex items-start gap-2.5"
                  data-testid="gps-warning-banner"
                >
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">GPS location found inside this image</strong>
                    <span className="font-mono">
                      Coordinates: {current.before.latitude?.toFixed(5)}, {current.before.longitude?.toFixed(5)}
                    </span>
                  </div>
                </div>
              )}

              <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded border border-black/10 bg-white space-y-1">
                  <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Camera &amp; lens
                  </span>
                  <strong className="font-normal">
                    {[current.before.cameraMake, current.before.cameraModel].filter(Boolean).join(' ') || 'None detected'}
                  </strong>
                  {current.before.lensModel && (
                    <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                      {current.before.lensModel}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded border border-black/10 bg-white space-y-1">
                  <span className="text-xs block" style={{ color: 'var(--muted)' }}>
                    Timestamp, color profile &amp; notes
                  </span>
                  <strong className="font-normal block">
                    {current.before.dateTaken || current.before.software || 'None detected'}
                  </strong>
                  <span className="text-xs block font-mono" style={{ color: 'var(--muted)' }}>
                    {current.before.iccProfileName
                      ? `Color: ${current.before.iccProfileName}`
                      : 'Color: Standard / untagged'}
                    {current.before.hasComments ? ' · Comments present' : ''}
                    {current.before.hasTrailingData ? ' · Trailing post-EOI bytes' : ''}
                  </span>
                </div>
              </div>

              {current.before.previewTags.length > 0 ? (
                <details className="metadata-tag-details rounded border border-black/10 bg-white">
                  <summary className="p-2.5 text-sm font-medium cursor-pointer">View detected tags</summary>
                  <div className="max-h-56 overflow-y-auto rounded border border-black/10 bg-white">
                    <table className="metadata-tag-table w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-black/10 bg-slate-50" style={{ color: 'var(--muted)' }}>
                          <th className="p-2 font-medium">Tag</th>
                          <th className="p-2 font-medium">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {current.before.previewTags.map((row) => (
                          <tr key={row.key} className="border-b border-black/5">
                            <td className="p-2 font-mono font-medium break-words" style={{ color: 'var(--accent-text)' }}>
                              {row.key}
                            </td>
                            <td className="p-2 break-words" style={{ color: 'var(--ink)' }}>
                              {row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ) : (
                <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
                  No EXIF, GPS, XMP, IPTC, or comment tags detected in this file.
                </p>
              )}
            </div>

            <div className="tool-panel space-y-4">
              <span className="text-sm font-medium block" style={{ color: 'var(--ink)' }}>
                Select metadata blocks to remove
              </span>
              <div className="tool-grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    disabled={loading}
                    checked={options.stripExifGps}
                    onChange={(e) => setOptions((o) => ({ ...o, stripExifGps: e.target.checked }))}
                  />
                  <span>EXIF, Camera, MPF &amp; GPS Location</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    disabled={loading}
                    checked={options.stripXmp}
                    onChange={(e) => setOptions((o) => ({ ...o, stripXmp: e.target.checked }))}
                  />
                  <span>XMP Creator &amp; Extended XMP</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    disabled={loading}
                    checked={options.stripIptc}
                    onChange={(e) => setOptions((o) => ({ ...o, stripIptc: e.target.checked }))}
                  />
                  <span>IPTC Copyright &amp; Keywords</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    disabled={loading}
                    checked={options.stripComments}
                    onChange={(e) => setOptions((o) => ({ ...o, stripComments: e.target.checked }))}
                  />
                  <span>Comments, Text Chunks &amp; Trailing Bytes</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer sm:col-span-2">
                  <Checkbox
                    disabled={loading}
                    checked={Boolean(options.stripIcc)}
                    onChange={(e) => setOptions((o) => ({ ...o, stripIcc: e.target.checked }))}
                  />
                  <span>Strip embedded ICC color profile (optional)</span>
                </label>
              </div>

              {isWideGamutIcc && options.stripIcc && (
                <div className="tool-alert-warn p-3 rounded-lg text-xs">
                  This image uses <strong>{current.before.iccProfileName}</strong>. Removing its ICC profile without converting pixels to sRGB can shift rich reds/greens slightly on wide-gamut displays.
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void cleanTargetFiles(false, false)}
                  className="tool-btn tool-btn--secondary"
                  data-testid="strip-selected-btn"
                >
                  Remove selected
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void cleanTargetFiles(true, false)}
                  className="tool-btn tool-btn--primary"
                  data-testid="strip-all-btn"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {loading ? 'Stripping...' : 'Remove supported tags'}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 tool-panel space-y-4">
            <div className="rounded-lg overflow-hidden bg-white border border-black/10 flex items-center justify-center p-2">
              <AuditPreview file={current.file} />
            </div>

            {!loading && current.cleanedBlob && !isCurrentResult && (
              <p role="status" className="editor-hint" data-testid="metadata-stale-result">
                Removal settings changed. Run removal again before downloading with these settings.
              </p>
            )}

            {isCurrentResult && current.after && current.cleanedBlob && (
              <div
                className="tool-alert-success rounded-lg p-4 space-y-3"
                data-testid="metadata-after-audit"
              >
                <div className="flex items-center gap-2 font-medium text-sm">
                  <ShieldCheck size={18} style={{ color: 'var(--accent-text)' }} />
                  <span>Post-clean verification complete</span>
                </div>
                <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                  {current.methodUsed}
                </p>
                <div className="tool-grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Tags before:</span>{' '}
                    <strong>{current.before.tagCount}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Tags after:</span>{' '}
                    <strong style={{ color: 'var(--accent-text)' }} data-testid="after-tag-count">
                      {current.after.tagCount}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>GPS after:</span>{' '}
                    <strong style={{ color: 'var(--accent-text)' }}>
                      {current.after.hasGps ? 'Detected' : current.before.hasGps ? 'No longer detected' : 'Not detected'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--muted)' }}>Output size:</span>{' '}
                    <strong>{formatBytes(current.cleanedBlob.size)}</strong>
                  </div>
                </div>

                {current.outputDensity && current.outputDensity.source !== 'none' && (
                  <p className="m-0 text-xs" data-testid="metadata-output-density">
                    Stored print density in the downloaded file: {current.outputDensity.x === current.outputDensity.y
                      ? `${current.outputDensity.x} DPI`
                      : `${current.outputDensity.x} × ${current.outputDensity.y} DPI`}.
                  </p>
                )}
                <p className="m-0 text-xs">The audit checks supported tags. Format information needed for display or printing may remain.</p>
                <button
                  type="button"
                  onClick={() => downloadCleaned(current)}
                  className="tool-btn tool-btn--primary w-full"
                  data-testid="metadata-download-btn"
                >
                  <Download size={16} aria-hidden="true" />
                  Download cleaned image
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
