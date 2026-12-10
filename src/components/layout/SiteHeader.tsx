import Link from 'next/link';
import { Search } from 'lucide-react';
import { SITE_NAME, TOOLS_PATH } from '@/data/site';

const NAV = [
  { href: '/tools/application-kit/', label: 'Application kit' },
  { href: '/tools/compress-image-to-kb/', label: 'Compress' },
  { href: '/tools/image-resizer/', label: 'Resize' },
  { href: '/tools/remove-image-background/', label: 'Remove background' },
  { href: '/tools/passport-photo-maker/', label: 'Passport photo' },
];

export function SiteHeader({ currentPath }: { currentPath?: string }) {
  return (
    <header className="site-header no-print">
      <a className="skip-link" href="#top">Skip to content</a>
      <div className="wrap site-header__inner">
        <Link className="site-brand" href="/" prefetch={false}>
          <img className="site-logo" src="/squeezo-logo.png" width={32} height={32} alt="" />
          {SITE_NAME}
        </Link>
        <nav aria-label="Main" className="site-nav">
          {NAV.map(({ href, label }) => (
            <Link key={href} href={href} prefetch={false} aria-current={currentPath === href ? 'page' : undefined}>
              {label}
            </Link>
          ))}
          <Link className="site-nav__all" href={TOOLS_PATH} prefetch={false} aria-current={currentPath === TOOLS_PATH ? 'page' : undefined}>
            All tools
          </Link>
          <Link className="site-nav__search" href="/#tools" prefetch={false} aria-label="Search all tools">
            <Search size={20} aria-hidden="true" />
          </Link>
        </nav>
      </div>
    </header>
  );
}
