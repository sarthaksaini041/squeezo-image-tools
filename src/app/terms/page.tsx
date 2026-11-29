import Link from 'next/link';
import { ContentPage } from '@/components/layout/ContentPage';
import { SITE_NAME } from '@/data/site';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  '/terms/',
  'Terms of Use | Squeezo',
  'The terms for using Squeezo’s free browser-based image tools, including presets for passport photos and exam signatures.',
);

export default function TermsPage() {
  return (
    <ContentPage
      path="/terms/"
      crumb="Terms of use"
      title="Terms of use"
      lead={`Last updated November 30, 2026. By using ${SITE_NAME}, you agree to these terms.`}
    >
      <h2>Using the tools</h2>
      <p>
        {SITE_NAME} provides free image tools that run in your browser. You may use them for personal and commercial work.
        You keep all rights to the files you process, and you are responsible for having the right to use them.
      </p>
      <p>Please do not use {SITE_NAME} to create forged documents, to impersonate anyone, or for anything unlawful.</p>

      <h2>Passport, visa and exam presets</h2>
      <p>
        Presets for passport photos, visas and exam signatures are based on published official instructions and show the
        date they were last checked. Authorities can change their requirements at any time. Before you submit an
        application, compare your image with the current official instructions. {SITE_NAME} cannot guarantee that a
        particular authority will accept a file.
      </p>

      <h2>No warranty</h2>
      <p>
        The tools are provided “as is”, without warranties of any kind. Results depend on your source images, browser and
        device. Keep a copy of your original files before you edit them.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent allowed by law, {SITE_NAME} is not liable for any loss arising from use of the tools, including
        rejected uploads, printing differences caused by printer settings, or lost files.
      </p>

      <h2>Advertising and links</h2>
      <p>
        {SITE_NAME} may display ads from third parties and links to other websites. We are not responsible for the content
        of third-party ads or websites. See the <Link href="/privacy/">privacy policy</Link> for how advertising uses
        cookies.
      </p>

      <h2>Changes</h2>
      <p>We may update these terms. The current version is always on this page.</p>
    </ContentPage>
  );
}
