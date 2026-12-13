'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { formatBytes, replaceFileExtension, triggerBlobDownload, type DetectedFormat } from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { MAX_BASE64_IMAGE_BYTES, parseBase64Image, svgPreviewProblem } from '@/lib/base64-image';
import { DropZone } from './shared/DropZone';

const MIME: Partial<Record<DetectedFormat, string>> = {
  jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
};

interface Encoded { name: string; mime: string; dataUrl: string; bytes: number }

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function CopyBlock({ label, value, testId }: { label: string; value: string; testId?: string }) {
  const output = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  return (
    <div className="b64-block">
      <div className="b64-block__head">
        <span>{label}</span>
        <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" aria-label={`Copy ${label}`} onClick={async () => {
          setCopied(false);
          setManual(false);
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          } catch {
            output.current?.focus({ preventScroll: true });
            output.current?.select();
            setManual(true);
          }
        }}>
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {manual && <p className="editor-hint" role="status">Automatic copy isn’t available. The text is selected; use your device’s Copy command.</p>}
      <textarea ref={output} className="b64-text font-mono" readOnly value={value} rows={3} aria-label={label} data-testid={testId}
        onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}

function Base64Budget({ items }: { items: Encoded[] }) {
  const [direction, setDirection] = useState('cap');
  const [cap, setCap] = useState('1024');
  const [bytes, setBytes] = useState('100');
  const [mime, setMime] = useState('');
  // The native details panel can be used before JS arrives. Preserve early edits
  // and wait to allow direction changes until the input label can change too.
  const countAs = useRef<HTMLSelectElement>(null);
  const amount = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (amount.current) setCap(amount.current.value);
    if (countAs.current) setMime(countAs.current.value);
    setReady(true);
  }, []);
  const prefix = mime ? `data:${mime};base64,`.length : 0;
  const reverse = direction === 'cap';
  const raw = reverse ? cap : bytes;
  const n = /^\d{1,9}$/.test(raw) ? Number(raw) : null;
  const fmt = (v: number) => v.toLocaleString('en-US');
  const available = n !== null ? Math.max(0, n - prefix) : 0;
  const limit = 3 * Math.floor(available / 4);
  const fit = (length: number, budget: number) => {
    const diff = budget - length;
    return `${fmt(length)} characters · ${diff === 0 ? 'exact fit' : fmt(Math.abs(diff)) + (diff > 0 ? ' left' : ' over')}`;
  };
  return <details className="tool-panel">
    <summary className="cursor-pointer font-medium">Plan a Base64 size budget</summary>
    <p className="editor-hint mt-2">Check a field’s character limit before encoding. Counts standard padded Base64 on one line, without HTML, CSS or JSON wrapping.</p>
    <label className="mt-2 block">Calculate
      <select aria-label="Calculate" disabled={!ready} className="tool-input" value={direction} onChange={e => setDirection(e.target.value)}>
        <option value="cap">Maximum file bytes from a character limit</option>
        <option value="bytes">Encoded characters from file bytes</option>
      </select>
    </label>
    <label className="mt-2 block">Count as
      <select aria-label="Count as" ref={countAs} className="tool-input" defaultValue="" onChange={e => setMime(e.target.value)}>
        <option value="">Base64 text only</option>
        {Object.values(MIME).map(m => <option key={m} value={m}>{m} data URI</option>)}
      </select>
    </label>
    <label className="mt-2 block">{reverse ? 'Character limit' : 'Original file bytes'}
      <input className="tool-input" type="text" ref={amount} key={direction} inputMode="numeric" defaultValue={raw} onChange={e => (reverse ? setCap : setBytes)(e.target.value)} />
    </label>
    <p role="status" className="mt-2">{!ready ? 'Loading calculator…' : n === null ? 'Enter a whole number from 0 to 999,999,999 without separators.' :
      reverse ? n < prefix ? `The ${prefix}-character data URI prefix alone exceeds this limit.` :
      `Maximum file size: ${fmt(limit)} bytes. ${prefix} characters used by the prefix.` :
      `Encoded length: ${fmt(prefix + 4 * Math.ceil(n / 3))} characters, including ${prefix} prefix characters.`}</p>
    {ready && reverse && n !== null && items.length > 0 && (
      <div aria-live="polite" className="mt-2 text-sm">
        <strong>Your results vs. the {fmt(n)}-character limit</strong>
        <p className="editor-hint">Each output is checked separately using its actual prefix, regardless of the planner format above.</p>
        {items.map(({ name, dataUrl }, i) => (
          <div key={i} className="mt-2">
            <strong className="break-all">{name}</strong>
            <p>Base64 only: {fit(dataUrl.length - dataUrl.indexOf(',') - 1, n)}</p>
            <p>Data URI: {fit(dataUrl.length, n)}</p>
          </div>
        ))}
      </div>
    )}
    <p className="editor-hint mt-2">This is a size calculation, not an upload limit. The encoder accepts files up to 10 MiB each.</p>
  </details>;
}

function Encoder({ showResults, items, setItems }: {
  showResults: boolean; items: Encoded[]; setItems: (next: Encoded[]) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState<string | null>(null);

  const encoding = useRef(false);
  const sampleButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [sampleLoaded, setSampleLoaded] = useState(false);

  const onFiles = async (files: File[], formats: DetectedFormat[], sample = false) => {
    if (encoding.current) return;
    encoding.current = true;
    setBusy(true);
    try {
      setError(null);
      const out: Encoded[] = [];
      for (let i = 0; i < files.length; i++) {
        if (files[i].size > MAX_BASE64_IMAGE_BYTES) { setError(`${files[i].name} is over 10 MB. Base64 is meant for small images such as icons and logos.`); continue; }
        const mime = MIME[formats[i]] ?? (files[i].type || 'application/octet-stream');
        const raw = await readAsDataUrl(files[i]);
        out.push({ name: files[i].name, mime, bytes: files[i].size, dataUrl: `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}` });
      }
      setItems(out);
      setSampleLoaded(sample && out.length > 0);
      if (out.length && !sample) trackEvent({ name: 'process_success', tool: 'image-to-base64', count: out.length });
    } catch {
      setError('This image could not be read. Try again or choose another image.');
    } finally {
      encoding.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DropZone accept="image/*,.svg" allowedFormats={['jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'svg']}
        formatHint="JPG, PNG, WebP, GIF, SVG, AVIF or BMP" sizeHint="Up to 10 MB" maxFiles={10} compact={items.length > 0} disabled={busy} onFilesAccepted={onFiles} />
      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      {(items.length === 0 || sampleLoaded) && <button type="button" ref={sampleButton} disabled={!ready} aria-disabled={!ready || busy || sampleLoaded} className="tool-btn tool-btn--secondary" onClick={() => {
        if (sampleLoaded || encoding.current) return;
        const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAYAAABWKLW/AAAAMklEQVR4AQEnANj/ACVj6wAlY+v/JWPrAAAlY+v/JWPr/yVj6/8AJWPrACVj6/8lY+sAV8ISByTlCAMAAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
        const sample = new File([bytes], 'sample-blue-cross.png', { type: 'image/png' });
        void onFiles([sample], ['png'], true);
      }}>{!ready ? 'Loading sample control…' : sampleLoaded ? 'Sample loaded' : 'Try a 3 × 3 PNG sample'}</button>}
      {items.length > 0 && <button type="button" disabled={busy} className="tool-btn tool-btn--secondary ml-2" onClick={() => {
        if (encoding.current) return;
        setItems([]);
        setError(null);
        setSampleLoaded(false);
        requestAnimationFrame(() => sampleButton.current?.focus());
      }}>Clear results</button>}
      {showResults && items.map((item) => {
        const b64 = item.dataUrl.slice(item.dataUrl.indexOf(',') + 1);
        return (
          <div key={item.name + item.bytes} className="b64-item">
            <div className="b64-item__head">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.dataUrl} alt="" className="b64-thumb tool-checkerboard" />
              <div>
                <strong>{item.name}</strong>
                <p className="editor-hint">{formatBytes(item.bytes)} file → {formatBytes(b64.length)} as Base64 (+{Math.round((b64.length / item.bytes - 1) * 100)}%)</p>
              </div>
            </div>
            <CopyBlock label="Data URI" value={item.dataUrl} testId="b64-data-uri" />
            <CopyBlock label="Base64 only" value={b64} />
            <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => {
              // Allocate a text Blob only on demand. Each input is capped at 10 MiB.
              triggerBlobDownload(new Blob([b64], { type: 'text/plain;charset=utf-8' }),
                replaceFileExtension(item.name, 'txt', '-base64'));
            }}><Download size={15} aria-hidden="true" />Download Base64 text</button>
            <p className="editor-hint">Saves one line of raw Base64 as .txt, with no data URI prefix or line break.</p>
            <CopyBlock label="HTML <img>" value={`<img src="${item.dataUrl}" alt="" />`} />
            <CopyBlock label="CSS background" value={`background-image: url("${item.dataUrl}");`} />
          </div>
        );
      })}
    </div>
  );
}

function Decoder({ input, setInput }: { input: string; setInput: (value: string) => void }) {
  const parsed = useMemo(() => {
    const result = parseBase64Image(input);
    if (result && !('error' in result) && result.ext === 'svg') {
      const error = svgPreviewProblem(result.bytes);
      if (error) return { error };
    }
    return result;
  }, [input]);
  const [preview, setPreview] = useState<{ input: typeof parsed; url: string; blob: Blob } | null>(null);
  const [loaded, setLoaded] = useState<{ url: string; valid: boolean } | null>(null);
  useEffect(() => {
    if (!parsed || 'error' in parsed) {
      setPreview(null);
      setLoaded(null);
      return;
    }
    const blob = new Blob([parsed.bytes], { type: parsed.mime });
    const url = URL.createObjectURL(blob);
    setPreview({ input: parsed, url, blob });
    return () => URL.revokeObjectURL(url);
  }, [parsed]);

  return (
    <div className="space-y-4">
      <label htmlFor="b64-input" className="editor-field__label">Paste Base64 or a data URI</label>
      <textarea id="b64-input" className="b64-text font-mono" rows={6} value={input} onChange={(e) => setInput(e.target.value)}
        placeholder="data:image/png;base64,iVBORw0KGgo…" data-testid="b64-input" />
      {parsed && 'error' in parsed && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{parsed.error}</p>}
      {parsed && !('error' in parsed) && preview && preview.input === parsed && (
        <div className="b64-item">
          {parsed.mismatch && <p className="tool-alert-warn" role="status">The data URI label doesn’t match the image bytes. Using {parsed.mime}.</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.url} alt="Decoded image" className="b64-preview tool-checkerboard"
            hidden={loaded?.url === preview.url && !loaded.valid}
            onLoad={(e) => setLoaded({ url: preview.url, valid: e.currentTarget.naturalWidth > 0 })}
            onError={() => setLoaded({ url: preview.url, valid: false })} />
          {loaded?.url === preview.url && !loaded.valid ? (
            <p role="alert" className="tool-alert-error">The image header looks like {parsed.mime}, but the browser couldn’t open the file. It may be incomplete, damaged or unsupported by this browser.</p>
          ) : (
            <p className="editor-hint">{parsed.mime}, {formatBytes(preview.blob.size)}</p>
          )}
          {parsed.ext === 'svg' ? (
            <p className="editor-hint">SVG preview only. This tool doesn’t sanitize or download standalone SVG files.</p>
          ) : (
            <button type="button" className="tool-btn tool-btn--primary"
              disabled={loaded?.url !== preview.url || !loaded.valid}
              onClick={() => {
                triggerBlobDownload(preview.blob, `decoded-image.${parsed.ext}`);
                trackEvent({ name: 'file_download', tool: 'image-to-base64', format: parsed.ext });
              }}>
              <Download size={16} aria-hidden="true" /> Download image
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ImageToBase64() {
  const [items, setItems] = useState<Encoded[]>([]);
  const [mode, setMode] = useState<'encode' | 'decode'>('encode');
  // Keep the paste in this mounted tool only. Preview and download state reset on mode change.
  const [decodeInput, setDecodeInput] = useState('');
  return (
    <div className="space-y-4">
      <div className="segmented" role="group" aria-label="Direction">
        <button type="button" aria-pressed={mode === 'encode'} onClick={() => setMode('encode')}>Image → Base64</button>
        <button type="button" aria-pressed={mode === 'decode'} onClick={() => setMode('decode')}>Base64 → Image</button>
      </div>
      <div hidden={mode !== 'encode'}><Encoder items={items} setItems={setItems} showResults={mode === 'encode'} /></div>
      {mode === 'decode' && <Decoder input={decodeInput} setInput={setDecodeInput} />}
      <Base64Budget items={mode === 'encode' ? items : []} />
    </div>
  );
}
