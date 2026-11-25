import type { WorkerTaskPayload } from './worker';

export function getSafeConcurrency(): number {
  if (typeof navigator === 'undefined') return 2;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) {
    return 1;
  }
  const cores = navigator.hardwareConcurrency || 2;
  return Math.max(1, Math.min(cores - 1, 3));
}

function canUseOffscreenWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined'
  );
}

class WorkerTaskError extends Error {}

interface WorkerSlot {
  worker: Worker;
  active: number;
  pending: Map<string, { resolve: (val: unknown) => void; reject: (err: Error) => void }>;
}

const pool: WorkerSlot[] = [];
let workerInitFailed = false;
let reqCounter = 0;

function acquireLeastLoadedSlot(): WorkerSlot | null {
  if (workerInitFailed || !canUseOffscreenWorker()) return null;

  const targetSize = getSafeConcurrency();
  // Reuse an idle slot first before spawning additional workers up to pool capacity
  const idleSlot = pool.find((s) => s.active === 0);
  if (idleSlot) return idleSlot;

  if (pool.length < targetSize) {
    try {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const slot: WorkerSlot = {
        worker,
        active: 0,
        pending: new Map(),
      };
      worker.onmessage = (
        event: MessageEvent<{ id: string; ok: boolean; result?: unknown; error?: string }>
      ) => {
        const entry = slot.pending.get(event.data.id);
        if (!entry) return;
        slot.pending.delete(event.data.id);
        slot.active = Math.max(0, slot.active - 1);
        if (event.data.ok) entry.resolve(event.data.result);
        else entry.reject(new WorkerTaskError(event.data.error || 'Worker task failed.'));
      };
      worker.onerror = () => {
        worker.terminate();
        const idx = pool.indexOf(slot);
        if (idx >= 0) pool.splice(idx, 1);
        if (pool.length === 0) workerInitFailed = true;
        for (const [, entry] of slot.pending) {
          entry.reject(new Error('Worker failed to initialize.'));
        }
        slot.pending.clear();
      };
      pool.push(slot);
      return slot;
    } catch {
      if (pool.length === 0) workerInitFailed = true;
      return pool[0] || null;
    }
  }

  // Pick least loaded worker slot
  let best = pool[0];
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].active < best.active) {
      best = pool[i];
    }
  }
  return best || null;
}

export async function runImageTask<T = unknown>(
  payload: WorkerTaskPayload,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  // SVG blobs require DOM main-thread vector rasterization; execute directly if SVG
  const isSvgBlob = payload.blob.type === 'image/svg+xml';
  const slot = isSvgBlob ? null : acquireLeastLoadedSlot();

  if (slot) {
    const id = `job_${++reqCounter}`;
    try {
      return await new Promise<T>((resolve, reject) => {
        const onAbort = () => {
          if (!slot.pending.delete(id)) return;
          slot.active = Math.max(0, slot.active - 1);
          if (slot.active === 0) {
            slot.worker.terminate();
            const index = pool.indexOf(slot);
            if (index >= 0) pool.splice(index, 1);
          }
          reject(new DOMException('Cancelled', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        slot.active += 1;
        slot.pending.set(id, {
          resolve: (val) => {
            signal?.removeEventListener('abort', onAbort);
            resolve(val as T);
          },
          reject: (err) => {
            signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
        });
        slot.worker.postMessage({ id, payload });
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (payload.type === 'compress-kb' && err instanceof WorkerTaskError) throw err;
      // Seamless fallback to main-thread chunked execution when a codec/browser feature requires main thread
    }
  }

  const { executeImageTask } = await import('./worker');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  return (await executeImageTask(payload)) as T;
}

export async function runBatchWithConcurrency<TInput, TResult>(
  items: TInput[],
  workerFn: (item: TInput, index: number) => Promise<TResult>,
  options: {
    concurrency?: number;
    signal?: AbortSignal;
    onItemComplete?: (index: number, result: TResult) => void;
    onItemError?: (index: number, error: Error) => void;
  } = {}
): Promise<void> {
  const concurrency = options.concurrency ?? getSafeConcurrency();
  let nextIdx = 0;

  async function next(): Promise<void> {
    while (nextIdx < items.length) {
      if (options.signal?.aborted) return;
      const current = nextIdx++;
      try {
        const result = await workerFn(items[current], current);
        if (options.signal?.aborted) return;
        options.onItemComplete?.(current, result);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        options.onItemError?.(
          current,
          err instanceof Error ? err : new Error('Processing failed.')
        );
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(lanes);
}
