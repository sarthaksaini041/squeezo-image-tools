/**
 * Async doors into the heavy code (picture decoding, face detection, encoders, PDF engine).
 * Components import from here so none of it is in a page's first-load JavaScript; each module
 * is fetched the first time a file is added or a result is downloaded.
 */
import type * as Process from './process';
import type * as Analyze from '../photo-check/analyze';
import type * as Detector from '../photo-check/face-detector';
import type * as Fix from '../photo-check/fix';
import type * as Load from './load';

export async function loadImageCanvas(...a: Parameters<typeof Load.loadImageCanvas>) {
  return (await import('./load')).loadImageCanvas(...a);
}
export async function detectFaces(...a: Parameters<typeof Detector.detectFaces>) {
  return (await import('../photo-check/face-detector')).detectFaces(...a);
}
export async function analyzeCanvas(...a: Parameters<typeof Analyze.analyzeCanvas>) {
  return (await import('../photo-check/analyze')).analyzeCanvas(...a);
}
export async function blobToCanvas(...a: Parameters<typeof Fix.blobToCanvas>) {
  return (await import('../photo-check/fix')).blobToCanvas(...a);
}
export async function renderPhoto(...a: Parameters<typeof Process.renderPhoto>) {
  return (await import('./process')).renderPhoto(...a);
}
export async function preparePhoto(...a: Parameters<typeof Process.preparePhoto>) {
  return (await import('./process')).preparePhoto(...a);
}
export async function prepareInkSource(...a: Parameters<typeof Process.prepareInkSource>) {
  return (await import('./process')).prepareInkSource(...a);
}
export async function renderInk(...a: Parameters<typeof Process.renderInk>) {
  return (await import('./process')).renderInk(...a);
}
export async function processDocument(...a: Parameters<typeof Process.processDocument>) {
  return (await import('./process')).processDocument(...a);
}
export async function downloadFilesAsZip(...a: Parameters<typeof import('../image-engine/download').downloadFilesAsZip>) {
  return (await import('../image-engine/download')).downloadFilesAsZip(...a);
}
