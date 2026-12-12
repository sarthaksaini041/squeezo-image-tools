'use client';

import { useEffect, useState } from 'react';

export function OfflineTools() {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration('/').then(reg => {
      setEnabled(reg?.active?.scriptURL === location.origin + '/offline.js');
    }).catch(() => {});
  }, []);

  async function change() {
    setBusy(true);
    setStatus('');
    try {
      if (enabled) {
        const registration = await navigator.serviceWorker.getRegistration('/');
        if (registration?.active?.scriptURL === location.origin + '/offline.js') await registration.unregister();
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('squeezo-offline-')).map(key => caches.delete(key)));
        setStatus('Offline pack removed. Close other tabs to finish.');
      } else {
        if (!('serviceWorker' in navigator)) throw new Error();
        const reg = await navigator.serviceWorker.register('/offline.js', { updateViaCache: 'none' });
        const worker = reg.installing ?? reg.waiting ?? reg.active;
        if (!worker) throw new Error();
        await new Promise<void>((resolve, reject) => {
          const check = () => {
            if (worker.state === 'activated') resolve();
            else if (worker.state === 'redundant') reject();
            else if (worker.state === 'installed' && reg.active) resolve();
          };
          worker.addEventListener('statechange', check);
          check();
        });
        setStatus('Saved. Reopen this site in the same browser when offline.');
      }
      setEnabled(!enabled);
    } catch {
      setStatus('Could not update offline tools. Check your connection and browser storage permissions.');
    } finally { setBusy(false); }
  }

  if (process.env.NODE_ENV !== 'production') return null;
  return (
    <details className="offline-pack">
      <summary>Offline tools</summary>
      <p>Save the directory, crop, resize, rotate, KB compression, DPI, metadata removal, color picker and JPG ↔ PNG or WebP tools on this device. Use JPG, PNG or WebP files. Other tools and formats may need a connection.</p>
      <p>Only site resources are saved. Browsers can clear offline data to free up space.</p>
      <button className="tool-btn tool-btn--secondary" disabled={busy} onClick={change} type="button">
        {busy ? 'Updating…' : enabled ? 'Remove offline pack' : 'Save offline pack'}
      </button>
      <p role="status">{status}</p>
    </details>
  );
}
