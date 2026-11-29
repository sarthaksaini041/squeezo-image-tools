import type { MetadataRoute } from 'next';
import { kbPresetLinks } from '@/data/kb-compression';
import { TOOLS, type ToolDefinition } from '@/data/tools';
import { FORM_IMAGE_GUIDE_PATH, TOOLS_PATH } from '@/data/site';
import { indexable, siteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  if (!indexable) return [];

  const pages: Pick<ToolDefinition, 'route' | 'exampleImages'>[] = [
    ...['/', TOOLS_PATH, '/about/', '/contact/', '/privacy/', '/terms/', FORM_IMAGE_GUIDE_PATH].map((route) => ({ route })),
    ...kbPresetLinks.map(({ href }) => ({ route: href })),
    ...TOOLS,
  ];
  return pages.flatMap(({ route, exampleImages }) => {
    const url = siteUrl(route);
    const images = exampleImages?.flatMap(({ path }) => siteUrl(path) ?? []);
    return url ? [{ url, images }] : [];
  });
}
