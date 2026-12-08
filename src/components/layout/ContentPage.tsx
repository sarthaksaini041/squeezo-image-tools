import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

interface ContentPageProps {
  path: string;
  crumb: string;
  title: string;
  lead?: ReactNode;
  children: ReactNode;
  after?: ReactNode;
}

/** Shared layout for reading pages: about, policies, contact and guides. */
export function ContentPage({ path, crumb, title, lead, children, after }: ContentPageProps) {
  return (
    <>
      <SiteHeader currentPath={path} />
      <main id="top" tabIndex={-1}>
        <div className="wrap page-shell">
          <nav className="tool-breadcrumb" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{crumb}</span>
          </nav>
          <header className="tool-header">
            <h1>{title}</h1>
            {lead && <p className="tool-header__lead">{lead}</p>}
          </header>
          <div className="prose">{children}</div>
          {after}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
