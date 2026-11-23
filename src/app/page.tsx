import Link from 'next/link';
import { ArrowDown, ArrowRight, FileImage, LockKeyhole } from 'lucide-react';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { HeroToolDirectory } from '@/components/home/HeroToolDirectory';
import { Button } from '@/components/ui';
import { FORM_IMAGE_GUIDE_PATH, SITE_NAME } from '@/data/site';
import { pageMetadata, siteUrl } from '@/lib/seo';

const title = 'Free Online Image Tools – Compress, Resize & Convert | Squeezo';
const description =
  'Compress photos to a KB limit, resize images, convert HEIC and WebP, make passport photos, or remove EXIF data. Free tools that run in your browser.';
const compressorPath = '/tools/compress-image-to-kb/';

export const metadata = pageMetadata('/', title, description);

export default function HomePage() {
  const siteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: siteUrl('/'),
    description,
  };

  return (
    <>
      <SiteHeader currentPath="/" />
      <main id="top" className="home-main">
        <section className="hero home-hero" id="hero" aria-labelledby="hero-h">
          <div className="wrap home-hero__inner">
            <div className="home-hero__copy">
              <h1 id="hero-h">Free online image tools</h1>
              <p className="hero__lead">Compress, resize, and convert photos with 12 browser-based tools.</p>
              <div className="home-hero__actions">
                <Button href={compressorPath}>Compress an image <ArrowRight size={18} aria-hidden="true" /></Button>
                <Link className="site-text-action" href="#tools">Browse all tools <ArrowDown size={17} aria-hidden="true" /></Link>
              </div>
              <p className="home-hero__privacy">
                <LockKeyhole size={16} aria-hidden="true" /> Your files stay on your device.
              </p>
            </div>

            <div className="home-preset-stage">
              <div className="home-preset-panel">
                <div className="home-preset-panel__file">
                  <span className="home-preset-panel__icon"><FileImage size={24} aria-hidden="true" /></span>
                  <div>
                    <p className="home-preset-panel__title">Image compressor</p>
                    <p>JPG, PNG, and WebP</p>
                  </div>
                </div>
                <p className="home-preset-panel__label" id="hero-file-size">Maximum file size</p>
                <div className="home-preset-panel__options" role="group" aria-labelledby="hero-file-size">
                  {[20, 50, 100].map((kb) => (
                    <Link href={`${compressorPath}?kb=${kb}`} key={kb} aria-label={`Compress to ${kb} KB`}>
                      {kb} KB
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="home-section home-directory" id="tools" aria-labelledby="tools-heading">
          <div className="wrap">
            <div className="home-section__head">
              <h2 id="tools-heading">Choose an image tool</h2>
            </div>
            <HeroToolDirectory />
          </div>
        </section>

        <section className="home-section home-help" aria-labelledby="home-help-heading">
          <div className="wrap home-help__inner">
            <div className="home-help__copy">
              <h2 id="home-help-heading">Photos for online forms</h2>
              <p>Check the accepted format, dimensions, and file size before submitting a photo or signature.</p>
              <Link className="site-text-action" href={FORM_IMAGE_GUIDE_PATH}>
                Read the photo guide <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <div className="home-help__answers">
              <div className="home-help__privacy">
                <LockKeyhole size={21} aria-hidden="true" />
                <p>Your original and edited files stay in your browser.</p>
              </div>
              <details className="site-disclosure">
                <summary>Can I keep a PNG background transparent?</summary>
                <p>Yes. Use the <Link href="/tools/png-compressor/">PNG compressor</Link> or choose Auto in the <Link href={compressorPath}>file-size compressor</Link>.</p>
              </details>
              <details className="site-disclosure">
                <summary>Which tools can prepare application images?</summary>
                <p>Use the <Link href="/tools/passport-photo-maker/">passport photo maker</Link> or the <Link href="/tools/signature-resizer/">signature resizer</Link> when the preset matches your form.</p>
              </details>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }} />
    </>
  );
}
