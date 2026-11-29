'use client';

import { useEffect, useRef } from 'react';
import { ADS_ENABLED, ADSENSE_CLIENT } from '@/data/site';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * A responsive display ad in a fixed, reserved box so it never shifts the page.
 * Renders nothing until ads are enabled (NEXT_PUBLIC_ADS=1) and a slot ID is configured.
 * Placed only outside tool workspaces, after the result area or between article sections.
 */
export function AdSlot({ slot }: { slot: string | undefined }) {
  const ref = useRef<HTMLModElement>(null);

  useEffect(() => {
    if (!ADS_ENABLED || !slot || !ref.current || ref.current.dataset.adsbygoogleStatus) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ad blockers and consent refusals are expected; the reserved box simply stays empty.
    }
  }, [slot]);

  if (!ADS_ENABLED || !slot) return null;

  return (
    <aside className="ad-slot no-print" aria-label="Advertisement">
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
