import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { ToolCard } from '@/components/ui';
import { TOOLS, TOOL_CATEGORIES } from '@/data/tools';
import { TOOLS_PATH } from '@/data/site';
import { pageMetadata, siteUrl } from '@/lib/seo';
import Link from 'next/link';

const title = `All ${TOOLS.length} Free Image Tools | Squeezo`;
const description =
  'Every Squeezo image tool in one place: compress to KB, resize, crop, rotate, remove backgrounds, add watermarks, blur, merge, convert HEIC, PNG, JPG and WebP, and make passport photos.';

export const metadata = pageMetadata(TOOLS_PATH, title, description);

export default function ToolsHubPage() {
  const url = siteUrl(TOOLS_PATH);
  const jsonLd = url && {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#page`,
        url,
        name: 'All image tools',
        description,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: TOOLS.map((tool, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl(tool.route), name: tool.name })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl('/') },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: url },
        ],
      },
    ],
  };

  return (
    <>
      <SiteHeader currentPath={TOOLS_PATH} />
      <main id="top" tabIndex={-1}>
        <div className="wrap">
          <section className="hub-intro">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/" prefetch={false}>Home</Link><span aria-hidden="true">/</span><span aria-current="page">Tools</span>
            </nav>
            <h1>All image tools</h1>
            <p>{TOOLS.length} free tools for everyday image jobs. Each one runs in your browser, so your files stay on your device.</p>
          </section>

          <div className="page-shell" style={{ paddingTop: 16 }}>
            {TOOL_CATEGORIES.map((category) => (
              <section className="hub-category" key={category.id} aria-labelledby={`cat-${category.id}`}>
                <div className="hub-category__head">
                  <h2 id={`cat-${category.id}`}>{category.label}</h2>
                  <p>{category.description}</p>
                </div>
                <div className="tool-grid-list">
                  {TOOLS.filter((t) => t.category === category.id).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
                </div>
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />}
    </>
  );
}
