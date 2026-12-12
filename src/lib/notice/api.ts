import type { FormRequirements } from '../requirements/types';
import { sanitizeRequirements } from './sanitize';

/** Set at build time. When empty, the notice reader works fully in the browser. */
export const NOTICE_API_URL = (process.env.NEXT_PUBLIC_NOTICE_API_URL ?? '').trim();

/** Same limits as the Worker, so the user hears about a problem before anything is sent. */
export const NOTICE_TEXT_LIMIT = 20_000;
export const NOTICE_IMAGE_LIMIT_BYTES = 2_000_000;

export interface AiResult {
  requirements: FormRequirements;
  /** Text read from a screenshot, so the in-browser parser can double-check it. */
  transcript?: string;
}

export class NoticeApiError extends Error {
  constructor(message: string, readonly retryable = true) {
    super(message);
    this.name = 'NoticeApiError';
  }
}

/** Sends the notice text (or a screenshot of the notice) to the AI service. Photos are never sent. */
export async function readNoticeWithAi(
  input: { text: string } | { image: string },
  signal?: AbortSignal,
): Promise<AiResult> {
  if (!NOTICE_API_URL) throw new NoticeApiError('The AI service is not set up.', false);
  signal?.throwIfAborted();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  const forward = () => controller.abort();
  signal?.addEventListener('abort', forward, { once: true });
  let response: Response;
  try {
    response = await fetch(NOTICE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError' && signal?.aborted) throw error;
    throw new NoticeApiError('The AI service could not be reached.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
  if (response.status === 429) throw new NoticeApiError('Too many requests just now. Wait a minute and try again.');
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new NoticeApiError('The AI service sent an unreadable answer.');
  }
  const body = data as { requirements?: unknown; transcript?: unknown; error?: unknown };
  if (!response.ok || !body || typeof body !== 'object') {
    throw new NoticeApiError(typeof body?.error === 'string' ? body.error : 'The AI service could not read this notice.');
  }
  return {
    requirements: sanitizeRequirements(body.requirements, 'notice-ai', 'Read by AI from your notice'),
    transcript: typeof body.transcript === 'string' ? body.transcript.slice(0, 40_000) : undefined,
  };
}

/** Shrinks a screenshot so it stays under the upload limit. Returns a JPEG data URL. */
export async function screenshotToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const maxSide of [1800, 1400, 1100, 900]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', 0.85);
      // Base64 is about 4/3 of the binary size.
      if (url.length * 0.75 <= NOTICE_IMAGE_LIMIT_BYTES) return url;
    }
  } finally {
    bitmap.close();
  }
  throw new NoticeApiError('This screenshot is too large. Crop it to the photo and signature section.', false);
}
