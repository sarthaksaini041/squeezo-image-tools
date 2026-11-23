import type { MetadataRoute } from 'next';
import { indexable, siteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: indexable ? siteUrl('/sitemap.xml') : undefined,
  };
}
