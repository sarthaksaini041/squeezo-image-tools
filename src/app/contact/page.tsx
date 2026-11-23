import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';

export const metadata = pageMetadata(
  '/contact/',
  'Contact — Squeezo',
  'Report an issue, suggest an exam preset update, or reach the Squeezo team.',
);

const contactEmail = process.env.SQUEEZO_CONTACT_EMAIL;

export default function ContactPage() {
  return (
    <>
      <SiteHeader currentPath="/contact/" />
      <main id="top" className="subpage-main">
        <section className="tool-shell">
          <div className="wrap max-w-2xl">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" style={{ color: 'var(--ink)' }}>
                Contact
              </span>
            </nav>

            <header className="tool-header">
              <h1>Contact Squeezo</h1>
              <p className="tool-header__lead">
                Send bug reports, browser compatibility feedback, or updated official preset notifications.
              </p>
            </header>

            <div className="tool-workspace">
              {contactEmail ? (
                <a className="btn btn--primary" href={`mailto:${contactEmail}`}>
                  {contactEmail}
                </a>
              ) : (
                <p>Squeezo’s support email will be published here when it is available.</p>
              )}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
