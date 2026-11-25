import type { Metadata } from 'next';
import localFont from 'next/font/local';
import Script from 'next/script';
import { SiteMetrics } from '@/components/layout/SiteMetrics';
import { SITE_NAME } from '@/data/site';
import { indexable } from '@/lib/seo';
import './globals.css';

const redditSans = localFont({
  src: './fonts/reddit-sans-latin.woff2',
  weight: '400 700',
  display: 'optional',
  preload: false,
  variable: '--squeezo-sans',
});

const jetBrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '400 500',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--squeezo-mono',
});

export const metadata: Metadata = {
  applicationName: SITE_NAME,
  robots: indexable ? undefined : { index: false },
  icons: { icon: { url: '/squeezo-logo.png', type: 'image/png', sizes: '96x96' } },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${redditSans.variable} ${jetBrainsMono.variable}`}
      data-type="software"
      data-radius="soft"
      data-ground="sand"
      data-buttons="solid"
      data-motion=""
    >
      <head>
        <meta name="site-kind" content="software" />
        <meta name="page-type" content="software" />
        <meta name="theme-color" content="#fffdf7" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/backgrounds/backgrounds.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        <link rel="stylesheet" href="/assets/icons/icon.css" />
        <link rel="stylesheet" href="/assets/ui/base.css" />
        <style>{`
:root {
  --p-bg: #fffdf7; --p-surface: #f5f1e6; --p-ink: #1e2118; --p-muted: #55594b;
  --p-accent: #f6cc26; --p-accent-ink: #1e2118; --p-action: #222518; --p-action-ink: #fffdf7;
  --p-inv-bg: #0b0c0e; --p-inv-surface: #17181a; --p-inv-ink: #eef0f3; --p-inv-muted: #8e8f92;
  --p-inv-accent: #eef0f3; --p-inv-accent-ink: #0b0c0e; --p-inv-action: #eef0f3; --p-inv-action-ink: #0b0c0e;
  --font-display: var(--squeezo-sans), system-ui, sans-serif;
  --font-text: var(--squeezo-sans), system-ui, sans-serif;
  --font-mono: var(--squeezo-mono), ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 500;
  --display-tracking: -0.03em;
  --display-tracking-xl: -0.04em;
}
`}</style>

      </head>
      <body>
        {/* Software utility with a product-led hero, the supplied yellow brand, and a compact navigation. */}
        {children}
        {process.env.VERCEL_ENV === 'production' && <SiteMetrics />}
        <Script src="/assets/system.js" type="module" strategy="afterInteractive" />
        <Script src="/assets/motion/motion.js" type="module" strategy="afterInteractive" />
      </body>
    </html>
  );
}
