import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { HeroToolDirectory } from '@/components/home/HeroToolDirectory';
import { KB_PRESETS_FOR_SEARCH, kbPresetPath } from '@/data/kb-compression';
import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH, SITE_NAME } from '@/data/site';
import { TOOLS } from '@/data/tools';
import { pageMetadata, siteUrl } from '@/lib/seo';
import { KIT_BUILDER_PATH, NOTICE_READER_PATH, PHOTO_CHECKER_PATH } from '@/lib/requirements/types';
import { FileSearch, PackageCheck, ScanFace } from 'lucide-react';

const title = 'Free Image and PDF Tools for Photos, Websites and Forms | Squeezo';
const description =
  'Compress images to 20 KB or 50 KB, resize, crop, remove backgrounds, add watermarks, blur faces, merge photos and convert HEIC, PNG and WebP. Free, no sign-up, with local image processing.';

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
            <h1 id="home-h">Image &amp; PDF tools</h1>
            <p>Resize a photo, convert a file or prepare a form. Free, in your browser.</p>
          </div>
        </section>
        <section id="tools" className="wrap discovery" aria-label={`All ${TOOLS.length} tools`}>
          <HeroToolDirectory home />
        </section>

        <section className="home-section" aria-labelledby="kit-h">
          <div className="wrap">
            <div className="home-kit">
              <div className="home-kit__text">
                <p className="home-kit__eyebrow">For exam, job and passport applications</p>
                <h2 id="kit-h">Prepare your application files</h2>
                <p>Start with a notice or choose a preset. Check dimensions and file sizes against your current form before submitting.</p>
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
                  <div><strong><Link href={PHOTO_CHECKER_PATH} prefetch={false}>Check your photo</Link></strong><span>Review face position, background and lighting on your device.</span></div>
                </li>
                <li>
                  <span className="home-kit__icon"><PackageCheck size={22} aria-hidden="true" /></span>
                  <div><strong><Link href={KIT_BUILDER_PATH} prefetch={false}>Download one ZIP</Link></strong><span>Review the file checks and save the finished files together.</span></div>
                </li>
              </ol>
            </div>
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
                  aria-label={preset.outputFormat === 'jpeg' ? `Compress a JPG under ${preset.targetKb} KB` : `Set a ${preset.targetKb} KB image limit`}>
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
                <p>Photo and PDF editing happens on your device. Keep this tab open while you work.</p>
              </div>
              <div>
                <h3>Made for real upload limits</h3>
                <p>Check file sizes, pixel dimensions and DPI against your form’s requirements.</p>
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
      {home && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, '\\u003c') }} />}
    </>
  );
}
