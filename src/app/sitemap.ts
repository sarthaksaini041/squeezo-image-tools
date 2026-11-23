import type { MetadataRoute } from 'next';
import { TOOLS } from '@/data/tools';
import { indexable, siteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  if (!indexable) return [];

  const routes = ['/', '/about/', '/contact/', '/privacy/', '/terms/', ...TOOLS.map((tool) => tool.route)];
  return routes.flatMap((route) => {
    const url = siteUrl(route);
    return url ? [{ url }] : [];
  });
}
