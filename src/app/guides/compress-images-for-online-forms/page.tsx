import Link from 'next/link';
import { ContentPage } from '@/components/layout/ContentPage';
import { AdSlot } from '@/components/ads/AdSlot';
import { AD_SLOTS, INCREASE_KB_DECIMAL_HASH } from '@/data/site';
import { kbPresetLinks } from '@/data/kb-compression';
import { SIGNATURE_PRESETS } from '@/data/signature-presets';
import { PASSPORT_PRESETS } from '@/data/passport-presets';
import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH } from '@/data/site';
import { pageMetadata, siteUrl } from '@/lib/seo';

const title = 'How to Compress a Photo for an Online Form';
const description =
  'Prepare a photo or signature for an online form: crop to the right pixels, fit its KB range, and check the final file size and DPI before upload.';

export const metadata = pageMetadata(FORM_IMAGE_GUIDE_PATH, `${title} | Squeezo`, description);

const signatureRows = SIGNATURE_PRESETS.filter((p) => p.category !== 'Custom');
const passportRows = PASSPORT_PRESETS;

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export default function FormImageGuide() {
  const url = siteUrl(FORM_IMAGE_GUIDE_PATH);
  const jsonLd = url && {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    mainEntityOfPage: url,
    dateModified: '2026-12-05',
    publisher: { '@type': 'Organization', name: 'Squeezo', logo: { '@type': 'ImageObject', url: siteUrl('/squeezo-logo.png') } },
  };

  return (
    <ContentPage
      path={FORM_IMAGE_GUIDE_PATH}
      crumb="Photo upload guide"
      title="How to compress a photo for an online form"
      lead="A file can be under the size limit and still be rejected if its format or dimensions are wrong. Here’s the order to prepare and check the file before you upload."
      after={jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />}
    >
      <p>Already have a file? <Link href={`${KB_COMPRESSOR_PATH}#form-photo-check`}>check the format, exact bytes and pixel dimensions</Link> before editing or uploading it.</p>

      <nav aria-labelledby="form-start">
        <h2 id="form-start">Choose the next step for your file</h2>
        <ul>
          <li><Link href="/tools/form-notice-reader/">Read photo and signature rules from a notice</Link> if you do not know the limits yet.</li>
          <li><Link href={KB_COMPRESSOR_PATH}>Compress a form photo to the required KB</Link> if you already know the maximum size.</li>
          <li><Link href="/tools/signature-resizer/">Resize a signature and check its file-size range</Link> if the form asks for a separate signature.</li>
          <li><Link href="/tools/passport-photo-maker/">Prepare a passport or visa photo</Link> using the requirements for your specific document.</li>
        </ul>
      </nav>

      <h2>1. Read the form’s requirements</h2>
      <ul>
        <li><strong>File type.</strong> Most forms ask for JPG (also written JPEG). Renaming a PNG to .jpg does not change its format. Convert it with the <Link href="/tools/png-to-jpg/">PNG to JPG converter</Link>.</li>
        <li><strong>Pixel dimensions.</strong> For example 200 × 230 pixels for a photo or 140 × 60 for a signature. Some forms give a size in cm instead, which depends on DPI.</li>
        <li><strong>File size range.</strong> Look for a minimum as well as a maximum. A 16 KB file is rejected by a form that asks for 20 to 50 KB.</li>
      </ul>

      <h2>2. Crop and resize first</h2>
      <ol>
        <li>Use <Link href="/tools/crop-image/">Crop image</Link> to remove extra background and match the required shape.</li>
        <li>Set the exact width and height in the <Link href="/tools/image-resizer/">image resizer</Link>.</li>
      </ol>

      <h2>3. Compress to the size limit</h2>
      <ol>
        <li>Open <Link href={KB_COMPRESSOR_PATH}>Compress to KB</Link> and enter the maximum from the form, or use a preset:
          <ul>
            {kbPresetLinks.map(({ href, label }) => <li key={href}><Link href={href} prefetch={false}>{label}</Link></li>)}
          </ul>
        </li>
        <li>Choose JPG as the output format if the form requires it, and turn off resizing if the form requires exact pixels.</li>
        <li>Zoom in on the face or signature strokes in the preview and check the final size before downloading.</li>
      </ol>

      <h2>4. Set DPI last, if your form asks for it</h2>
      <p>Compression can change the DPI stored in the image without changing its pixel dimensions. After cropping, resizing and compressing, open the final JPG or PNG in the <Link href="/tools/change-image-dpi/">DPI changer</Link> to check or set the required DPI. Then check the updated file size again. If it exceeds the limit, compress with a little room below the cap, set DPI again, and recheck both.</p>

      <h2>Fixing common upload errors</h2>
      <h3>“File size exceeds the limit” even though it is under</h3>
      <p>Some forms count 1 KB as 1,000 bytes instead of 1,024. Squeezo’s 20 KB, 50 KB and 100 KB presets use that stricter count by default. For a custom limit, turn on “Use strict form limit” in Compression options, then check the exact bytes next to the result. If the portal rejects a file exactly at the limit, try a slightly smaller target.</p>
      <h3>“File is too small”</h3>
      <p>Clean signatures and small photos often compress below the minimum. If the instructions count 1 KB as 1,000 bytes, <Link href={`/tools/increase-image-size-in-kb/${INCREASE_KB_DECIMAL_HASH}`}>increase a JPG using decimal KB</Link> without changing its pixels. If the instructions don’t define KB, choose a target comfortably inside the range, such as 15 KB for a 10–20 KB range. Some portals check sizes differently or strip padding, so this does not guarantee acceptance.</p>
      <h3>“Invalid dimensions”</h3>
      <p>Check the width and height of the downloaded file. If the form gives a size in cm, multiply by the DPI and divide by 2.54. For example, 3.5 cm at 200 DPI is 276 pixels.</p>
      <h3>The photo and signature must be one image</h3>
      <p>Use the <Link href="/tools/photo-signature-joiner/">photo and signature joiner</Link> to place them in one JPG under the limit.</p>

      <AdSlot slot={AD_SLOTS.content} />

      <h2>Common signature requirements</h2>
      <p>Taken from the official notifications listed. Always check the notification for your exam, because requirements change between years.</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th scope="col">Exam</th><th scope="col">Pixels</th><th scope="col">File size</th><th scope="col">Checked</th></tr>
          </thead>
          <tbody>
            {signatureRows.map((p) => (
              <tr key={p.id}>
                <td><a href={p.officialSourceUrl} rel="noopener nofollow">{p.examName.replace(/ Signature$/, '')}</a></td>
                <td className="tabular">{p.id === 'ssc-signature' ? 'Conflicting physical sizes; see CGL notice' : p.dimensionIsEditorDefaultOnly ? 'Not specified in the upload rule' : `${p.widthPx} × ${p.heightPx}`}</td>
                <td className="tabular">{p.minKb}–{p.maxKb} KB</td>
                <td>{formatDate(p.lastVerifiedDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>The <Link href="/tools/signature-resizer/">signature resizer</Link> has these presets built in.</p>

      <h2>Common passport photo sizes</h2>
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th scope="col">Document</th><th scope="col">Print size</th><th scope="col">Digital size</th><th scope="col">File size</th></tr>
          </thead>
          <tbody>
            {passportRows.map((p) => (
              <tr key={p.id}>
                <td><a href={p.officialSourceUrl} rel="noopener nofollow">{p.name}</a></td>
                <td className="tabular">
                  {p.physicalMm ? `${p.physicalMm.width} × ${p.physicalMm.height} mm` : p.physicalInches ? `${p.physicalInches.width} × ${p.physicalInches.height} in` : '–'}
                </td>
                <td className="tabular">{p.digitalPixels.width} × {p.digitalPixels.height} px</td>
                <td className="tabular">{p.maxKb ? (p.minKb ? `${p.minKb}–${p.maxKb} KB` : `Up to ${p.maxKb} KB`) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Make one with the <Link href="/tools/passport-photo-maker/">passport photo maker</Link>.</p>
    </ContentPage>
  );
}
