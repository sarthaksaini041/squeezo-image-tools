import Link from 'next/link';
import { ContentPage } from '@/components/layout/ContentPage';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  '/contact/',
  'Contact | Squeezo',
  'Report a problem, suggest a new image tool, or tell us about an exam or passport requirement that has changed.',
);

const contactEmail = process.env.SQUEEZO_CONTACT_EMAIL;

export default function ContactPage() {
  return (
    <ContentPage path="/contact/" crumb="Contact" title="Contact" lead="We read every message. Here is what helps us most.">
      {contactEmail ? (
        <p>
          Email: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
        </p>
      ) : (
        <p>A contact email will be published here soon.</p>
      )}

      <h2>Reporting a problem</h2>
      <ul>
        <li>The tool you used, and what you expected to happen.</li>
        <li>Your browser and device, for example Chrome on Android or Safari on iPhone.</li>
        <li>The file type and approximate size. Please do not send personal photos or documents.</li>
      </ul>

      <h2>A requirement has changed</h2>
      <p>
        If a passport or exam preset no longer matches the official instructions, send us a link to the current
        notification and we will update it.
      </p>

      <h2>Privacy questions</h2>
      <p>
        Squeezo never receives your images. For anything else, see the <Link href="/privacy/">privacy policy</Link>.
      </p>
    </ContentPage>
  );
}
