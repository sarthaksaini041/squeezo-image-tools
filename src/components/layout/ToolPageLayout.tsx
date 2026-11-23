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
}

export function ToolPageLayout({ tool, children }: ToolPageLayoutProps) {
  const relatedTools = tool.relatedSlugs
    .map((slug) => TOOLS.find((t) => t.slug === slug))
    .filter((t): t is ToolDefinition => Boolean(t));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${tool.name} — Squeezo`,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Any (Web Browser)',
        url: siteUrl(tool.route),
        description: tool.seoDescription,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: siteUrl('/#hero') },
          { '@type': 'ListItem', position: 3, name: tool.name, item: siteUrl(tool.route) },
        ],
      },
    ],
  };

  return (
    <>
      <SiteHeader currentPath={tool.route} />
      <RecentToolsTracker slug={tool.slug} />

      <main id="top" className="subpage-main">
        <section className="tool-shell">
          <div className="wrap">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link href="/#hero">Tools</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" style={{ color: 'var(--ink)' }}>
                {tool.shortName}
              </span>
            </nav>

            <header className="tool-header">
              <p className="tool-header__submeta font-mono">
                Runs locally in browser memory · {tool.supportedInputs.join(', ')} → {tool.outputFormats.join(', ')}
              </p>

              <div className="flex items-start sm:items-center gap-4">
                <div className="brim-icon-well brim-icon-well--lg">
                  <ToolIcon slug={tool.slug} size={26} />
                </div>
                <h1 className="m-0">{tool.h1}</h1>
              </div>

              <p className="tool-header__lead">{tool.intro}</p>
            </header>

            <div className="tool-workspace" id="tool-app">
              {children}
            </div>

            <article className="space-y-2">
              <section className="tool-seo-section">
                <h2>How {tool.shortName} works</h2>
                <div className="space-y-3 max-w-3xl">
                  {tool.howItWorks.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>Step-by-step usage</h2>
                <ol className="space-y-2 pl-5 max-w-3xl">
                  {tool.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                {tool.guide && (
                  <p>
                    <Link className="link" href={tool.guide.href}>{tool.guide.label}</Link>
                  </p>
                )}
              </section>

              <section className="tool-seo-section">
                <h2>Supported formats and technical notes</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
                  <div className="tool-panel bg-white">
                    <h3>Formats</h3>
                    <p className="text-sm mb-2" style={{ color: 'var(--muted)' }}>
                      Inputs verified by binary magic-byte headers before decoding:
                    </p>
                    <p className="m-0">
                      <strong>Input:</strong> {tool.supportedInputs.join(', ')}
                    </p>
                    <p className="m-0 mt-1">
                      <strong>Output:</strong> {tool.outputFormats.join(', ')}
                    </p>
                  </div>
                  <div className="tool-panel bg-white">
                    <h3>Implementation notes</h3>
                    <ul className="space-y-1.5 pl-4 m-0">
                      {tool.technicalNotes.map((note, i) => (
                        <li key={i} className="text-sm">
                          {note}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>Privacy handling</h2>
                <p className="max-w-3xl">
                  All image decoding, pixel transformations, and file packaging execute inside your browser tab via Canvas,
                  OffscreenCanvas, and WebAssembly codecs. Your original files and exported outputs are not transmitted to
                  Squeezo servers. Review full details in our{' '}
                  <Link href="/privacy/" className="link">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>Questions about {tool.shortName}</h2>
                <div className="faq mt-4">
                  {tool.faqs.map((faq, i) => (
                    <div key={i} className="faq__item">
                      <h3>{faq.question}</h3>
                      <p>{faq.answer}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="tool-seo-section">
                <h2>Related image tools</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
                  {relatedTools.map((rel) => (
                    <ToolCard key={rel.slug} tool={rel} variant="grid" />
                  ))}
                </div>
              </section>
            </article>
          </div>
        </section>
      </main>

      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
