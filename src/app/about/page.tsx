import Link from 'next/link';
import { ContentPage } from '@/components/layout/ContentPage';
import { TOOLS } from '@/data/tools';
import { FORM_IMAGE_GUIDE_PATH, TOOLS_PATH } from '@/data/site';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  '/about/',
  'About Squeezo: Free, Private Image Tools',
  'Squeezo is a set of free image tools that run entirely in your browser. Learn how it works, why your files stay on your device, and who it is for.',
);

export default function AboutPage() {
  return (
    <ContentPage
      path="/about/"
      crumb="About"
      title="About Squeezo"
      lead={`Squeezo is a set of ${TOOLS.length} free image tools for everyday jobs, from shrinking a photo for an exam form to converting iPhone pictures. Every tool runs in your browser, so your files are never uploaded.`}
    >
      <h2>Why Squeezo exists</h2>
      <p>
        Filling in an online application often stops at the photo upload. The form wants a JPG under 50 KB, a signature
        between 10 and 20 KB, or a picture exactly 200 × 230 pixels. Most online converters ask you to upload personal
        photos, ID scans and signatures to a server you know nothing about.
      </p>
      <p>
        Squeezo does the same jobs on your own device. It is built around the real limits that forms use, including
        minimum file sizes, exact pixel dimensions and DPI values, and it shows you the result before you download it.
      </p>

      <h2>How your images are processed</h2>
      <p>
        When you add an image, your browser reads it and processes it locally with the same technology that runs web
        apps and games. Nothing about the image, not its pixels, file name or hidden metadata, is sent to Squeezo or anyone
        else. You can confirm this by turning off your internet connection after a tool page has loaded. The tools keep
        working.
      </p>
      <p>
        Some tools need extra components, such as the HEIC converter or the background removal model. These are
        downloaded from Squeezo only when you open the tool that needs them.
      </p>

      <h2>Accurate presets</h2>
      <p>
        Passport and exam signature presets list their dimensions, size limits, accepted formats and the official source
        they come from, along with the date they were last checked. Requirements change, so always compare the result with
        the latest official instructions for your application. The <Link href={FORM_IMAGE_GUIDE_PATH}>photo upload guide</Link>{' '}
        explains what to check.
      </p>

      <h2>How Squeezo is funded</h2>
      <p>
        The tools are free and need no account. To cover hosting and development, Squeezo may show advertising on its
        pages. Ads are kept outside the tool areas and never have access to your images. Read the{' '}
        <Link href="/privacy/">privacy policy</Link> for details.
      </p>

      <h2>Open-source software</h2>
      <p>Squeezo is built with these open-source libraries, used under their licenses:</p>
      <ul>
        <li><strong>MozJPEG and libwebp</strong> (via jSquash): high-quality JPG and WebP encoding.</li>
        <li><strong>libheif</strong> (via heic-to, LGPL-3.0): HEIC and HEIF decoding.</li>
        <li><strong>ONNX Runtime Web</strong> (MIT) and <strong>U²-Net</strong> (Apache-2.0): background removal.</li>
        <li><strong>UPNG.js</strong> (MIT): PNG compression.</li>
        <li><strong>pdf-lib</strong> (MIT): PDF creation.</li>
        <li><strong>exifr</strong> (MIT): reading photo metadata.</li>
        <li><strong>JSZip</strong> (MIT): ZIP downloads.</li>
      </ul>

      <h2>Get in touch</h2>
      <p>
        Found a bug, or a preset that has changed? <Link href="/contact/">Contact us</Link>. You can also{' '}
        <Link href={TOOLS_PATH}>browse all tools</Link>.
      </p>
    </ContentPage>
  );
}
