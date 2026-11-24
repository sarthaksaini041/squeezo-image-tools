export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function calcSavingsPercent(originalBytes: number, outputBytes: number): number {
  if (originalBytes <= 0) return 0;
  return Math.round(((originalBytes - outputBytes) / originalBytes) * 100);
}

export function replaceFileExtension(filename: string, newExt: string, suffix = ''): string {
  const dotIdx = filename.lastIndexOf('.');
  const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const cleanExt = newExt.replace(/^\./, '');
  return `${base}${suffix}.${cleanExt}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

const PRECOMPRESSED_EXTENSIONS = /\.(jpe?g|png|webp|gif|pdf|ico|avif|heic|heif|zip)$/i;

export async function downloadFilesAsZip(
  entries: Array<{ filename: string; blob: Blob }>,
  zipFilename: string
): Promise<void> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const reservedNames = new Set(entries.map(({ filename }) => filename.toLowerCase()));
  const nextSuffix = new Map<string, number>();

  for (const entry of entries) {
    let finalName = entry.filename;
    const key = finalName.toLowerCase();
    if (usedNames.has(key)) {
      const dot = finalName.lastIndexOf('.');
      const base = dot > 0 ? finalName.slice(0, dot) : finalName;
      const extension = dot > 0 ? finalName.slice(dot) : '';
      let suffix = nextSuffix.get(key) ?? 2;
      do {
        finalName = `${base}-${suffix++}${extension}`;
      } while (usedNames.has(finalName.toLowerCase()) || reservedNames.has(finalName.toLowerCase()));
      nextSuffix.set(key, suffix);
    }
    usedNames.add(finalName.toLowerCase());
    const isBinaryPrecompressed = PRECOMPRESSED_EXTENSIONS.test(finalName);
    zip.file(finalName, entry.blob, {
      compression: isBinaryPrecompressed ? 'STORE' : 'DEFLATE',
      compressionOptions: isBinaryPrecompressed ? undefined : { level: 6 },
    });
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, zipFilename);
}
