import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { HeroToolDirectory } from '@/components/home/HeroToolDirectory';
import { KB_PRESETS_FOR_SEARCH, kbPresetPath } from '@/data/kb-compression';
import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH, SITE_NAME } from '@/data/site';
import { TOOLS } from '@/data/tools';
import { pageMetadata, siteUrl } from '@/lib/seo';
import { KIT_BUILDER_PATH, NOTICE_READER_PATH, PHOTO_CHECKER_PATH, PDF_COMPRESSOR_PATH } from '@/lib/requirements/types';
import { FileSearch, PackageCheck, ScanFace } from 'lucide-react';

const title = 'Free Online Image Tools: Compress, Resize, Remove Background & Convert | Squeezo';
const description =
  'Compress images to 20 KB or 50 KB, resize, crop, remove backgrounds, add watermarks, blur faces, merge photos and convert HEIC, PNG and WebP. Free, no sign-up, and private: files never leave your browser.';

const POPULAR = [
  { href: '/tools/compress-image-to-kb/50-kb/', label: 'Compress to 50 KB' },
  { href: '/tools/remove-image-background/', label: 'Remove background' },
  { href: '/tools/image-resizer/', label: 'Resize image' },
  { href: '/tools/passport-photo-maker/', label: 'Passport photo' },
  { href: PDF_COMPRESSOR_PATH, label: 'Compress PDF to KB' },
  { href: '/tools/heic-to-jpg/', label: 'HEIC to JPG' },
];

export const metadata = pageMetadata('/', title, description);

export default function HomePage() {
  const home = siteUrl('/');
  const siteJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${home}#website`, name: SITE_NAME, url: home, description, inLanguage: 'en' },
      { '@type': 'Organization', '@id': `${home}#org`, name: SITE_NAME, url: home, logo: siteUrl('/squeezo-logo.png') },
      {
        '@type': 'ItemList',
        '@id': `${home}#tools`,
        name: 'Free image tools',
        itemListElement: TOOLS.map((tool, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl(tool.route), name: tool.name })),
      },
    ],
  };

  return (
    <>
      <SiteHeader currentPath="/" />
      <main id="top" tabIndex={-1} className="home-main">
        <section className="home-intro" aria-labelledby="home-h">
          <div className="wrap">
            <h1 id="home-h">Free image tools that work in your browser</h1>
            <p>Compress, resize, edit and convert photos in seconds. No sign-up, no watermark, and your files are never uploaded.</p>
            <nav className="home-popular" aria-label="Popular tools">
              <span>Popular:</span>
              {POPULAR.map(({ href, label }) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}
            </nav>
          </div>
        </section>

        <section className="home-section" aria-labelledby="kit-h">
          <div className="wrap">
            <div className="home-kit">
              <div className="home-kit__text">
                <p className="home-kit__eyebrow">For exam, job and passport applications</p>
                <h2 id="kit-h">Every upload file, ready in one go</h2>
                <p>Paste your form’s instructions or pick your exam. Squeezo reads the rules, checks your photo like an official reviewer, and sizes your photo, signature and documents to the exact pixels and KB limits.</p>
                <div className="home-kit__actions">
                  <Link className="tool-btn tool-btn--primary" href={KIT_BUILDER_PATH} prefetch={false}>Build my application kit</Link>
                  <Link className="tool-btn tool-btn--secondary" href={NOTICE_READER_PATH} prefetch={false}>Read my form’s rules</Link>
                </div>
              </div>
              <ol className="home-kit__steps">
                <li>
                  <span className="home-kit__icon"><FileSearch size={22} aria-hidden="true" /></span>
                  <div><strong><Link href={NOTICE_READER_PATH} prefetch={false}>Read the rules</Link></strong><span>Paste the notice or upload its PDF, and Squeezo finds the sizes and KB limits.</span></div>
                </li>
                <li>
                  <span className="home-kit__icon"><ScanFace size={22} aria-hidden="true" /></span>
                  <div><strong><Link href={PHOTO_CHECKER_PATH} prefetch={false}>Check your photo</Link></strong><span>Face position, background, blur and lighting checked on your device, then fixed in one tap.</span></div>
                </li>
                <li>
                  <span className="home-kit__icon"><PackageCheck size={22} aria-hidden="true" /></span>
                  <div><strong><Link href={KIT_BUILDER_PATH} prefetch={false}>Download one ZIP</Link></strong><span>Photo, signature, thumb and documents, each named and under its limit.</span></div>
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section className="home-section" id="tools" aria-label={`All ${TOOLS.length} image tools`}>
          <div className="wrap">
            <HeroToolDirectory formShortcuts />
          </div>
        </section>

        <section className="home-section" aria-labelledby="sizes-h">
          <div className="wrap">
            <div className="home-section__head">
              <h2 id="sizes-h">Compress to a common size limit</h2>
              <p>Most job, exam and government forms set a maximum file size. Open the compressor with your limit already set.</p>
            </div>
            <div className="home-presets">
              {KB_PRESETS_FOR_SEARCH.map((preset) => (
                <Link key={preset.targetKb} href={kbPresetPath(preset)} prefetch={false}
                  aria-label={preset.outputFormat === 'jpeg' ? `Compress a JPG under ${preset.targetKb} KB` : `Compress to ${preset.targetKb} KB`}>
                  {preset.outputFormat === 'jpeg' ? `JPG under ${preset.targetKb} KB` : `${preset.targetKb} KB`}
                </Link>
              ))}
              <Link href={KB_COMPRESSOR_PATH} prefetch={false}>Custom size</Link>
              <Link href="/tools/increase-image-size-in-kb/" prefetch={false}>Increase size in KB</Link>
            </div>
          </div>
        </section>

        <section className="home-section" aria-labelledby="why-h">
          <div className="wrap">
            <h2 id="why-h" className="sr-only">Why use Squeezo</h2>
            <div className="home-points">
              <div>
                <h3>Private by design</h3>
                <p>Every tool runs on your phone or computer. Photos, signatures and documents are never sent to a server.</p>
              </div>
              <div>
                <h3>Made for real upload limits</h3>
                <p>Hit exact KB ranges, pixel sizes and DPI values that exam, job and passport forms ask for.</p>
              </div>
              <div>
                <h3>Free, with no sign-up</h3>
                <p>No accounts, watermarks or daily limits. Process one image or a whole batch and download a ZIP.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="home-section" aria-labelledby="help-h">
          <div className="wrap">
            <div className="home-section__head">
              <h2 id="help-h">Preparing a photo for an online form?</h2>
              <Link className="link" href={FORM_IMAGE_GUIDE_PATH}>Read the step-by-step guide</Link>
            </div>
            <div className="tool-questions">
              <details className="site-disclosure">
                <summary>My photo is too large for the form. What should I do?</summary>
                <p>Use <Link href={KB_COMPRESSOR_PATH}>Compress to KB</Link> and enter the form’s limit. If the form also lists pixel dimensions, use the <Link href="/tools/image-resizer/">image resizer</Link> first.</p>
              </details>
              <details className="site-disclosure">
                <summary>The form says my file is too small. How do I fix it?</summary>
                <p>Use <Link href="/tools/increase-image-size-in-kb/">Increase image size in KB</Link> to raise the file above the minimum without changing how it looks.</p>
              </details>
              <details className="site-disclosure">
                <summary>How do I make a transparent PNG?</summary>
                <p>Use the <Link href="/tools/remove-image-background/">background remover</Link> and download as PNG. To shrink a transparent PNG, use the <Link href="/tools/png-compressor/">PNG compressor</Link>.</p>
              </details>
              <details className="site-disclosure">
                <summary>Which tools help with exam and job applications?</summary>
                <p>The <Link href="/tools/passport-photo-maker/">passport photo maker</Link>, <Link href="/tools/signature-resizer/">signature resizer</Link>, <Link href="/tools/photo-signature-joiner/">photo and signature joiner</Link> and <Link href="/tools/change-image-dpi/">DPI changer</Link>.</p>
              </details>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
