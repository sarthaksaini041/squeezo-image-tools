import type { MetadataRoute } from 'next';
import { SITE_NAME } from '@/data/site';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME}: Free Image Tools`,
    short_name: SITE_NAME,
    description: 'Compress, resize, edit and convert images privately in your browser.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [{ src: '/squeezo-logo.png', sizes: '96x96', type: 'image/png' }],
    categories: ['photo', 'productivity', 'utilities'],
  };
}
