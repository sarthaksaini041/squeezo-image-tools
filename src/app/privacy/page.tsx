import Link from 'next/link';
import { ContentPage } from '@/components/layout/ContentPage';
import { SITE_NAME } from '@/data/site';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  '/privacy/',
  'Privacy Policy | Squeezo',
  'How Squeezo handles your data. Images are processed in your browser and never uploaded. Details on analytics, advertising cookies and your choices.',
);

const UPDATED = 'December 12, 2026';

export default function PrivacyPage() {
  return (
    <ContentPage
      path="/privacy/"
      crumb="Privacy policy"
      title="Privacy policy"
      lead={`Last updated ${UPDATED}. The short version: photo editing happens on your device. This page explains what other data is collected when you visit ${SITE_NAME}, and the choices you have.`}
    >
      <h2>Your images and files</h2>
      <p>
        Photo and PDF editing happens inside your browser. The images you add, the results you create, file
        names and any metadata inside the files are not uploaded to {SITE_NAME} or to any third party. We cannot see them,
        and we do not store them.
      </p>
      <p>
        The optional AI notice reader sends the notice text or screenshot you choose to the configured Cloudflare service. Use only public notices and remove personal details first. You can use the local text reader instead.
      </p>
      <p>
        Editing history stays in memory while you continue between tools. Close the tab to end your session.
      </p>
      <p>
        If you choose High edge detail in the background remover, your browser downloads an open-source model file once
        from Hugging Face (huggingface.co). Like any download, that request shows Hugging Face your IP address and browser
        type. Your images are not sent. The model is then kept in your browser’s cache so later visits do not download it
        again.
      </p>

      <h2>Information stored in your browser</h2>
      <p>
        {SITE_NAME} saves a short list of the tools you used recently in your browser’s local storage, so they are easy to
        find again. Favorites and saved converter settings also use local storage. Form requirements can pass between tools using tab storage. The optional offline pack caches public site resources, excluding your files. Remove it from the Offline tools menu. Clear site data in your browser settings to remove these preferences.
      </p>

      <h2>Analytics and performance</h2>
      <p>
        We use Vercel Web Analytics and Speed Insights to count page visits and measure how fast pages load. They record
        information such as the page address, the referring site, browser and device type, country, and loading times.
        They do not use cookies. We remove query strings and fragments from page addresses before they are sent. Analytics
        never include your images, file names or file contents.
      </p>

      <h2>Advertising</h2>
      <p>
        {SITE_NAME} is free because it may show ads served by Google AdSense. Ads appear outside the tool areas. They have
        no access to the images you process.
      </p>
      <ul>
        <li>
          Third-party vendors, including Google, use cookies to serve ads based on your previous visits to this website or
          other websites.
        </li>
        <li>
          Google’s use of advertising cookies enables it and its partners to serve ads to you based on your visits to this
          site and/or other sites on the internet.
        </li>
        <li>
          You can opt out of personalized advertising by visiting{' '}
          <a href="https://adssettings.google.com" rel="noopener">Google Ads Settings</a>. You can also opt out of some
          third-party vendors’ use of cookies for personalized advertising at{' '}
          <a href="https://www.aboutads.info/choices/" rel="noopener">www.aboutads.info</a>.
        </li>
        <li>
          Learn more in{' '}
          <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">
            How Google uses information from sites or apps that use its services
          </a>.
        </li>
      </ul>
      <p>
        If you visit from the European Economic Area, the United Kingdom or Switzerland, you are asked for consent before
        cookies are used for personalized ads. You can change your choice at any time using the privacy settings link shown
        by the consent message. If you decline, you may still see non-personalized ads.
      </p>

      <h2>Cookies</h2>
      <p>
        {SITE_NAME} itself does not set cookies. Cookies may be set by Google advertising services as described above. You
        can block or delete cookies in your browser settings. The tools continue to work without them.
      </p>

      <h2>Children</h2>
      <p>
        {SITE_NAME} is a general-audience website and is not directed at children under 13. We do not knowingly collect
        personal information from children.
      </p>

      <h2>Your rights</h2>
      <p>
        Because {SITE_NAME} does not have accounts and does not receive your files, we hold no personal profile about you.
        For data collected by Google for advertising, use the Google links above. If you have a privacy question, please{' '}
        <Link href="/contact/">contact us</Link>.
      </p>

      <h2>Changes to this policy</h2>
      <p>If this policy changes, the new version will be posted on this page with an updated date.</p>
    </ContentPage>
  );
}
