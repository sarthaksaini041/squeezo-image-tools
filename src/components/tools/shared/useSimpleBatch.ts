'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { runBatchWithConcurrency, type BatchItemResult } from '@/lib/image-engine';
import { cancelPendingBatchItems } from '@/lib/image-engine/batch-state';
import { trackEvent } from '@/lib/analytics';

export interface SimpleResult {
  blob: Blob;
  filename: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  note?: string;
  warning?: string;
}

export type SimpleProcessor = (file: File, signal: AbortSignal) => Promise<SimpleResult>;

/**
 * Queue state for tools that turn each input file into one output file.
 * Snapshot the settings at the beginning of each run so a batch stays consistent.
 */
export function useSimpleBatch(toolSlug: string, process: SimpleProcessor) {
  const [items, setItems] = useState<BatchItemResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const processRef = useRef(process);
  useEffect(() => { processRef.current = process; }, [process]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(async (batch: BatchItemResult[]) => {
    if (!batch.length) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsProcessing(true);
    const processBatchItem = processRef.current;

    await runBatchWithConcurrency(
      batch,
      async (item) => {
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x)));
        const start = performance.now();
        const result = await processBatchItem(item.originalFile, ctrl.signal);
        ctrl.signal.throwIfAborted();
        trackEvent({ name: 'process_success', tool: toolSlug, durationMs: Math.round(performance.now() - start) });
        return result;
      },
      {
        signal: ctrl.signal,
        onItemComplete: (index, res) => {
          const id = batch[index].id;
          setItems((prev) => prev.map((x) => (x.id === id ? {
            ...x,
            status: 'done',
            outputBlob: res.blob,
            outputFilename: res.filename,
            outputBytes: res.blob.size,
            originalWidth: res.originalWidth ?? res.width,
            originalHeight: res.originalHeight ?? res.height,
            outputWidth: res.width,
            outputHeight: res.height,
            meta: { note: res.note, warning: res.warning },
          } : x)));
          setSelectedId((current) => current ?? id);
        },
        onItemError: (index, err) => {
          if (ctrl.signal.aborted) return;
          const id = batch[index].id;
          trackEvent({ name: 'process_error', tool: toolSlug, errorType: err.message.slice(0, 60) });
          setItems((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'error', error: err.message } : x)));
        },
      },
    );
    if (abortRef.current === ctrl) setIsProcessing(false);
  }, [toolSlug]);

  const addFiles = useCallback((files: File[]) => {
    trackEvent({ name: 'files_added', tool: toolSlug, count: files.length });
    const created: BatchItemResult[] = files.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
      originalFile: file,
      originalBytes: file.size,
      status: 'queued',
    }));
    setItems((prev) => [...prev, ...created]);
    void run(created);
  }, [run, toolSlug]);

  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const reprocessAll = useCallback(() => {
    const reset = itemsRef.current.map((i) => ({ ...i, status: 'queued' as const, error: undefined }));
    setItems(reset);
    void run(reset);
  }, [run]);

  return {
    items,
    isProcessing,
    selectedId,
    setSelectedId,
    addFiles,
    reprocessAll,
    cancel: () => { abortRef.current?.abort(); setIsProcessing(false); setItems(cancelPendingBatchItems); },
    remove: (id: string) => setItems((prev) => prev.filter((x) => x.id !== id)),
    clear: () => { abortRef.current?.abort(); setIsProcessing(false); setItems([]); setSelectedId(null); },
    activeItem: items.find((i) => i.id === selectedId && i.status === 'done') ?? items.find((i) => i.status === 'done'),
  };
}
