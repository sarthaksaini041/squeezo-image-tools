'use client';

import { useCallback, useState } from 'react';
import { replaceFileExtension, runImageTask, type DetectedFormat } from '@/lib/image-engine';
import { ToolSettings } from '@/components/ui/ToolSettings';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';
import { useSimpleBatch } from './shared/useSimpleBatch';

const BG_SWATCHES = [
  { label: 'White', hex: '#ffffff' },
  { label: 'Black', hex: '#000000' },
];

type Conversion = 'png-to-jpg' | 'jpg-to-png';

const CONFIG: Record<Conversion, { from: DetectedFormat; accept: string; hint: string; fromLabel: string; toLabel: string; ext: string }> = {
  'png-to-jpg': { from: 'png', accept: 'image/png,.png', hint: 'PNG files', fromLabel: 'PNG', toLabel: 'JPG', ext: 'jpg' },
  'jpg-to-png': { from: 'jpeg', accept: 'image/jpeg,.jpg,.jpeg', hint: 'JPG or JPEG files', fromLabel: 'JPG', toLabel: 'PNG', ext: 'png' },
};

interface TaskResult { blob: Blob; width: number; height: number; hasAlpha: boolean }

export function FormatConverter({ conversion }: { conversion: Conversion }) {
  const cfg = CONFIG[conversion];
  const toJpg = conversion === 'png-to-jpg';
  const [quality, setQuality] = useState(90);
  const [bgColor, setBgColor] = useState('#ffffff');

  const process = useCallback(async (file: File, signal: AbortSignal) => {
    const res = toJpg
      ? await runImageTask<TaskResult>({ type: 'compress-lossy', blob: file, format: 'jpeg', quality: quality / 100, backgroundColor: bgColor }, signal)
      : await runImageTask<TaskResult>({ type: 'resize', blob: file, scalePercent: 100, format: 'png', quality: 1 }, signal);
    return {
      blob: res.blob,
      filename: replaceFileExtension(file.name, cfg.ext),
      width: res.width,
      height: res.height,
      note: toJpg && res.hasAlpha ? `Transparent areas filled with ${bgColor === '#ffffff' ? 'white' : bgColor === '#000000' ? 'black' : bgColor}.` : undefined,
    };
  }, [bgColor, cfg.ext, quality, toJpg]);

  const batch = useSimpleBatch(conversion, process);
  const settingsChanged = batch.items.some((i) => i.status === 'done');

  return (
    <div className="space-y-6">
      <DropZone
        accept={cfg.accept}
        multiple
        allowedFormats={[cfg.from]}
        formatHint={cfg.hint}
        disabled={batch.isProcessing}
        onFilesAccepted={batch.addFiles}
      />

      {toJpg && (
        <ToolSettings title="JPG settings" value={`${quality}% quality · Fill transparency with ${BG_SWATCHES.find(s => s.hex === bgColor)?.label.toLowerCase() ?? bgColor}`}>
          <div className="tool-panel tool-grid grid-cols-1 md:grid-cols-2 gap-5 items-end">
            <fieldset className="space-y-2 min-w-0">
              <legend className="text-sm font-medium mb-2">Background for transparent areas</legend>
              <div className="flex flex-wrap items-center gap-2">
                {BG_SWATCHES.map((s) => (
                  <button key={s.hex} type="button" onClick={() => setBgColor(s.hex)} aria-pressed={bgColor === s.hex}
                    className={`tool-chip ${bgColor === s.hex ? 'is-active' : ''}`}>
                    <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border border-black/25" style={{ background: s.hex }} />
                    {s.label}
                  </button>
                ))}
                <label className="flex items-center gap-2 text-sm" style={{ color: 'var(--muted)' }}>
                  Custom
                  <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)}
                    aria-label="Custom background color" className="w-10 h-9 rounded border border-black/20 bg-white cursor-pointer" />
                </label>
              </div>
            </fieldset>
            <div className="space-y-2 min-w-0">
              <div className="flex justify-between text-sm">
                <label htmlFor={`${conversion}-q`} className="font-medium">JPG quality</label>
                <span className="font-mono">{quality}%</span>
              </div>
              <input id={`${conversion}-q`} type="range" min={50} max={100} value={quality}
                onChange={(e) => setQuality(Number(e.target.value))} className="w-full" />
            </div>
          </div>
        </ToolSettings>
      )}

      <BatchQueue
        toolSlug={conversion}
        items={batch.items}
        isProcessing={batch.isProcessing}
        zipFilename={`squeezo-${conversion}.zip`}
        selectedCompareId={batch.selectedId}
        onSelectCompare={batch.setSelectedId}
        retryAction={toJpg && settingsChanged ? (
          <button type="button" onClick={batch.reprocessAll} className="tool-btn tool-btn--secondary tool-btn--sm">Apply new settings</button>
        ) : undefined}
        onCancel={batch.cancel}
        onRemoveItem={batch.remove}
        onClearAll={batch.clear}
      />

      {batch.activeItem?.outputBlob && (
        <div id="tool-comparison" className="tool-panel">
          <CompareSlider beforeBlob={batch.activeItem.originalFile} afterBlob={batch.activeItem.outputBlob} beforeLabel={cfg.fromLabel} afterLabel={cfg.toLabel} />
        </div>
      )}
    </div>
  );
}
