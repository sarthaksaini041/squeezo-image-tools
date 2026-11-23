import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';

export const metadata = pageMetadata(
  '/privacy/',
  'Privacy Policy — Squeezo Local Image Utilities',
  'Squeezo processes image files locally inside your browser without uploading photos, signatures, or metadata to external servers.',
);

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader currentPath="/privacy/" />
      <main id="top" className="subpage-main">
        <section className="tool-shell">
          <div className="wrap max-w-3xl">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" style={{ color: 'var(--ink)' }}>
                Privacy Policy
              </span>
            </nav>

            <header className="tool-header">
              <h1>Privacy Policy</h1>
              <p className="tool-header__lead">
                Effective November 23, 2026. Images processed through Squeezo remain on your device and are never uploaded to our servers.
              </p>
            </header>

            <div className="space-y-8">
              <section className="tool-seo-section">
                <h2>1. Image handling and zero server retention</h2>
                <p>
                  All twelve Squeezo tools execute pixel decoding, compression, format conversion, metadata inspection, PDF assembly, and ZIP archiving inside your local browser session using Web Workers and Canvas APIs. We do not receive, inspect, store, or retain copies of any images you select.
                </p>
                <p className="mt-3">
                  Temporary object URLs created for before-and-after previews are revoked automatically when you switch files, reset a tool, or close the page.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>2. Local browser storage</h2>
                <p>
                  Squeezo stores a list of up to four recently visited tool identifiers inside your browser&rsquo;s <code>localStorage</code> so the homepage quick launcher can display your recent shortcuts. You can clear site data at any time through browser settings.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>3. Site analytics and performance</h2>
                <p>
                  Squeezo uses Vercel Web Analytics and Speed Insights to measure page visits and performance. These tools collect information such as the page path, referrer, browser, device type, and loading timings. We remove URL query parameters and fragments from the page URLs sent with these events.
                </p>
                <p className="mt-3">
                  Site analytics do not include the files you select, their filenames, image pixels, or embedded metadata.
                </p>
              </section>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
