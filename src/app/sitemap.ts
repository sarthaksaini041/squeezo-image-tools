import type { MetadataRoute } from 'next';
import { kbPresetLinks } from '@/data/kb-compression';
import { TOOLS, type ToolDefinition } from '@/data/tools';
import { FORM_IMAGE_GUIDE_PATH, TOOLS_PATH } from '@/data/site';
import { indexable, siteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

// UTC release dates for verified, significant changes to specific tool pages.
// Update only the routes whose main content or workflow changed; omit uncertain dates.
const lastModifiedByRoute: Readonly<Partial<Record<string, string>>> = {
  // #11: stored DPI in the form checker on the main tool and all three presets.
  '/tools/compress-image-to-kb/': '2026-12-04',
  '/tools/compress-image-to-kb/20-kb/': '2026-12-04',
  '/tools/compress-image-to-kb/50-kb/': '2026-12-04',
  '/tools/compress-image-to-kb/jpg-to-100-kb/': '2026-12-04',
  '/tools/increase-image-size-in-kb/': '2026-12-04', // #6: decimal byte targets
  '/tools/jpg-compressor/': '2026-12-05', // #15: optional DPI-only retention
  '/tools/png-compressor/': '2026-12-05', // #14: strict lossless mode
  '/tools/image-resizer/': '2026-12-12', // #87: output dimensions and memory limits
  '/tools/change-image-dpi/': '2026-12-04', // #5: inspect original density
  '/tools/image-to-pdf/': '2026-12-05', // #13: HEIC/HEIF input
  '/tools/passport-photo-maker/': '2026-12-05', // #13: correct Passport Seva guidance
  '/tools/signature-resizer/': '2026-12-05', // #16: corrected SSC and NEET presets
  '/tools/photo-signature-joiner/': '2026-12-04', // #7: verify file-size range
  // New tools.
  '/tools/add-watermark/': '2026-12-05',
  '/tools/rotate-image/': '2026-12-10', // measured horizon workflow and guidance
  '/tools/black-and-white-photo/': '2026-12-05',
  '/tools/blur-image/': '2026-12-05',
  '/tools/merge-images/': '2026-12-05',
  '/tools/image-color-picker/': '2026-12-05',
  '/tools/image-to-base64/': '2026-12-12', // #86: two-way encoded-size planner
  '/tools/favicon-generator/': '2026-12-10', // text/logo guidance aligned with the international monogram workflow
  '/tools/photo-checker/': '2026-12-05',
  '/tools/application-kit/': '2026-12-05',
  '/tools/compress-pdf-to-kb/': '2026-12-08',
  '/tools/form-notice-reader/': '2026-12-08',
};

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
    // Next writes image extensions before lastmod; the sitemap schema requires the reverse.
    const lastModified = images?.length ? undefined : lastModifiedByRoute[route];
    return url ? [{ url, images, ...(lastModified ? { lastModified } : {}) }] : [];
  });
}
