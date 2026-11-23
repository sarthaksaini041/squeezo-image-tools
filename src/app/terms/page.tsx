import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';

export const metadata = pageMetadata(
  '/terms/',
  'Terms of Service — Squeezo',
  'Terms governing the use of Squeezo local browser image tools, passport specifications, and examination signature presets.',
);

export default function TermsPage() {
  return (
    <>
      <SiteHeader currentPath="/terms/" />
      <main id="top" className="subpage-main">
        <section className="tool-shell">
          <div className="wrap max-w-3xl">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" style={{ color: 'var(--ink)' }}>
                Terms of Service
              </span>
            </nav>

            <header className="tool-header">
              <h1>Terms of Service</h1>
              <p className="tool-header__lead">
                Last updated November 23, 2026. By using Squeezo utilities you agree to the conditions below.
              </p>
            </header>

            <div className="space-y-8">
              <section className="tool-seo-section">
                <h2>1. Use of browser utilities</h2>
                <p>
                  Squeezo provides client-side image compression, resizing, conversion, metadata removal, PDF assembly, and icon generation free of charge on an as-is basis. You retain full ownership and responsibility for the files you process.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>2. Official passport and examination specifications</h2>
                <p>
                  Preset dimensions and KB limits for Passport Seva, UPSC, SSC, IBPS, SBI, RRB, NTA, GATE, and international visas are compiled from published official sources and tagged with a verification date. Government and exam authorities may update requirements without notice; verify your exported image against the current official application bulletin before final submission.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>3. Limitation of liability</h2>
                <p>
                  Squeezo is not liable for rejected application uploads, print misalignments caused by printer driver scaling, or data loss from unbacked source images. Keep original copies of important photographs before editing or stripping metadata.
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
