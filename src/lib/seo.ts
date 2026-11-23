import type { Metadata } from 'next';

import { SITE_NAME } from '@/data/site';
const publicUrl = process.env.NEXT_PUBLIC_SITE_URL;
const vercelProductionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const productionUrl =
  process.env.VERCEL_ENV === 'production' && vercelProductionHost
    ? `https://${vercelProductionHost}`
    : undefined;

const configuredUrl = publicUrl || productionUrl;
export const siteOrigin = configuredUrl ? new URL(configuredUrl).origin : undefined;
export const indexable =
  Boolean(siteOrigin) && process.env.VERCEL_ENV !== 'preview' && process.env.SQUEEZO_NOINDEX !== '1';

export function siteUrl(path: string) {
  return siteOrigin ? new URL(path, siteOrigin).href : undefined;
}

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url = siteUrl(path);
  const image = siteUrl('/share.jpg');

  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      url,
      title,
      description,
      images: image ? [{ url: image, width: 600, height: 600, alt: SITE_NAME }] : undefined,
    },
    twitter: {
      card: 'summary',
      title,
      description,
      images: image ? [{ url: image, alt: SITE_NAME }] : undefined,
    },
  };
}
