import React from 'react';
import Link from 'next/link';
import { TOOLS, type ToolDefinition } from '@/data/tools';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { RecentToolsTracker } from '@/components/tools/shared/RecentToolsTracker';
import { ToolIcon } from '@/components/icons/ToolIcons';
import { ToolCard } from '@/components/ui';
import { siteUrl } from '@/lib/seo';

interface ToolPageLayoutProps {
  tool: ToolDefinition;
  children: React.ReactNode;
  parentTool?: ToolDefinition;
  headings?: { explanation: string; steps: string };
  contextualLinks?: { href: string; label: string }[];
}

export function ToolPageLayout({ tool, children, parentTool, headings, contextualLinks }: ToolPageLayoutProps) {
  const relatedTools = tool.relatedSlugs
    .map((slug) => TOOLS.find((t) => t.slug === slug))
    .filter((t): t is ToolDefinition => Boolean(t));

  const url = siteUrl(tool.route);
  const example = tool.exampleImages?.[0];
  const exampleUrl = example && siteUrl(example.path);
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: 'Tools', path: '/#tools' },
    ...(parentTool ? [{ name: parentTool.shortName, path: parentTool.route }] : []),
    { name: tool.shortName, path: tool.route },
  ];
  const jsonLd = url && {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#page`,
        url,
        name: tool.h1,
        description: tool.seoDescription,
        inLanguage: 'en',
        breadcrumb: { '@id': `${url}#breadcrumb` },
        mainEntity: { '@id': `${url}#tool-app` },
        primaryImageOfPage: exampleUrl && {
          '@type': 'ImageObject', contentUrl: exampleUrl,
          width: example.width, height: example.height, caption: example.alt,
        },
      },
      {
        '@type': 'WebApplication',
        '@id': `${url}#tool-app`,
        name: tool.name,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript and a modern web browser.',
        url: `${url}#tool-app`,
        description: tool.seoDescription,
        image: exampleUrl,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: breadcrumbs.map(({ name, path }, index) => ({
          '@type': 'ListItem', position: index + 1, name, item: siteUrl(path),
        })),
      },
    ],
  };
  return (
    <>
      <SiteHeader currentPath={tool.route} />
      <RecentToolsTracker slug={tool.slug} />

      <main id="top" className="subpage-main" data-tool={tool.slug}>
        <div className="tool-shell">
          <div className="wrap">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              {breadcrumbs.map(({ name, path }, index) => (
                <React.Fragment key={path}>
                  {index > 0 && <span aria-hidden="true">/</span>}
                  {path === tool.route ? (
                    <span aria-current="page" style={{ color: 'var(--ink)' }}>{name}</span>
                  ) : <Link href={path}>{name}</Link>}
                </React.Fragment>
              ))}
            </nav>

            <header className="tool-header tool-header--with-icon" data-enter>
              <h1>{tool.h1}</h1>
              <div className="brim-icon-well brim-icon-well--lg" aria-hidden="true">
                <ToolIcon slug={tool.slug} size={26} />
              </div>
              {tool.slug !== 'compress-image-to-kb' && <p className="tool-header__lead">{tool.intro}</p>}
            </header>

            <div className="tool-workspace" id="tool-app">
              {children}
            </div>

            <article className="tool-article">
              <section className="tool-seo-section">
                <h2>{headings?.explanation ?? 'How it works'}</h2>
                <div className="tool-section__body">
                  {tool.howItWorks.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>{headings?.steps ?? 'How to use it'}</h2>
                <div className="tool-section__body">
                  <ol>
                    {tool.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {tool.guide && (
                    <Link className="link" href={tool.guide.href}>{tool.guide.label}</Link>
                  )}
                </div>
              </section>

              {contextualLinks && (
                <section className="tool-seo-section">
                  <h2>File size presets</h2>
                  <ul className="tool-section__body">
                    {contextualLinks.map(({ href, label }) => (
                      <li key={href}><Link className="link" href={href} prefetch={false}>{label}</Link></li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="tool-seo-section">
                <h2>File formats</h2>
                <div className="tool-section__body tool-panel tool-formats">
                  <dl>
                    <dt>Input</dt>
                    <dd>{tool.supportedInputs.join(', ')}</dd>
                    <dt>Output</dt>
                    <dd>{tool.outputFormats.join(', ')}</dd>
                  </dl>
                  {tool.technicalNotes.length > 0 && (
                    <div className="tool-formats__notes">
                      <h3>Good to know</h3>
                      <ul>
                        {tool.technicalNotes.map((note) => <li key={note}>{note}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>Common questions</h2>
                <div className="tool-section__body tool-questions">
                  {tool.faqs.map((faq) => (
                    <details key={faq.question} className="site-disclosure">
                      <summary>{faq.question}</summary>
                      <p>{faq.answer}</p>
                    </details>
                  ))}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>File privacy</h2>
                <div className="tool-section__body">
                  <p>Your original files and edited images stay in your browser.</p>
                  <Link href="/privacy/" className="link">Read the privacy policy</Link>
                </div>
              </section>

              <section className="tool-seo-section tool-seo-section--wide">
                <h2>Related image tools</h2>
                <div className="tool-related-grid">
                  {relatedTools.map((relatedTool) => (
                    <ToolCard key={relatedTool.slug} tool={relatedTool} variant="grid" />
                  ))}
                </div>
              </section>
            </article>
          </div>
        </div>
      </main>

      <SiteFooter />
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      )}
    </>
  );
}
