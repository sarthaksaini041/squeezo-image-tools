import Link from 'next/link';
import { FORM_IMAGE_GUIDE_PATH, SITE_NAME } from '@/data/site';

export function SiteHeader({ currentPath }: { currentPath?: string }) {
  return (
    <header className="nav site-header no-print">
      <a className="skip-link" href="#top">Skip to content</a>
      <div className="wrap site-header__inner">
        <Link className="site-brand" href="/">
          <img className="site-logo" src="/squeezo-logo.png" width={36} height={36} alt="" />
          {SITE_NAME}
        </Link>
        <nav aria-label="Main" className="site-header__links">
          <Link href="/#tools">Tools</Link>
          <Link href={FORM_IMAGE_GUIDE_PATH} aria-current={currentPath === FORM_IMAGE_GUIDE_PATH ? 'page' : undefined}>
            Photo guide
          </Link>
          <Link className="site-header__about" href="/about/" aria-current={currentPath === '/about/' ? 'page' : undefined}>
            About
          </Link>
        </nav>
      </div>
    </header>
  );
}
