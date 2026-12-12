// Generate a closed list of public, versioned files from the static export.
// Dynamic requests, model weights, documents and user-selected files never enter this cache.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const pages = ['/', '/tools/', '/tools/images/', ...[
  'crop-image', 'image-resizer', 'compress-image-to-kb', 'rotate-image',
  'jpg-to-webp', 'webp-to-jpg', 'jpg-to-png', 'png-to-jpg', 'change-image-dpi',
  'remove-image-metadata', 'image-color-picker',
].map(slug => '/tools/' + slug + '/')];
const files = new Set(['/squeezo-logo.png']);
for (const page of pages) {
  const html = await readFile('out' + page + 'index.html', 'utf8');
  files.add(page);
  files.add(page + 'index.txt');
  for (const [_, path] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+\.(?:js|css|woff2))"/g)) {
    files.add(path);
  }
}
// Include the shared worker, async encoders and ZIP chunks. Skip AI, PDF and HEIC runtimes.
for (const file of await readdir('out/_next/static/chunks')) {
  if (!file.endsWith('.js')) continue;
  const path = '/_next/static/chunks/' + file;
  if ((await readFile('out' + path)).length < 600_000) files.add(path);
}
for (const file of await readdir('out/wasm')) if (file.endsWith('.wasm')) files.add('/wasm/' + file);
const hash = createHash('sha256');
let bytes = 0;
for (const file of files) {
  const data = await readFile('out' + file + (file.endsWith('/') ? 'index.html' : ''));
  bytes += data.length;
  hash.update(file).update(data);
}
const source = await readFile('scripts/offline-worker.js', 'utf8');
const version = hash.update(source).digest('hex').slice(0, 16);
await writeFile('out/offline.js', 'const VERSION=' + JSON.stringify(version) + ', FILES=' + JSON.stringify([...files]) + ';\n' + source);
console.log('Offline pack:', files.size, 'static resources,', bytes, 'bytes before compression');
