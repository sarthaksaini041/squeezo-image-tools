export const SITE_NAME = 'Squeezo';

export const TOOLS_PATH = '/tools/';

export const FORM_IMAGE_GUIDE_PATH = '/guides/compress-images-for-online-forms/';

export const INCREASE_KB_DECIMAL_HASH = '#decimal-kb';

export const KB_COMPRESSOR_PATH = '/tools/compress-image-to-kb/';

/** AdSense publisher ID, matching public/ads.txt. Ads render only when NEXT_PUBLIC_ADS=1. */
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT || 'ca-pub-1594235059987501';
export const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS === '1';

/** AdSense ad unit IDs, created in the AdSense dashboard. A slot without an ID renders nothing. */
export const AD_SLOTS = {
  toolAfterWorkspace: process.env.NEXT_PUBLIC_AD_SLOT_TOOL,
  toolInArticle: process.env.NEXT_PUBLIC_AD_SLOT_ARTICLE,
  content: process.env.NEXT_PUBLIC_AD_SLOT_CONTENT,
};
