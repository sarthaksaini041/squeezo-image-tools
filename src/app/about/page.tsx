import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';

export const metadata = pageMetadata(
  '/about/',
  'About Squeezo — Browser-Local Image Processing Architecture',
  'Learn how Squeezo processes images locally in Web Workers, OffscreenCanvas, and WebAssembly without uploading user photos or documents.',
);

export default function AboutPage() {
  return (
    <>
      <SiteHeader currentPath="/about/" />
      <main id="top" className="subpage-main">
        <section className="tool-shell">
          <div className="wrap max-w-3xl">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" style={{ color: 'var(--ink)' }}>
                About
              </span>
            </nav>

            <header className="tool-header">
              <h1>About Squeezo</h1>
              <p className="tool-header__lead">
                Squeezo is a suite of twelve browser-based image utilities built to solve everyday compression, format conversion, and document preparation tasks without server uploads.
              </p>
            </header>

            <div className="space-y-8">
              <section className="tool-seo-section">
                <h2>Local processing model</h2>
                <p>
                  Traditional online converters upload your photographs, identity scans, and signatures to cloud queues before returning a link. Squeezo moves decoding, pixel scaling, metadata inspection, and packaging directly onto your device using Web Workers, OffscreenCanvas, and targeted WebAssembly decoders.
                </p>
                <p className="mt-3">
                  Heavy codecs such as the libheif HEIC decoder, pdf-lib document builder, exifr metadata parser, and JSZip archiver load dynamically only on the tool pages that require them.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>Supported standards and presets</h2>
                <p>
                  Every passport and examination signature preset in Squeezo lists its dimensions, file-size limits, accepted formats, official source URL, and last verification date. Always check current official notices before submitting government or examination forms.
                </p>
              </section>

              <section className="tool-seo-section">
                <h2>Open-source codec attributions</h2>
                <ul className="space-y-2 pl-5">
                  <li>
                    <strong>libheif / heic-to (LGPL-3.0):</strong> Dynamically imported WebAssembly decoder used when converting or compressing HEIC and HEIF images.
                  </li>
                  <li>
                    <strong>UPNG.js (MIT):</strong> Deflate packing and RGBA palette quantization for lossless and lossy PNG compression.
                  </li>
                  <li>
                    <strong>pdf-lib (MIT):</strong> Pure JavaScript client-side PDF assembly for multi-image document export.
                  </li>
                  <li>
                    <strong>exifr (MIT):</strong> Fast client-side EXIF, GPS, XMP, and IPTC metadata inspection and verification.
                  </li>
                  <li>
                    <strong>JSZip (MIT / GPLv3 dual):</strong> Client-side ZIP archive generation for batch downloads and favicon packages.
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
