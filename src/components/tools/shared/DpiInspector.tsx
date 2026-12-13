'use client';

import { useEffect, useRef, useState } from 'react';
import { printLength } from './print-length';
import { readDpi, type DpiInfo } from '@/lib/image-engine/dpi';
import { validateImageFile } from '@/lib/image-engine/magic-bytes';
import { readJpegStoredDimensions } from '@/lib/image-engine/compression-estimate';

type Inspection = { name: string; dpi: DpiInfo; width: number; height: number };

export function DpiInspector() {
  const [result, setResult] = useState<Inspection | null>(null);
  const [status, setStatus] = useState('');
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  async function inspect(file: File) {
    const id = ++request.current;
    setResult(null);
    setStatus('Reading image…');
    try {
      const validation = await validateImageFile(file, ['jpeg', 'png']);
      if (!validation.valid) throw new Error('Choose a valid JPG or PNG within the 100 MB limit.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const dpi = readDpi(bytes);
      const bitmap = await createImageBitmap(file.slice(0, file.size, validation.mimeType), { imageOrientation: 'none' });
      try {
        const stored = validation.format === 'jpeg' ? readJpegStoredDimensions(bytes.subarray(0, 1_048_576)) : null;
        if (id !== request.current) return;
        if (validation.format === 'jpeg' && !stored) throw new Error('Could not read the stored JPEG dimensions.');
        setResult({ name: file.name, dpi, width: stored?.width ?? bitmap.width, height: stored?.height ?? bitmap.height });
        setStatus('');
      } finally {
        bitmap.close();
      }
    } catch (cause) {
      if (id === request.current) setStatus(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Could not read this image. Try a complete JPG or PNG.');
    }
  }

  const withDpi = result && result.dpi.x > 0 && result.dpi.y > 0;
  return (
    <div className="mt-3 space-y-2 text-sm">
      <p className="m-0">Read a JPG or PNG’s DPI and print size without changing or uploading the file.</p>
      <input aria-label="Choose image to check DPI" className="block w-full max-w-full text-sm"
        type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void inspect(file);
        }} />
      <div role="status" aria-live="polite">
        {status}
        {result && (
          <div className="space-y-1">
            <p className="m-0 font-medium break-all">{result.name}</p>
            <p className="m-0">Stored dimensions: {result.width} × {result.height} px</p>
            {withDpi ? (
              <>
                <p className="m-0">Stored DPI: {result.dpi.x === result.dpi.y ? result.dpi.x : `${result.dpi.x} × ${result.dpi.y}`}</p>
                <p className="m-0">Approximate print size: {printLength(result.width / result.dpi.x, 2)} × {printLength(result.height / result.dpi.y, 2)} in</p>
              </>
            ) : <p className="m-0">No DPI is stored. Print size depends on your print settings.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
