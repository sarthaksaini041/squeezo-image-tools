import { fileToCanvas, EDITOR_INPUTS } from '../../components/tools/shared/ImageEditorShell';
import { validateImageFile } from '../image-engine/magic-bytes';
import type { DetectedFormat } from '../image-engine/types';

/** Reads any supported picture (JPG, PNG, WebP, HEIC, ...) into an upright canvas. */
export async function loadImageCanvas(file: Blob): Promise<{ canvas: HTMLCanvasElement; format: DetectedFormat }> {
  const check = await validateImageFile(file, EDITOR_INPUTS);
  if (!check.valid) throw new Error(check.error ?? 'This file is not a picture the tool can open.');
  try {
    return { canvas: await fileToCanvas(file as File, check.format), format: check.format };
  } catch {
    throw new Error('This picture could not be opened. Try a complete JPG, PNG or HEIC file.');
  }
}
