import Link from 'next/link';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { kbPresetLinks } from '@/data/kb-compression';
import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH } from '@/data/site';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  FORM_IMAGE_GUIDE_PATH,
  'How to Compress a Photo for an Online Form | Squeezo',
  'Prepare a photo or signature for an online form. Check the accepted format and pixel dimensions, compress to 20 KB or 50 KB, and fix common upload errors.',
);

export default function FormImageGuide() {
  return (
    <>
      <SiteHeader currentPath={FORM_IMAGE_GUIDE_PATH} />
      <main id="top" className="subpage-main">
        <div className="tool-shell">
          <article className="wrap">
            <nav className="tool-breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">Photos for online forms</span>
            </nav>
            <header className="tool-header">
              <h1>How to compress a photo for an online form</h1>
              <p className="tool-header__lead">
                When a form asks for a photo or signature under 20 KB or 50 KB, check the file type and
                pixel dimensions before you compress. A file can meet the size limit and still be
                rejected if the format or dimensions differ from what the form accepts.
              </p>
            </header>

            <div className="reading-content">
              <section className="tool-seo-section">
                <h2>Check the form’s upload requirements</h2>
                <ul>
                  <li><strong>File type.</strong> If the instructions say JPG or JPEG, choose JPG as the output format.</li>
                  <li><strong>Pixel dimensions.</strong> If the form specifies exact width and height, crop to the required shape before resizing.</li>
                  <li><strong>File size.</strong> Check for a minimum as well as a maximum. For a 20–50 KB requirement, a 16 KB image is too small.</li>
                </ul>
              </section>

              <section className="tool-seo-section">
                <h2>Resize first, then compress</h2>
                <ol>
                  <li>
                    Set the required width and height in the{' '}
                    <Link className="link" href="/tools/image-resizer/">image resizer</Link>.
                    Use the Cover (crop) option if the source photo and the required dimensions have different proportions.
                  </li>
                  <li>
                    Choose the preset that matches the form’s maximum, or{' '}
                    <Link className="link" href={KB_COMPRESSOR_PATH}>enter a custom KB limit</Link>.
                    <ul>
                      {kbPresetLinks.map(({ href, label }) => (
                        <li key={href}><Link className="link" href={href} prefetch={false}>{label}</Link></li>
                      ))}
                    </ul>
                  </li>
                  <li>
                    Select the form’s required output format. Turn off dimension reduction if the form
                    requires exact pixels. Then add the resized file.
                  </li>
                  <li>
                    Review the result before downloading. Zoom in on faces and signature strokes, then
                    check the file size shown with the result. Verify the downloaded file’s dimensions if the form specifies them.
                  </li>
                </ol>
              </section>

              <section className="tool-seo-section">
                <h2>Fix a rejected photo or signature</h2>
                <p>
                  If a file is just under the stated maximum and the form still calls it too large, try
                  a slightly lower target. Some uploaders interpret KB differently. For a 50 KB ceiling,
                  try 48 KB, provided the output still meets the portal’s minimum size.
                </p>
                <p>
                  If a file falls below the minimum or looks too blurry, go back to the original and
                  export again. Cropping away empty background before resizing can make a signature or
                  face easier to read at small sizes.
                </p>
                <p>
                  For a dedicated application, check the form’s current instructions and use the{' '}
                  <Link className="link" href="/tools/signature-resizer/">signature resizer</Link> or{' '}
                  <Link className="link" href="/tools/passport-photo-maker/">passport photo maker</Link>
                  {' '}when a matching preset is available.
                </p>
              </section>
            </div>
          </article>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
