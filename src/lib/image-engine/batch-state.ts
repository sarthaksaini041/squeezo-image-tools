import type { BatchItemResult } from './types';

export function cancelPendingBatchItems(items: BatchItemResult[]): BatchItemResult[] {
  return items.map((item) =>
    item.status === 'queued' || item.status === 'processing' ? { ...item, status: 'cancelled' } : item
  );
}
