import { TOOL_MAP } from './tools';

// Only these single-input workspaces can receive all three raster output formats.
export const sessionDestinations = [
  'crop-image', 'image-resizer', 'compress-image-to-kb', 'image-converter',
  'remove-image-background', 'rotate-image', 'photo-filters', 'add-watermark', 'blur-image',
].map(slug => TOOL_MAP[slug]).filter(Boolean).map(({route, shortName}) => ({route, label: shortName}));
