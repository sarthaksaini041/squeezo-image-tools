import { TOOLS } from '@/data/tools';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { SiteMetrics } from '@/components/layout/SiteMetrics';
import { MobileTabBar } from '@/components/layout/MobileTabBar';
import { ADS_ENABLED, ADSENSE_CLIENT, SITE_NAME } from '@/data/site';
import { indexable, siteOrigin } from '@/lib/seo';
import './globals.css';
import './directory.css';

const redditSans = localFont({
  src: './fonts/reddit-sans-latin.woff2',
  weight: '400 700',
  display: 'swap',
  preload: true,
  variable: '--squeezo-sans',
});

export const metadata: Metadata = {
  metadataBase: siteOrigin ? new URL(siteOrigin) : undefined,
  applicationName: SITE_NAME,
  robots: indexable ? undefined : { index: false },
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  icons: {
    icon: { url: '/squeezo-logo.png', type: 'image/png', sizes: '96x96' },
    apple: '/squeezo-logo.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={redditSans.variable}>
      <head>
        {ADS_ENABLED && (
          <script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
            crossOrigin="anonymous"
          />
        )}
      </head>
      <body>
        {children}
        <MobileTabBar routes={TOOLS.map(({ route, category }) => ({ route, category }))} />
        {process.env.VERCEL_ENV === 'production' && <SiteMetrics />}
      </body>
    </html>
  );
}
