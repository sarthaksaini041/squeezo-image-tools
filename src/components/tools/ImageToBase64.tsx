'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { formatBytes, triggerBlobDownload, type DetectedFormat } from '@/lib/image-engine';
import { trackEvent } from '@/lib/analytics';
import { DropZone } from './shared/DropZone';

const MIME: Partial<Record<DetectedFormat, string>> = {
  jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
};
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'image/x-icon': 'ico',
};
const MAX_ENCODE_BYTES = 10 * 1024 * 1024;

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
  const [copied, setCopied] = useState(false);
  return (
    <div className="b64-block">
      <div className="b64-block__head">
        <span>{label}</span>
        <button type="button" className="tool-btn tool-btn--secondary tool-btn--sm" onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); });
        }}>
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <textarea className="b64-text font-mono" readOnly value={value} rows={3} aria-label={label} data-testid={testId}
        onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}

function Encoder() {
  const [items, setItems] = useState<Encoded[]>([]);
  const [error, setError] = useState<string | null>(null);

  const onFiles = async (files: File[], formats: DetectedFormat[]) => {
    setError(null);
    const out: Encoded[] = [];
    for (let i = 0; i < files.length; i++) {
      if (files[i].size > MAX_ENCODE_BYTES) { setError(`${files[i].name} is over 10 MB. Base64 is meant for small images such as icons and logos.`); continue; }
      const mime = MIME[formats[i]] ?? (files[i].type || 'application/octet-stream');
      const raw = await readAsDataUrl(files[i]);
      out.push({ name: files[i].name, mime, bytes: files[i].size, dataUrl: `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}` });
    }
    setItems(out);
    if (out.length) trackEvent({ name: 'process_success', tool: 'image-to-base64', count: out.length });
  };

  return (
    <div className="space-y-4">
      <DropZone accept="image/*,.svg" allowedFormats={['jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'svg']}
        formatHint="JPG, PNG, WebP, GIF, SVG, AVIF or BMP" sizeHint="Up to 10 MB" maxFiles={10} compact={items.length > 0} onFilesAccepted={onFiles} />
      {error && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{error}</p>}
      {items.map((item) => {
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
            <CopyBlock label="HTML <img>" value={`<img src="${item.dataUrl}" alt="" />`} />
            <CopyBlock label="CSS background" value={`background-image: url("${item.dataUrl}");`} />
          </div>
        );
      })}
    </div>
  );
}

function Decoder() {
  const [input, setInput] = useState('');
  const parsed = useMemo(() => {
    const text = input.trim().replace(/^["']|["']$/g, '');
    if (!text) return null;
    const match = text.match(/^data:([\w/+.-]+);base64,(.*)$/s);
    const b64 = (match ? match[2] : text).replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(b64)) return { error: 'This is not valid Base64 text.' };
    try {
      const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      let mime = match?.[1];
      if (!mime) {
        if (bytes[0] === 0xff && bytes[1] === 0xd8) mime = 'image/jpeg';
        else if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
        else if (bin.startsWith('GIF8')) mime = 'image/gif';
        else if (bin.startsWith('RIFF') && bin.slice(8, 12) === 'WEBP') mime = 'image/webp';
        else if (bin.startsWith('BM')) mime = 'image/bmp';
        else if (/^\s*<(\?xml|svg)/.test(bin)) mime = 'image/svg+xml';
        else mime = 'image/png';
      }
      // SVG can carry scripts; show it only through <img>, which never runs them.
      const blob = new Blob([bytes], { type: mime });
      return { blob, mime, url: URL.createObjectURL(blob) };
    } catch {
      return { error: 'This Base64 text could not be decoded.' };
    }
  }, [input]);
  useEffect(() => () => { if (parsed && 'url' in parsed && parsed.url) URL.revokeObjectURL(parsed.url); }, [parsed]);

  return (
    <div className="space-y-4">
      <label htmlFor="b64-input" className="editor-field__label">Paste Base64 or a data URI</label>
      <textarea id="b64-input" className="b64-text font-mono" rows={6} value={input} onChange={(e) => setInput(e.target.value)}
        placeholder="data:image/png;base64,iVBORw0KGgo…" data-testid="b64-input" />
      {parsed && 'error' in parsed && <p role="alert" className="tool-alert-error text-sm p-3 rounded-lg">{parsed.error}</p>}
      {parsed && 'url' in parsed && parsed.url && (
        <div className="b64-item">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={parsed.url} alt="Decoded image" className="b64-preview tool-checkerboard" />
          <p className="editor-hint">{parsed.mime}, {formatBytes(parsed.blob.size)}</p>
          <button type="button" className="tool-btn tool-btn--primary" onClick={() => {
            triggerBlobDownload(parsed.blob, `decoded-image.${EXT[parsed.mime] ?? 'bin'}`);
            trackEvent({ name: 'file_download', tool: 'image-to-base64', format: EXT[parsed.mime] });
          }}>
            <Download size={16} aria-hidden="true" /> Download image
          </button>
        </div>
      )}
    </div>
  );
}

export function ImageToBase64() {
  const [mode, setMode] = useState<'encode' | 'decode'>('encode');
  return (
    <div className="space-y-4">
      <div className="segmented" role="group" aria-label="Direction">
        <button type="button" aria-pressed={mode === 'encode'} onClick={() => setMode('encode')}>Image → Base64</button>
        <button type="button" aria-pressed={mode === 'decode'} onClick={() => setMode('decode')}>Base64 → Image</button>
      </div>
      {mode === 'encode' ? <Encoder /> : <Decoder />}
    </div>
  );
}
