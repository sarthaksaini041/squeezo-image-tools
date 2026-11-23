export type AnalyticsEventName =
  | 'tool_visit'
  | 'files_added'
  | 'process_success'
  | 'process_error'
  | 'file_download'
  | 'zip_download'
  | 'web_vital';

export interface AnalyticsEvent {
  name: AnalyticsEventName;
  tool?: string;
  format?: string;
  durationMs?: number;
  count?: number;
  metricName?: string;
  metricValue?: number;
  errorType?: string;
  timestamp: number;
}

declare global {
  interface Window {
    __brimsetEvents?: AnalyticsEvent[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Records privacy-preserving operational telemetry without collecting image pixels,
 * filenames, EXIF tags, or personally identifiable fields.
 */
export function trackEvent(event: Omit<AnalyticsEvent, 'timestamp'>): void {
  if (typeof window === 'undefined') return;
  const record: AnalyticsEvent = { ...event, timestamp: Date.now() };
  if (!window.__brimsetEvents) {
    window.__brimsetEvents = [];
  }
  window.__brimsetEvents.push(record);
  if (window.__brimsetEvents.length > 200) {
    window.__brimsetEvents.shift();
  }
  if (typeof window.gtag === 'function') {
    window.gtag('event', event.name, {
      tool: event.tool,
      format: event.format,
      duration_ms: event.durationMs,
      item_count: event.count,
      metric_name: event.metricName,
      metric_value: event.metricValue,
    });
  }
}

export function initWebVitalsMonitor(): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const observers: PerformanceObserver[] = [];

  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) {
        trackEvent({
          name: 'web_vital',
          metricName: 'LCP',
          metricValue: Math.round(last.startTime),
        });
      }
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(lcpObs);
  } catch {
    // Unsupported metric in this browser
  }

  try {
    let clsValue = 0;
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsValue += entry.value;
        }
      }
      trackEvent({
        name: 'web_vital',
        metricName: 'CLS',
        metricValue: Number(clsValue.toFixed(4)),
      });
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
    observers.push(clsObs);
  } catch {
    // Unsupported metric in this browser
  }

  return () => {
    for (const obs of observers) obs.disconnect();
  };
}
