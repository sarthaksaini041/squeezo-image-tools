import type { MetadataRoute } from 'next';
import { kbPresetLinks } from '@/data/kb-compression';
import { TOOLS } from '@/data/tools';
import { FORM_IMAGE_GUIDE_PATH } from '@/data/site';
import { indexable, siteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  if (!indexable) return [];

  const routes = [
    '/', '/about/', '/contact/', '/privacy/', '/terms/', FORM_IMAGE_GUIDE_PATH,
    ...kbPresetLinks.map(({ href }) => href),
    ...TOOLS.map((tool) => tool.route),
  ];
  return routes.flatMap((route) => {
    const url = siteUrl(route);
    return url ? [{ url }] : [];
  });
}
