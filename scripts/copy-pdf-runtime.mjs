import { cp, mkdir, rm } from 'node:fs/promises';

// pdf.js loads its worker, fonts, CMaps and image decoders at runtime, so they are served from
// /pdfjs/ on our own origin (the CSP only allows 'self' scripts and workers).
const destination = new URL('../public/pdfjs/', import.meta.url);
const root = new URL('../node_modules/pdfjs-dist/', import.meta.url);

await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(new URL('legacy/build/pdf.worker.min.mjs', root), new URL('pdf.worker.min.mjs', destination));
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(new URL(`${dir}/`, root), new URL(`${dir}/`, destination), { recursive: true });
}
