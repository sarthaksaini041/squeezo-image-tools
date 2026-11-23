import { SITE_NAME } from '@/data/site';
import Link from 'next/link';
import { TOOLS } from '@/data/tools';
import { Button } from '@/components/ui';

export function SiteFooter() {
  const compressTools = TOOLS.filter((t) => t.category === 'compress');
  const convertDocsTools = TOOLS.filter((t) =>
    ['jpg-to-webp', 'webp-to-jpg', 'heic-to-jpg', 'image-to-pdf'].includes(t.slug)
  );
  const formsPrivacyTools = TOOLS.filter((t) =>
    ['passport-photo-maker', 'signature-resizer', 'remove-image-metadata', 'favicon-generator'].includes(t.slug)
  );

  return (
    <footer className="footer closing g2m no-print" id="contact" aria-labelledby="close-h">
      <div className="wrap">
        <div className="closing__cta close--type">
          <div className="section-head">
            <h2 id="close-h">Compress an image in seconds</h2>
            <p>Local Web Worker processing with zero accounts, server queues, or file limits.</p>
          </div>
          <Button variant="primary" size="xl" href="/tools/compress-image-to-kb/">
            Compress an image
            <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
              <path className="m-arrow__stem" d="M1 6h8" />
              <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
            </svg>
          </Button>
        </div>

        <div className="closing__links">
          <div className="grid">
            <div className="span-4 stack-4">
              <Link className="footer__mark" href="/">
                <img className="site-logo" src="/squeezo-logo.png" width={32} height={32} alt="" />
                {SITE_NAME}
              </Link>
              <p className="footer__lede">Browser image utilities for exact file sizes and clean exports.</p>
            </div>

            <div className="span-3 footer__col">
              <h3>Compress &amp; resize</h3>
              <ul>
                {compressTools.map((t) => (
                  <li key={t.slug}>
                    <Link href={t.route}>{t.shortName}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="span-3 footer__col">
              <h3>Convert &amp; PDF</h3>
              <ul>
                {convertDocsTools.map((t) => (
                  <li key={t.slug}>
                    <Link href={t.route}>{t.shortName}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="span-2 footer__col">
              <h3>Forms &amp; privacy</h3>
              <ul>
                {formsPrivacyTools.map((t) => (
                  <li key={t.slug}>
                    <Link href={t.route}>{t.shortName}</Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="footer__legal">
            <span>&copy; 2026 {SITE_NAME}</span>
            <div className="flex flex-wrap items-center gap-x-4">
              <Link href="/about/">About</Link>
              <Link href="/contact/">Contact</Link>
              <Link href="/privacy/">Privacy</Link>
              <Link href="/terms/">Terms</Link>
            </div>
            <div className="socials" />
          </div>
        </div>
      </div>
    </footer>
  );
}
