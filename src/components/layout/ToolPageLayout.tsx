import React from 'react';
import Link from 'next/link';
import { TOOLS, TOOL_CATEGORIES, type ToolDefinition } from '@/data/tools';
import { sessionDestinations } from '@/data/session-destinations';
import { SessionWorkspace } from '@/components/tools/shared/SessionWorkspace';
import { TOOLS_PATH } from '@/data/site';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { RecentToolsTracker } from '@/components/tools/shared/RecentToolsTracker';
import { ToolCard } from '@/components/ui';
import { AdSlot } from '@/components/ads/AdSlot';
import { AD_SLOTS } from '@/data/site';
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
  const category = TOOL_CATEGORIES.find((c) => c.id === tool.category);

  const url = siteUrl(tool.route);
  const example = tool.exampleImages?.[0];
  const exampleUrl = example && siteUrl(example.path);
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: 'Tools', path: TOOLS_PATH },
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
        isPartOf: { '@id': `${siteUrl('/')}#website` },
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

      <main id="top" tabIndex={-1} className="subpage-main" data-tool={tool.slug}>
        <div className="tool-shell">
          <div className="wrap">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              {breadcrumbs.map(({ name, path }, index) => (
                <React.Fragment key={path}>
                  {index > 0 && <span aria-hidden="true">/</span>}
                  {path === tool.route ? <span aria-current="page">{name}</span> : <Link href={path} prefetch={false}>{name}</Link>}
                </React.Fragment>
              ))}
            </nav>

            <header className="tool-header">
              <h1 id="tool-heading">{tool.h1}</h1>
              {tool.slug !== 'compress-image-to-kb' && <p className="tool-header__lead">{tool.intro}</p>}
            </header>

            <section className="tool-workspace" id="tool-app" aria-labelledby="tool-heading">
              <SessionWorkspace key={tool.route} route={tool.route} destinations={sessionDestinations}>
                {children}
              </SessionWorkspace>
              <noscript>This tool needs JavaScript to process your files in the browser.</noscript>
            </section>

            <AdSlot slot={AD_SLOTS.toolAfterWorkspace} />

            <article className="tool-article" aria-label={`${tool.shortName} guide`}>
              <section className="tool-seo-section">
                <h2>{headings?.explanation ?? 'What this tool does'}</h2>
                <div className="tool-section__body">
                  {tool.howItWorks.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>{headings?.steps ?? 'How to use it'}</h2>
                <div className="tool-section__body">
                  <ol className="tool-steps">
                    {tool.steps.map((step) => <li key={step}>{step}</li>)}
                  </ol>
                  {tool.guide && <Link className="link" href={tool.guide.href}>{tool.guide.label}</Link>}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>{parentTool ? 'File formats and limits' : 'Good to know'}</h2>
                <div className="tool-section__body">
                  {tool.technicalNotes.length > 0 && (
                    <ul className="tool-tips">
                      {tool.technicalNotes.map((note) => <li key={note}>{note}</li>)}
                    </ul>
                  )}
                  <dl className="tool-formats">
                    <div><dt>Accepts</dt><dd>{tool.supportedInputs.join(', ')}</dd></div>
                    <div><dt>Saves as</dt><dd>{tool.outputFormats.join(', ')}</dd></div>
                  </dl>
                </div>
              </section>

              {contextualLinks && (
                <section className="tool-seo-section">
                  <h2>Common size limits</h2>
                  <ul className="tool-section__body tool-link-list">
                    {contextualLinks.map(({ href, label }) => (
                      <li key={href}><Link className="link" href={href} prefetch={false}>{label}</Link></li>
                    ))}
                  </ul>
                </section>
              )}

              <AdSlot slot={AD_SLOTS.toolInArticle} />

              <section className="tool-seo-section">
                <h2>Common questions</h2>
                <div className="tool-questions">
                  {tool.faqs.map((faq) => (
                    <details key={faq.question} className="site-disclosure">
                      <summary>{faq.question}</summary>
                      <p>{faq.answer}</p>
                    </details>
                  ))}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>Related tools</h2>
                <div className="tool-related-grid">
                  {relatedTools.map((relatedTool) => <ToolCard key={relatedTool.slug} tool={relatedTool} />)}
                </div>
                {category && (
                  <p className="tool-more">
                    <Link className="link" href={TOOLS_PATH} prefetch={false}>See all {TOOLS.length} tools</Link>
                  </p>
                )}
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
