'use client';

import { useEffect } from 'react';
import { initWebVitalsMonitor, trackEvent } from '@/lib/analytics';

export const RECENT_TOOLS_KEY = 'brimset_recent_tools';

export function RecentToolsTracker({ slug }: { slug: string }) {
  useEffect(() => {
    trackEvent({ name: 'tool_visit', tool: slug });
    const stopVitals = initWebVitalsMonitor();
    try {
      const raw = localStorage.getItem(RECENT_TOOLS_KEY);
      const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
      const next = [slug, ...list.filter((s) => s !== slug)].slice(0, 4);
      localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage restrictions in private browsing
    }
    return () => stopVitals();
  }, [slug]);

  return null;
}
