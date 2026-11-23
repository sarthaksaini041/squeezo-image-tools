import Link from 'next/link';
import { FORM_IMAGE_GUIDE_PATH, SITE_NAME } from '@/data/site';

export function SiteFooter() {
  return (
    <footer className="site-footer no-print">
      <div className="wrap site-footer__inner">
        <div className="site-footer__identity">
          <Link className="site-brand" href="/">
            <img className="site-logo" src="/squeezo-logo.png" width={32} height={32} alt="" />
            {SITE_NAME}
          </Link>
          <p>Image tools that run on your device.</p>
        </div>
        <nav aria-label="Footer" className="site-footer__links">
          <Link href="/#tools">All tools</Link>
          <Link href={FORM_IMAGE_GUIDE_PATH}>Photo guide</Link>
          <Link href="/about/">About</Link>
          <Link href="/contact/">Contact</Link>
          <Link href="/privacy/">Privacy</Link>
          <Link href="/terms/">Terms</Link>
        </nav>
        <small className="site-footer__copyright">© 2026 {SITE_NAME}</small>
      </div>
    </footer>
  );
}
