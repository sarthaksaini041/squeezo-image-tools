'use client';

import { useEffect, useRef, useState } from 'react';
import { convert, defaults, readRecipe, responsivePack, sourcePreview, type Recipe } from '@/lib/image-engine/converter';
import { triggerBlobDownload } from '@/lib/image-engine/download';
import { MAX_DIMENSION } from '@/lib/image-engine/magic-bytes';
import type { DetectedFormat } from '@/lib/image-engine/types';
import { ToolSettings } from '@/components/ui/ToolSettings';
import { useImageSession } from './shared/SessionWorkspace';
import { DropZone } from './shared/DropZone';
import { BatchQueue } from './shared/BatchQueue';
import { CompareSlider } from './shared/CompareSlider';
import { useSimpleBatch } from './shared/useSimpleBatch';

const STORAGE_KEY = 'squeezo.converter.v1';
const FORMATS = { webp: 'WebP', jpeg: 'JPG', png: 'PNG' };
const INPUTS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'bmp', 'gif'];
const PRESETS: Record<string, Recipe> = {
  'Web photo': { ...defaults, maxWidth: 1600 },
  'Email photo': { ...defaults, format: 'jpeg', maxWidth: 1280 },
  'Transparent logo': { ...defaults, format: 'png' },
};

export function ImageConverter() {
  const workspace = useImageSession();
  const [baseName, setBaseName] = useState('');
  const [recipe, setRecipe] = useState(defaults);
  const [saved, setSaved] = useState<Recipe | null>(null);
  const [message, setMessage] = useState('');
  const [changed, setChanged] = useState(false);
  const [packStatus, setPackStatus] = useState('');
  const [packError, setPackError] = useState('');
  const pack = useRef<AbortController | null>(null);
  const batch = useSimpleBatch('image-converter', (file, signal) => convert(file, recipe, signal));
  const busy = batch.isProcessing || Boolean(packStatus);
  const hasItems = batch.items.length > 0;
  const { maxWidth, format, quality, background } = recipe;
  const invalid = maxWidth !== null && (!Number.isInteger(maxWidth) || maxWidth < 1 || maxWidth > MAX_DIMENSION);
  const selected = batch.activeItem;
  const prefix = baseName.trim().replace(/[^a-z0-9_-]+/gi, '-');
  const outputs = prefix ? batch.items.map((item, index) => ({
    ...item,
    outputFilename: item.outputFilename && `${prefix}-${index + 1}.${format === 'jpeg' ? 'jpg' : format}`,
  })) : batch.items;
  const settingsText = [FORMATS[format], format === 'png' ? '' : `${quality}%`, invalid ? 'Check width' : maxWidth ? `Up to ${maxWidth} px` : 'Original width'].filter(Boolean).join(' · ');

  useEffect(() => {
    try { setSaved(readRecipe(localStorage.getItem(STORAGE_KEY))); } catch { /* Storage can be blocked. */ }
    return () => pack.current?.abort();
  }, []);

  function update(next: Partial<Recipe>) {
    setRecipe({ ...recipe, ...next });
    setChanged(hasItems);
    setMessage('');
    setPackError('');
  }

  function save(value: Recipe | null) {
    try {
      if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      else localStorage.removeItem(STORAGE_KEY);
      setSaved(value);
      setMessage(value ? 'Settings saved on this device. Images and filenames are excluded.' : 'Saved recipe deleted.');
    } catch {
      setMessage('Browser storage unavailable. You can still convert images.');
    }
  }

  function apply() {
    setChanged(false);
    setPackError('');
    batch.reprocessAll();
  }

  function clear() {
    batch.clear();
    setBaseName('');
    setChanged(false);
    setPackError('');
  }

  async function downloadPack() {
    const controller = new AbortController();
    pack.current = controller;
    setPackStatus('Preparing responsive images…');
    setPackError('');
    try {
      const blob = await responsivePack(batch.items, recipe, controller.signal, setPackStatus);
      if (!controller.signal.aborted) triggerBlobDownload(blob, 'responsive-images.zip');
    } catch {
      if (!controller.signal.aborted) setPackError('Could not create the responsive ZIP. Try fewer images or a smaller width.');
    } finally {
      pack.current = null;
      setPackStatus('');
    }
  }

  return (
    <div className="space-y-5">
      <fieldset className="space-y-3 min-w-0 p-0 m-0 border-0" disabled={busy}>
        <legend className="font-medium">Convert to</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FORMATS) as Recipe['format'][]).map(value => (
            <button type="button" key={value} aria-pressed={format === value}
              className={`tool-chip min-h-11 ${format === value ? 'is-active' : ''}`}
              onClick={() => update({ format: value })}>{FORMATS[value]}</button>
          ))}
        </div>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          {format === 'jpeg' ? `Transparent areas will be filled with ${background === '#ffffff' ? 'white' : background}.` : 'Keeps transparency.'}
          {' '}Animation becomes a still image.
        </p>
      </fieldset>

      <DropZone
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/heic,image/heif,.heic,.heif"
        allowedFormats={INPUTS}
        formatHint="JPG, PNG, WebP, AVIF, HEIC, HEIF, GIF or BMP"
        compact={hasItems}
        disabled={busy || invalid || changed}
        onFilesAccepted={batch.addFiles}
      />

      <ToolSettings title="Conversion settings &amp; recipes" value={settingsText}>
        <fieldset className="mt-4 space-y-4 min-w-0 m-0 p-0 border-0" disabled={busy}>
          <div className="flex flex-wrap gap-2">
            {Object.entries(PRESETS).map(([name, preset]) => (
              <button type="button" className="tool-chip min-h-11" key={name} onClick={() => update(preset)}>{name}</button>
            ))}
            <button type="button" className="tool-chip min-h-11" onClick={() => update(defaults)}>Restore defaults</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              <span>Maximum width (px)</span>
              <input type="number" inputMode="numeric" className="tool-input" value={maxWidth ?? ''} min={1} max={MAX_DIMENSION}
                aria-invalid={invalid} placeholder="Original width" onChange={e => update({ maxWidth: e.target.value ? Number(e.target.value) : null })} />
            </label>
            {format !== 'png' && (
              <label className="space-y-1 text-sm font-medium">
                <span>Quality · {quality}%</span>
                <input type="range" className="w-full min-h-11" min={1} max={100} value={quality} onChange={e => update({ quality: Number(e.target.value) })} />
              </label>
            )}
            {format === 'jpeg' && (
              <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <input type="color" className="w-11 h-11" value={background} onChange={e => update({ background: e.target.value })} />
                Background for transparent areas
              </label>
            )}
          </div>
          <p className="text-sm">Smaller images keep their size. The height follows the original proportions.</p>
          <label className="block text-sm space-y-1">
            <span className="font-medium">Batch filename prefix (optional)</span>
            <input type="text" className="tool-input" maxLength={64} placeholder="Keep original names" value={baseName}
              autoComplete="off" onChange={event => setBaseName(event.target.value)} />
            <span className="block">{prefix ? `Example: ${prefix}-1.${format === 'jpeg' ? 'jpg' : format}` : 'Use letters, numbers, dashes or underscores.'} Responsive sets use numbered names.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="tool-btn tool-btn--secondary" disabled={invalid} onClick={() => save(recipe)}>
              {saved ? 'Replace saved recipe' : 'Save recipe locally'}
            </button>
            {saved && <>
              <button type="button" className="tool-btn tool-btn--secondary" onClick={() => update(saved)}>Use saved recipe</button>
              <button type="button" className="tool-btn tool-btn--secondary" onClick={() => save(null)}>Delete recipe</button>
            </>}
          </div>
          <p role="status" className="text-sm">{message}</p>
        </fieldset>
      </ToolSettings>

      {invalid && <p role="alert">Enter a whole width from 1 to 16,384 pixels or leave it blank.</p>}
      {changed ? (
        <div className="flex flex-wrap gap-2 items-center">
          <button className="tool-btn tool-btn--primary" type="button" onClick={apply} disabled={invalid}>Apply to {batch.items.length} {batch.items.length === 1 ? 'image' : 'images'}</button>
          <button className="tool-btn tool-btn--secondary" type="button" onClick={() => { workspace?.release(); clear(); }}>Reset</button>
          <p className="text-sm" role="status">Apply changes to rebuild downloads from the originals.</p>
        </div>
      ) : (
        <>
          <BatchQueue toolSlug="image-converter" items={outputs} isProcessing={busy}
            zipFilename="converted-images.zip" selectedCompareId={selected?.id} onSelectCompare={batch.setSelectedId}
            onCancel={() => pack.current ? pack.current.abort() : batch.cancel()}
            onRemoveItem={batch.remove} onClearAll={clear}
            retryAction={batch.items.some(i => i.status === 'cancelled' || i.status === 'error')
              ? <button className="tool-btn tool-btn--secondary" type="button" onClick={apply}>Retry batch</button> : undefined}
          />
          {hasItems && batch.items.every(item => item.status === 'done') && (
            <details className="tool-panel">
              <summary className="cursor-pointer font-medium">Responsive images for a website</summary>
              <p className="my-3 text-sm">Include the converted files plus 480, 960 and 1,440 px versions where smaller than the output. The ZIP includes sample HTML with srcset in images.txt.</p>
              <button type="button" className="tool-btn tool-btn--secondary" disabled={busy} onClick={downloadPack}>Download responsive ZIP</button>
              <p role="status" className="text-sm">{packStatus}</p>
              {packError && <p role="alert">{packError}</p>}
            </details>
          )}
          {selected?.outputBlob && (
            <div id="tool-comparison" className="tool-panel">
              <CompareSlider beforeBlob={sourcePreview(selected.originalFile)} originalBytes={selected.originalBytes}
                afterBlob={selected.outputBlob} afterLabel={FORMATS[format]} checkerboard={format !== 'jpeg'} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
