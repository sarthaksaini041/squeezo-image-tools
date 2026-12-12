import type { ToolDefinition } from './tools';

export const converterTool: ToolDefinition = {
  slug: 'image-converter',
  route: '/tools/image-converter/',
  name: 'Image Converter',
  shortName: 'Image Converter',
  cardSummary: 'Convert a batch to WebP, JPG or PNG. Resize it or export responsive images for a website.',
  category: 'convert',
  seoTitle: 'Batch Image Converter to WebP, JPG or PNG | Squeezo',
  seoDescription: 'Convert HEIC, AVIF, JPG, PNG and WebP images in your browser. Resize a batch, save a recipe or download responsive images with HTML for a website.',
  h1: 'Convert images to WebP, JPG or PNG',
  intro: 'Convert mixed files together. Keep the original dimensions or set a maximum width for the whole batch.',
  keywords: ['universal converter', 'batch resize', 'compress WebP', 'AVIF to JPG', 'HEIC to PNG', 'GIF to PNG', 'BMP to JPG', 'responsive images', 'web optimization', 'srcset generator', 'website images'],
  supportedInputs: ['JPG', 'PNG', 'WebP', 'AVIF', 'HEIC', 'HEIF', 'GIF', 'BMP'],
  outputFormats: ['WebP', 'JPG', 'PNG', 'ZIP'],
  howItWorks: [
    'WebP works well for most web pages, including photos with transparent edges. JPG is useful for older software and forms. PNG keeps sharp text and transparency but can be larger than a photo in JPG format.',
    'The converter works from each original file, even after you change a setting. It applies the same width limit to portrait and landscape images without cropping or stretching them.',
  ],
  steps: [
    'Choose an output format and select your images. Each file can use a different input format.',
    'Check the preview and final sizes. Open conversion settings to adjust quality or width, then apply the changes.',
    'Download a single file, a batch ZIP or a responsive set for a website.',
  ],
  technicalNotes: [
    'Outputs are still images. Animation, EXIF fields and original color profiles are not copied. Keep your originals for archival or print work.',
    'A responsive set includes smaller widths where possible. Update the sample HTML with meaningful alt text and the layout width of each image before publishing.',
  ],
  faqs: [
    { question: 'Will converting make my images smaller?', answer: 'File size depends on the content, output format and quality. Compare the byte sizes before downloading. Limiting the width can help more than lowering quality on a large camera photo.' },
    { question: 'What gets saved in a recipe?', answer: 'Only the output format, quality, maximum width and background color. These settings stay in this browser. Your images and filenames are excluded.' },
    { question: 'Can I preserve transparency?', answer: 'Choose PNG or WebP. JPG has no alpha channel, so the converter fills transparent areas with your chosen background color.' },
  ],
  relatedSlugs: ['image-resizer', 'compress-image-to-kb', 'remove-image-background', 'image-to-pdf'],
};
