import React from 'react';
import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { HeroToolDirectory } from '@/components/home/HeroToolDirectory';
import { PipelineDiagram } from '@/components/home/PipelineDiagram';
import {
  ExactKbVisual,
  PngAlphaVisual,
  PortalPresetVisual,
  ExifAuditVisual,
} from '@/components/home/WorkflowVisuals';
import { Button } from '@/components/ui';

import { FORM_IMAGE_GUIDE_PATH, SITE_NAME } from '@/data/site';
import { pageMetadata, siteUrl } from '@/lib/seo';

const title = 'Free Online Image Tools – Compress, Resize & Convert | Squeezo';
const description =
  'Compress photos to a KB limit, resize images, convert HEIC and WebP, make passport photos, or remove EXIF data. Free tools that run in your browser.';

export const metadata = pageMetadata('/', title, description);

export default function HomePage() {
  const siteJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: SITE_NAME,
        url: siteUrl('/'),
      },
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: siteUrl('/'),
        description:
          'Twelve client-side browser image utilities for exact KB compression, conversion, passport crops, exam signatures, and metadata removal.',
      },
    ],
  };

  return (
    <>
      <SiteHeader currentPath="/" />
      <main id="top">
        {/* 1. HERO WITH ALL 12 TOOLS DIRECTLY ACCESSIBLE (#hero, 1H) */}
        <section className="hero hero--brimset ground-base" id="hero" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text brim-hero-stack">
              <div className="brim-hero-head">
                <div className="brim-hero-copy">
                  <h1 id="hero-h">Free online image tools</h1>
                  <p className="hero__lead">
                    Compress, resize, and convert images in your browser. No uploads or account required.
                  </p>
                </div>
                <div className="btn-row">
                  <Button variant="primary" href="/tools/compress-image-to-kb/">
                    Compress an image
                  </Button>
                </div>
              </div>

              <HeroToolDirectory />
            </div>
          </div>
        </section>

        {/* 2. CORE WORKFLOWS (light open UI cards, .g2, --h: 2) */}
        <section
          className="section g2 ground-surface"
          id="workflows"
          style={{ '--h': 2, '--hm': 2 } as React.CSSProperties}
          aria-labelledby="workflows-h"
        >
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="workflows-h">
                  Find the right tool for your image
                </h2>
              </div>
              <div className="grid">
                <article className="card card--row card--open span-6">
                  <h3>Compress image files to exact KB</h3>
                  <p>
                    <Link className="link" href="/tools/compress-image-to-kb/">Compress an image to a KB limit</Link>
                    {' '}when an application form asks for a file under 20 KB, 50 KB, or 100 KB.
                  </p>
                  <div className="panel brim-wf-panel">
                    <ExactKbVisual />
                  </div>
                </article>

                <article className="card card--row card--open span-6">
                  <h3>Preserve transparency on PNG images</h3>
                  <p>
                    Use the <Link className="link" href="/tools/png-compressor/">PNG compressor</Link> to
                    shrink a logo or screenshot while keeping the background transparent.
                  </p>
                  <div className="panel brim-wf-panel">
                    <PngAlphaVisual />
                  </div>
                </article>
              </div>
            </div>

            <div className="grid">
              <article className="card card--row card--open span-6">
                <h3>Size images for official portal forms</h3>
                <p>
                  Check the file size, dimensions, and format your portal requires. Our{' '}
                  <Link className="link" href={FORM_IMAGE_GUIDE_PATH}>guide to images for online forms</Link>
                  {' '}walks through all three.
                </p>
                <div className="panel brim-wf-panel">
                  <PortalPresetVisual />
                </div>
              </article>

              <article className="card card--row card--open span-6">
                <h3>Remove EXIF metadata from images</h3>
                <p>
                  <Link className="link" href="/tools/remove-image-metadata/">Remove GPS and EXIF data</Link>
                  {' '}before posting or sharing a photo.
                </p>
                <div className="panel brim-wf-panel">
                  <ExifAuditVisual />
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 3. ARCHITECTURE DIAGRAM (#architecture, --h: 1) */}
        <section
          className="section ground-base"
          id="architecture"
          style={{ '--h': 1 } as React.CSSProperties}
          aria-labelledby="arch-h"
        >
          <div className="wrap">
            <div className="section-head">
              <h2 id="arch-h">
                Local processing pipeline. <span className="muted">Workers and WebAssembly encoders load on demand per route.</span>
              </h2>
            </div>
            <div className="brim-arch-wrap">
              <PipelineDiagram />
            </div>
          </div>
        </section>

        {/* 4. DEALT MOMENT: PINNED CHAPTERS (#moment, --h: 2) */}
        <section
          className="section ground-surface"
          id="moment"
          style={{ '--h': 2 } as React.CSSProperties}
          data-moment="pinned-chapters"
          aria-labelledby="moment-h"
        >
          <div className="wrap mo-pc__grid">
            <div className="mo-pc__text">
              <h2 id="moment-h">How every image stays private</h2>
              <ol className="mo-pc__steps">
                <li className="mo-pc__step">
                  <h3>1. Inspect image binary headers</h3>
                  <p>Files are verified by magic bytes before decoding, blocking disguised scripts and corrupt streams early.</p>
                  <figure className="mo-pc__visual mo-pc__visual--lit">
                    <div className="brim-audit-card ui ui-brim-audit">
                      <div className="brim-audit-card__head">
                        <span>SIGNATURE CHECK</span>
                        <span className="brim-audit-card__badge">PASSED</span>
                      </div>
                      <dl className="brim-audit-card__rows">
                        <div><dt>FF D8 FF E1</dt><dd>JPEG / EXIF verified</dd></div>
                        <div><dt>89 50 4E 47</dt><dd>PNG RGBA alpha verified</dd></div>
                        <div><dt>66 74 79 70</dt><dd>ISO BMFF HEIC verified</dd></div>
                      </dl>
                    </div>
                  </figure>
                </li>
                <li className="mo-pc__step">
                  <h3>2. Run image workers locally</h3>
                  <p>Multi-lane Web Workers run Lanczos-3 resampling, MozJPEG, libwebp, and UPNG codecs without blocking the tab.</p>
                  <figure className="mo-pc__visual mo-pc__visual--lit">
                    <div className="brim-audit-card ui ui-brim-audit">
                      <div className="brim-audit-card__head">
                        <span>WORKER QUEUE</span>
                        <span className="brim-audit-card__badge">0 KB UPLOADED</span>
                      </div>
                      <dl className="brim-audit-card__rows">
                        <div><dt>Resampler</dt><dd>Linear-light Lanczos-3</dd></div>
                        <div><dt>Encoders</dt><dd>MozJPEG &amp; libwebp SIMD</dd></div>
                        <div><dt>Memory cap</dt><dd>50 MP max safety guard</dd></div>
                      </dl>
                    </div>
                  </figure>
                </li>
                <li className="mo-pc__step">
                  <h3>3. Verify clean image exports</h3>
                  <p>Object URLs and ImageBitmap buffers are released after download, leaving no temporary copies behind.</p>
                  <figure className="mo-pc__visual mo-pc__visual--lit">
                    <div className="brim-audit-card ui ui-brim-audit">
                      <div className="brim-audit-card__head">
                        <span>POST-CLEAN AUDIT</span>
                        <span className="brim-audit-card__badge">VERIFIED</span>
                      </div>
                      <dl className="brim-audit-card__rows">
                        <div><dt>GPS data</dt><dd>0 tags remaining</dd></div>
                        <div><dt>Camera EXIF</dt><dd>Stripped at binary level</dd></div>
                        <div><dt>Object URLs</dt><dd>Revoked after export</dd></div>
                      </dl>
                    </div>
                  </figure>
                </li>
              </ol>
              <p className="brim-moment-cta">
                <Link className="link" href="/privacy/">Inspect our local privacy policy</Link>
              </p>
            </div>
            <div className="mo-pc__visuals frame" />
          </div>
        </section>

        {/* 5. OPEN FAQ (#faq, --h: 1) */}
        <section className="section ground-base" id="faq" style={{ '--h': 1 } as React.CSSProperties} aria-labelledby="faq-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="faq-h">Image utility questions</h2>
            </div>
            <div className="brim-faq-layout">
              <div className="faq">
                <div className="faq__item brim-faq-item">
                  <h3>Are uploaded images ever sent to a server?</h3>
                  <p>
                    No. Decoding, compression, resizing, EXIF removal, and PDF assembly execute inside your local browser session.
                  </p>
                  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" className="brim-faq-ico" aria-hidden="true">
                    <path d="M12 3 5 6.2v5.4c0 4.6 3 8.6 7 9.9 4-1.3 7-5.3 7-9.9V6.2L12 3Z" stroke="#0b0c0e" strokeWidth="1.65" strokeLinejoin="round" />
                    <path d="m9.5 12 1.8 1.8 3.6-3.8" stroke="#1f2de6" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div className="faq__item brim-faq-item">
                  <h3>Does exact KB compression keep transparent PNG images?</h3>
                  <p>
                    Yes. Squeezo inspects alpha pixels first and quantizes PNG palettes or WebP instead of flattening transparency.
                  </p>
                  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" className="brim-faq-ico" aria-hidden="true">
                    <rect x="4" y="4" width="16" height="16" rx="3" stroke="#0b0c0e" strokeWidth="1.65" />
                    <path d="M8 8h4v4H8V8Zm4 4h4v4h-4v-4Z" fill="#1f2de6" fillOpacity="0.2" stroke="#1f2de6" strokeWidth="1.5" />
                  </svg>
                </div>
                <div className="faq__item brim-faq-item">
                  <h3>Which Indian passport and exam image presets are included?</h3>
                  <p>
                    Passport Seva (630×810 px, 10–250 KB at 300 DPI), 35×45 mm prints, plus UPSC OTR, SSC, IBPS, SBI, RRB, JEE, NEET, CUET, and GATE rules.
                  </p>
                  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" className="brim-faq-ico" aria-hidden="true">
                    <rect x="4" y="5" width="16" height="14" rx="2.5" stroke="#0b0c0e" strokeWidth="1.65" />
                    <circle cx="9.5" cy="10.5" r="2" stroke="#1f2de6" strokeWidth="1.65" />
                    <path d="M13.5 10h4M13.5 14h4M6.5 15.5c.8-1.4 2-2 3-2s2.2.6 3 2" stroke="#0b0c0e" strokeWidth="1.55" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="faq__item brim-faq-item">
                  <h3>Why do image tools load quickly without heavy bundles?</h3>
                  <p>
                    Targeted WebAssembly codecs like MozJPEG, libwebp, and libheif load lazily inside background workers only when needed.
                  </p>
                  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" className="brim-faq-ico" aria-hidden="true">
                    <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z" stroke="#0b0c0e" strokeWidth="1.65" strokeLinejoin="round" />
                    <circle cx="18.5" cy="6.5" r="2" fill="#1f2de6" />
                  </svg>
                </div>
              </div>

              <aside className="brim-spec-card ui ui-brim-spec" aria-label="Local engine summary">
                <div className="brim-spec-card__head">
                  <h3>Local engine summary</h3>
                  <span className="brim-wf-tag">Browser WASM</span>
                </div>
                <dl className="brim-spec-list">
                  <div>
                    <dt>Supported inputs</dt>
                    <dd>JPG, PNG, WebP, HEIC</dd>
                  </div>
                  <div>
                    <dt>Encoders &amp; scale</dt>
                    <dd>MozJPEG, libwebp, UPNG, Lanczos-3</dd>
                  </div>
                  <div>
                    <dt>Memory guard</dt>
                    <dd>50 MP max decode cap</dd>
                  </div>
                  <div>
                    <dt>Server upload</dt>
                    <dd>0 KB (100% in-browser)</dd>
                  </div>
                </dl>
                <div className="brim-spec-card__foot">
                  <Link className="link" href="/tools/compress-image-to-kb/">
                    Open Exact KB Compressor
                  </Link>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }}
      />
    </>
  );
}
