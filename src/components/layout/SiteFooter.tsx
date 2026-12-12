import { OfflineTools } from './OfflineTools';
import Link from 'next/link';
import { FORM_IMAGE_GUIDE_PATH, SITE_NAME, TOOLS_PATH } from '@/data/site';
import { TOOL_CATEGORIES, TOOLS } from '@/data/tools';

export function SiteFooter() {
  return (
    <footer className="site-footer no-print">
      <div className="wrap">
        <div className="site-footer__grid">
          <div className="site-footer__identity">
            <Link className="site-brand" href="/" prefetch={false}>
              <img className="site-logo" src="/squeezo-logo.png" width={32} height={32} alt="" />
              {SITE_NAME}
            </Link>
            <p>Image and PDF tools for your browser. No account needed.</p>
          </div>
          {TOOL_CATEGORIES.map((category) => (
            <nav className="site-footer__col" key={category.id} aria-labelledby={`footer-${category.id}`}>
              <h2 id={`footer-${category.id}`}>{category.label}</h2>
              <ul>
                {TOOLS.filter((tool) => tool.category === category.id).map((tool) => (
                  <li key={tool.slug}>
                    <Link href={tool.route} prefetch={false}>{tool.shortName}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <OfflineTools />
        <div className="site-footer__base">
          <small>© {new Date().getFullYear()} {SITE_NAME}</small>
          <nav aria-label="Site">
            <Link href={TOOLS_PATH} prefetch={false}>All tools</Link>
            <Link href={FORM_IMAGE_GUIDE_PATH} prefetch={false}>Photo upload guide</Link>
            <Link href="/about/" prefetch={false}>About</Link>
            <Link href="/contact/" prefetch={false}>Contact</Link>
            <Link href="/privacy/" prefetch={false}>Privacy</Link>
            <Link href="/terms/" prefetch={false}>Terms</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
