import { converterTool } from '@/data/converter';
import { pdfOrganizerTool } from '@/data/pdf-organizer';
import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH } from '@/data/site';
import { KIT_BUILDER_PATH, NOTICE_READER_PATH, PDF_COMPRESSOR_PATH, PHOTO_CHECKER_PATH } from '@/lib/requirements/types';
import { backgroundRemovalExamples } from '@/data/background-removal';
import type { PageImage } from '@/lib/seo';

export type ToolCategory = 'compress' | 'edit' | 'effects' | 'convert' | 'documents' | 'pdf' | 'web';

export interface ToolFaq {
  question: string;
  answer: string;
}

export interface ToolDefinition {
  slug: string;
  route: string;
  name: string;
  shortName: string;
  cardSummary: string;
  category: ToolCategory;
  seoTitle: string;
  seoDescription: string;
  h1: string;
  intro: string;
  keywords: string[];
  supportedInputs: string[];
  outputFormats: string[];
  /** "About this tool": what it does and when to use it, in plain language. */
  howItWorks: string[];
  steps: string[];
  /** Practical tips shown under "Good to know". */
  technicalNotes: string[];
  faqs: ToolFaq[];
  relatedSlugs: string[];
  exampleImages?: readonly PageImage[];
  guide?: { href: string; label: string };
}

export const TOOL_CATEGORIES: Array<{ id: ToolCategory; label: string; description: string }> = [
  { id: 'compress', label: 'File size', description: 'Shrink an image or meet a minimum upload size.' },
  { id: 'edit', label: 'Resize & crop', description: 'Set dimensions, crop, rotate or combine images.' },
  { id: 'convert', label: 'Convert', description: 'Change image formats individually or in batches.' },
  { id: 'effects', label: 'Edit photos', description: 'Remove backgrounds, add watermarks and adjust photos.' },
  { id: 'pdf', label: 'PDF tools', description: 'Create, organize and compress documents.' },
  { id: 'documents', label: 'Forms & ID', description: 'Prepare photos, signatures and application files.' },
  { id: 'web', label: 'Web tools', description: 'Prepare assets and inspect images for the web.' },
];

const PRIVACY_FAQ: ToolFaq = {
  question: 'Are my images uploaded to a server?',
  answer: 'No. The tool runs inside your browser, so your images are processed on your own phone or computer and never leave it.',
};

export const TOOLS: ToolDefinition[] = [
  converterTool,
  pdfOrganizerTool,
  // ─────────────────────────────────────────────── Compress
  {
    slug: 'compress-image-to-kb',
    route: KB_COMPRESSOR_PATH,
    name: 'Compress Image to KB',
    shortName: 'Compress to KB',
    cardSummary: 'Compress images to a target size such as 20 KB, 50 KB or 100 KB.',
    category: 'compress',
    seoTitle: 'Compress Image to KB Online (20 KB, 50 KB, 100 KB) | Squeezo',
    seoDescription:
      'Compress an image to a maximum size such as 20 KB, 50 KB or 100 KB. Works with JPG, PNG, WebP and HEIC, keeps quality where it can, and runs privately in your browser.',
    h1: 'Compress an image to a KB limit',
    intro:
      'Set a limit such as 20 KB, 50 KB, or 100 KB, add your images, and check the final size before downloading.',
    keywords: [
      'compress image to 20KB', 'compress image to 50KB', 'compress image to 100KB', 'compress image to 200KB',
      'reduce image size in kb', 'compress photo for form', 'resize photo to 50 kb', 'reduce file size',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'AVIF', 'HEIC', 'HEIF', 'GIF', 'BMP'],
    outputFormats: ['Auto (keeps transparency)', 'JPG', 'WebP', 'PNG'],
    howItWorks: [
      'Online forms, job portals and exam applications often reject photos that are larger than a fixed size, such as 50 KB. This tool tries different quality settings for your target. Check the result against the byte limit before uploading.',
      'It first tries to keep the original width and height. If the image cannot fit without looking blocky, it asks before compressing harder, and it can shrink the dimensions slightly when resizing is allowed.',
      'Each result shows the exact final size next to the file name, and you can compare the result with the original before downloading.',
    ],
    steps: [
      'Choose a preset such as 20 KB or 50 KB, or type your own maximum.',
      'Pick an output format. Auto keeps PNG transparency and uses JPG for photos.',
      'Add one or more images. Check the size shown next to each file, preview it, then download one image or a ZIP.',
    ],
    technicalNotes: [
      'If your form specifies 50,000 bytes, enter 50 KB and turn on Use strict form limit under Compression options. A 50 KB target then means 50,000 bytes instead of 51,200. Check any separate format and dimension rules too.',
      'If the form also has a minimum size, Increase image size can pad a small JPG. Select the same KB unit in both tools.',
      'Large phone photos (4000 × 3000 pixels) usually need to be resized to reach 20 KB. Check the form for required pixel dimensions first.',
    ],
    faqs: [
      {
        question: 'Can every photo fit into 20 KB without resizing?',
        answer: 'Not always. A detailed 12-megapixel photo usually needs smaller dimensions to reach 20 KB without visible blocks. Allow resizing, or resize it to the size the form asks for first.',
      },
      {
        question: 'What happens to a transparent PNG?',
        answer: 'Auto keeps transparent PNG files as PNG. WebP also keeps transparency. If you choose JPG, transparent areas are filled with the background color you pick.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['increase-image-size-in-kb', 'image-resizer', 'signature-resizer', 'passport-photo-maker'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  {
    slug: 'increase-image-size-in-kb',
    route: '/tools/increase-image-size-in-kb/',
    name: 'Increase Image Size in KB',
    shortName: 'Increase size in KB',
    cardSummary: 'Make a photo bigger in KB to meet a minimum upload size.',
    category: 'compress',
    seoTitle: 'Increase Image Size in KB Online (Without Changing Pixels) | Squeezo',
    seoDescription:
      'Increase a photo or signature from 8 KB to 20 KB, 50 KB or more without changing its width and height. Pads JPGs to a chosen byte target for forms.',
    h1: 'Increase image size in KB',
    intro:
      'Raise a JPG to a minimum file size, such as 20 KB or 50 KB, without changing its pixel dimensions.',
    keywords: [
      'increase image size in kb', 'increase photo size to 50kb', 'increase image kb without changing pixels',
      'image size increaser', 'file too small upload', 'increase signature size in kb', 'increase jpg size',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Many application forms set a minimum file size as well as a maximum. A small, clean signature scan is often only 5 to 10 KB, so the upload is rejected for being too small, even though the image itself is fine.',
      'If your file is a JPG, the tool keeps its image data exactly as it is and adds filler bytes inside the file until it reaches your target size. Filler bytes do not change how the image looks, its width and height, or its DPI. PNG, WebP and HEIC files are first saved as a high-quality JPG.',
    ],
    steps: [
      'Type the minimum size the form asks for, for example 20 KB.',
      'Add your photo or signature. PNG, WebP and HEIC files are saved as JPG.',
      'Check the new size next to the file and download it.',
    ],
    technicalNotes: [
      'If a form does not define KB, choose a size comfortably within its published range. Check the resulting bytes before upload.',
      'A JPG already at or above the target is kept unchanged. Check the result against the actual form’s maximum.',
      'Increasing the size does not make a blurry photo sharper. Start with the clearest photo you have.',
    ],
    faqs: [
      {
        question: 'Will increasing the KB size change the photo dimensions?',
        answer: 'Padding a JPG preserves its pixels and stored metadata. Converting PNG, WebP or HEIC to JPG can change its appearance or remove stored DPI.',
      },
      {
        question: 'Is it safe to upload a file that has been padded?',
        answer: 'Padding does not change the visible image. Some portals strip padding or validate files differently, so acceptance is not guaranteed.',
      },
      {
        question: 'Why is my photo too small in KB in the first place?',
        answer: 'Plain images, such as a signature on white paper, compress very well. They contain little detail, so they produce small files.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['compress-image-to-kb', 'signature-resizer', 'change-image-dpi', 'photo-signature-joiner'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  {
    slug: 'jpg-compressor',
    route: '/tools/jpg-compressor/',
    name: 'JPG Compressor',
    shortName: 'JPG Compressor',
    cardSummary: 'Reduce JPG file size for email, websites and sharing.',
    category: 'compress',
    seoTitle: 'Compress JPG Online, Keep Original Dimensions | Squeezo',
    seoDescription:
      'Make JPG photos smaller without resizing them. Compare image quality before downloading individual files or a ZIP. Free and processed on your device.',
    h1: 'Compress JPG images',
    intro: 'Make JPG photos smaller with a quality slider, compare the result with the original, and download them all at once.',
    keywords: [
      'jpg compressor', 'compress jpeg', 'reduce jpg file size', 'compress jpg without losing quality',
      'compress multiple jpg', 'make jpeg smaller for email',
    ],
    supportedInputs: ['JPG', 'JPEG'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Phone and camera photos are usually saved at a very high quality that the eye cannot tell apart from a slightly lower one. Saving them again at around 80% quality often makes them half the size or smaller with no visible difference.',
      'Use this tool when you want smaller photos but have no strict size limit, for example before emailing pictures or adding them to a website. If you need to fit a specific limit, use Compress to KB instead.',
    ],
    steps: [
      'Add one or more JPG files.',
      'Keep Auto, or move the quality slider. Lower quality makes smaller files.',
      'Compare a result with the original, then download single files or a ZIP.',
    ],
    technicalNotes: [
      'Quality between 75% and 85% is a good balance for most photos.',
      'If a result would be larger than the original, the original is kept.',
    ],
    faqs: [
      {
        question: 'What quality setting should I use?',
        answer: 'Start with 80%. For photos with fine text, such as scanned documents, use 85% to 90% so the letters stay crisp.',
      },
      {
        question: 'Can I compress many photos at once?',
        answer: 'Yes. Add up to 50 JPG files at a time, then download the finished images together as one ZIP file.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['compress-image-to-kb', 'jpg-to-webp', 'image-resizer', 'remove-image-metadata'],
  },
  {
    slug: 'png-compressor',
    route: '/tools/png-compressor/',
    name: 'PNG Compressor',
    shortName: 'PNG Compressor',
    cardSummary: 'Shrink PNG files and keep the transparent background.',
    category: 'compress',
    seoTitle: 'PNG Compressor: Reduce PNG Size, Keep Transparency | Squeezo',
    seoDescription:
      'Compress PNG screenshots, logos and transparent images. Choose strict lossless to preserve pixels and metadata, or reduce colors for smaller files. Free and private.',
    h1: 'Compress PNG images',
    intro: 'Keep all original pixels and metadata in Strict Lossless, or reduce colors for a smaller file.',
    keywords: [
      'png compressor', 'compress png', 'reduce png file size', 'compress png without losing transparency',
      'lossless png compression', 'optimize png for website',
    ],
    supportedInputs: ['PNG'],
    outputFormats: ['PNG'],
    howItWorks: [
      'PNG is great for logos, screenshots and images with transparency, but the files can be large. Strict Lossless repacks the original pixel data without changing colors, transparency, DPI or metadata. It keeps the original when no smaller output is verified.',
      'Reduced-color mode limits the image to a palette of up to 256 colors. Reduced-color output can change pixel colors at transparent edges; compare the result with your original.',
    ],
    steps: [
      'Add one or more PNG files.',
      'Choose Lossless, or Lossy for smaller files, and set the number of colors.',
      'Check the preview over the checkerboard, then download single files or a ZIP.',
    ],
    technicalNotes: [
      'Photos saved as PNG are often much smaller as JPG or WebP. Use the PNG to JPG converter when you do not need transparency.',
    ],
    faqs: [
      {
        question: 'Will compression remove my transparent background?',
        answer: 'Strict Lossless preserves transparency exactly. Reducing colors can alter some edges or shades.',
      },
      {
        question: 'When should I use lossy mode?',
        answer: 'Use it for screenshots, icons and illustrations, where smaller files matter more than millions of subtle shades. Keep lossless for images that must stay pixel-perfect.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['compress-image-to-kb', 'png-to-jpg', 'remove-image-background', 'favicon-generator'],
  },
  {
    slug: 'compress-pdf-to-kb',
    route: PDF_COMPRESSOR_PATH,
    name: 'Compress PDF to KB',
    shortName: 'Compress PDF',
    cardSummary: 'Shrink a certificate or marksheet PDF under 100 KB, 200 KB, 500 KB or 1 MB.',
    category: 'pdf',
    seoTitle: 'Compress PDF to 100 KB, 200 KB or 500 KB Online | Squeezo',
    seoDescription:
      'Reduce a PDF to a size limit such as 100 KB, 200 KB, 500 KB or 1 MB for exam, job and passport forms. Runs in your browser, so your documents are not uploaded. Also accepts JPG and PNG document photos.',
    h1: 'Compress a PDF to a KB limit',
    intro: 'Pick the limit your form asks for, add your PDF, and check whether the result fits. Your file stays on your device.',
    keywords: [
      'compress pdf to 100kb', 'compress pdf to 200kb', 'compress pdf to 500kb', 'reduce pdf size in kb', 'pdf size reducer for form',
      'compress certificate pdf', 'reduce pdf file size online', 'compress pdf to 1mb', 'jpg to pdf under 200kb',
    ],
    supportedInputs: ['PDF', 'JPG', 'PNG'],
    outputFormats: ['PDF'],
    howItWorks: [
      'Application portals often accept a certificate or marksheet only if the PDF is under a fixed size, such as 200 KB. A readable PDF that already meets the limit is returned byte for byte. When it needs shrinking, the tool first tries a rewrite that does not redraw pages. If that is not enough, it tries redrawing pages as images.',
      'It stops as close under the limit as it can instead of squashing the pages more than needed. If a limit is not possible, it tells you the smallest size it reached, so you can decide what to do next.',
      'You can also add a JPG or PNG photo of a document. It is placed on an A4 page and compressed to the same limit.',
    ],
    steps: [
      'Choose your PDF (or a JPG or PNG of the document).',
      'Pick the limit from the form, such as 200 KB, or type your own. Check the exact byte maximum. KB uses 1,000 bytes and KiB uses 1,024 bytes.',
      'Press Compress, check the first page in the preview, then download.',
    ],
    technicalNotes: [
      'Redrawing pages makes existing text no longer selectable or searchable. Any rewrite can invalidate signatures or remove form fields, links, or attachments. Keep the original for signed or interactive PDFs.',
      'Black and white mode only applies when pages are redrawn. Leave it off for colour photos or stamps that must stay in colour.',
      'Very small limits on long PDFs may not be possible. Upload fewer pages, or ask whether the portal accepts a larger file.',
      'Some portals write KB but mean units of 1,024 bytes. Follow the portal’s exact byte limit when available. This tool treats the maximum as inclusive.',
      'Password-protected PDFs cannot be opened. Remove the password in your PDF viewer first.',
    ],
    faqs: [
      {
        question: 'Will my PDF still look good?',
        answer: 'The tool keeps the pages as sharp as the limit allows. Small limits on many pages mean lower resolution, so check the preview and zoom in on small print before you upload.',
      },
      {
        question: 'Why is the text no longer selectable?',
        answer: 'To go below a certain size, pages have to be turned into images. The result says whether the pages were redrawn. If a readable PDF already fits, it is returned without a rewrite.',
      },
      {
        question: 'What if my PDF is already under the limit?',
        answer: 'A readable, non-empty PDF at or below the selected byte limit is returned unchanged. This preserves the original bytes, not a check of its signatures or its eligibility for a form.',
      },
      {
        question: 'Is there a file size or page limit?',
        answer: 'Files up to 100 MB are accepted. Long PDFs take longer and use more memory on your device, so very large files may work better on a computer than on a phone.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['image-to-pdf', 'compress-image-to-kb', 'form-notice-reader', 'photo-signature-joiner'],
  },

  // ─────────────────────────────────────────────── Resize & edit
  {
    slug: 'image-resizer',
    route: '/tools/image-resizer/',
    name: 'Image Resizer',
    shortName: 'Image Resizer',
    cardSummary: 'Resize images to exact pixels or by percentage.',
    category: 'edit',
    seoTitle: 'Image Resizer: Resize Images to Exact Pixels Online | Squeezo',
    seoDescription:
      'Resize images to exact pixel dimensions such as 200×200, 600×600 or 1080×1080, or by percentage. Batch resize JPG, PNG and WebP for free in your browser.',
    h1: 'Resize images to exact pixel dimensions',
    intro: 'Set an exact width and height or a percentage, keep the proportions, and resize one image or a whole batch.',
    keywords: [
      'image resizer', 'resize image', 'resize image to 200x200', 'resize photo pixels', 'resize image to 600x600',
      'bulk image resizer', 'resize image for instagram',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'With the default format, JPG, PNG and WebP keep their format; GIF becomes a still PNG and BMP becomes JPG.',
      'Resizing changes the number of pixels in an image. Use it when a form or website asks for exact dimensions, such as 200 × 230 pixels, or to make large photos lighter before sharing.',
      'Keep the proportions locked to avoid stretching. If you need an exact shape and the photo has different proportions, choose Cover to crop the edges, or use the Crop tool first to choose which part to keep.',
      'Small images are not enlarged unless you allow it, because enlarging makes photos look soft.',
    ],
    steps: [
      'Choose a preset or type a width and height in pixels. You can also switch to percentage.',
      'Pick how the image should fit: Contain keeps the whole image, Cover fills the size and crops the edges, and Stretch uses the exact size.',
      'Add your images and download the resized files.',
    ],
    technicalNotes: [
      'With the proportions locked, each image in a batch keeps its own shape.',
      'For a file-size limit as well as dimensions, resize first and then use Compress to KB.',
    ],
    faqs: [
      {
        question: 'How do I resize a photo to 200 × 200 without stretching it?',
        answer: 'Choose the 200×200 preset and select Cover. The image fills the square and the extra edges are cropped. Use the Crop tool if you want to choose which part to keep.',
      },
      {
        question: 'Does resizing reduce quality?',
        answer: 'Making an image smaller keeps it sharp. Making a small image larger cannot add detail, so it may look soft.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['crop-image', 'compress-image-to-kb', 'change-image-dpi', 'passport-photo-maker'],
  },
  {
    slug: 'crop-image',
    route: '/tools/crop-image/',
    name: 'Crop Image',
    shortName: 'Crop Image',
    cardSummary: 'Crop, rotate and flip a photo to any size or ratio.',
    category: 'edit',
    seoTitle: 'Crop Image Online: Free Photo Cropper with Ratios | Squeezo',
    seoDescription:
      'Crop an image to a square, 4:3, 16:9, passport ratio or exact pixels. Rotate and flip, then download as JPG, PNG or WebP. Free and private, in your browser.',
    h1: 'Crop an image',
    intro: 'Drag to choose the area you want to keep, pick a ratio or exact size, rotate or flip, and download.',
    keywords: [
      'crop image', 'crop image online', 'photo cropper', 'crop image to square', 'crop image by pixels',
      'crop image in circle', 'rotate image', 'flip image', 'crop photo for passport',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'AVIF', 'GIF', 'BMP', 'HEIC'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Cropping removes the parts of a photo you do not need, such as extra background around a face or the edges of a scanned page. It keeps the original pixels in the area you select, so the crop stays as sharp as the original.',
      'Pick a ratio to keep the shape fixed while you move and resize the frame. Square works for profile pictures, 4:5 for Instagram portraits, 16:9 for video thumbnails, and 7:9 matches the 35 × 45 mm passport size.',
      'You can also type an exact output size in pixels, and rotate or flip the photo before saving.',
    ],
    steps: [
      'Add a photo.',
      'Choose a ratio, or Free for any shape. Drag the frame or its corners to choose the area.',
      'Rotate or flip if needed, optionally set an exact output size, then download.',
    ],
    technicalNotes: [
      'Use arrow keys to move the frame precisely. Hold Shift to move it faster.',
      'JPG output fills transparent areas with white. Choose PNG or WebP to keep transparency.',
    ],
    faqs: [
      {
        question: 'How do I crop a photo to a perfect square?',
        answer: 'Choose the 1:1 ratio, move the frame over the part you want and download. Profile photos on most sites use a square.',
      },
      {
        question: 'Can I crop to an exact pixel size?',
        answer: 'Yes. Set the output width and height under Output size. The selected area is scaled to exactly that size.',
      },
      {
        question: 'Does cropping reduce image quality?',
        answer: 'No. The pixels inside your crop are kept as they are, unless you also set a smaller output size.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['image-resizer', 'passport-photo-maker', 'remove-image-background', 'compress-image-to-kb'],
  },
  {
    slug: 'remove-image-background',
    route: '/tools/remove-image-background/',
    name: 'Background Remover',
    shortName: 'Remove Background',
    cardSummary: 'Remove a photo background and save a transparent PNG.',
    category: 'effects',
    seoTitle: 'Remove Background from Image Free (Transparent PNG) | Squeezo',
    seoDescription:
      'Remove the background from a photo automatically and save a transparent PNG, or replace it with white or any color. Free, no sign-up, and private in your browser.',
    h1: 'Remove the background from an image',
    intro: 'Make a transparent PNG or replace a photo background with a solid color. Free to use, with no account required.',
    keywords: [
      'remove background', 'background remover', 'remove image background', 'make background transparent',
      'transparent png maker', 'white background photo', 'remove background from photo free',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'AVIF'],
    outputFormats: ['PNG', 'WebP', 'JPG with a solid background', 'ZIP for multiple images'],
    howItWorks: [
      'Squeezo detects the main subject and clears the area around it. A photo with good contrast between the subject and background is easier to cut out. Compare Original and Cutout to spot anything the tool missed.',
      'Keep the background transparent if you plan to place the cutout on a slide, a design, or another photo. For product listings that require a white background, choose White and check the edges against it before exporting as JPG.',
    ],
    steps: [
      'Choose up to eight JPG, PNG, WebP, or AVIF images.',
      'Open Refine edges to erase leftover background or restore missing parts of the subject.',
      'Choose Transparent, White, or a custom color. Download the finished image or save multiple cutouts in one ZIP. Use Copy PNG where supported to paste the selected image into another app.',
    ],
    technicalNotes: [
      'Standard loads its model when processing starts and reuses it while images remain in the tool. After you remove the last image, the next photo starts a new session.',
      'On supported devices, High can download about 115 MB when you process a photo. Your browser may reuse the model but can clear its cache. Check fine edges in the preview. To save data, choose Standard before adding images.',
      'Exports keep the original proportions, up to 4,096 pixels on the longest side.',
    ],
    faqs: [
      {
        question: 'Can I remove a JPG background and save a transparent PNG?',
        answer: 'Yes. Add the JPG, keep Transparent selected, and choose PNG as the download format. WebP also supports transparency. Choose a solid color if you need a JPG output.',
      },
      {
        question: 'What if the cutout misses hair, fur, or a thin edge?',
        answer: 'Open Refine edges and use Restore to paint back missing details, or Erase to remove leftover background. If High is available, you can try it on a new run and compare the edges before saving.',
      },
      {
        question: 'Why is the background still visible between bicycle spokes?',
        answer: 'The cutout can treat small enclosed gaps as part of the subject. Open Refine edges, choose Brush on image, and use Erase with a small brush inside each gap. Choose Finish brushing to scroll again on a phone. Check the result against the dark and light preview backgrounds before you save.',
      },
      {
        question: 'Can I remove backgrounds from multiple photos at once?',
        answer: 'Yes. Add up to eight images and review each cutout before downloading a ZIP. For a set of product photos, choose White and JPG once to apply those export settings across the batch.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['crop-image', 'passport-photo-maker', 'png-compressor', 'image-resizer'],
    exampleImages: [backgroundRemovalExamples.cutout, backgroundRemovalExamples.original],
  },
  {
    slug: 'change-image-dpi',
    route: '/tools/change-image-dpi/',
    name: 'Change Image DPI',
    shortName: 'Change DPI',
    cardSummary: 'Set a photo to 200, 300 or any DPI without resizing it.',
    category: 'edit',
    seoTitle: 'Change Image DPI Online (300 DPI, 200 DPI) | Squeezo',
    seoDescription:
      'Change the DPI of a JPG or PNG to 72, 200, 300 or 600 without changing pixels or quality. See the print size in cm and inches. Free and private.',
    h1: 'Change image DPI',
    intro: 'Set the DPI of a JPG or PNG for printing or an application form. The pixels and quality stay the same.',
    keywords: [
      'change image dpi', 'image dpi converter', 'convert image to 300 dpi', 'change dpi to 200',
      'dpi changer', 'set photo dpi', 'image dpi checker',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC'],
    outputFormats: ['JPG', 'PNG'],
    howItWorks: [
      'The DPI tag suggests a print size. If the print dialog uses it without scaling, a 600-pixel-wide photo prints 2 inches wide at 300 DPI or 3 inches wide at 200 DPI.',
      'Some application forms check this label and ask for a specific value, such as 200 DPI. For JPG and PNG, only the density metadata changes. The pixels are not re-compressed. WebP and HEIC are saved as JPG.',
    ],
    steps: [
      'Choose a DPI, or type your own value.',
      'Add one or more images. The current DPI and printed size are shown for each file.',
      'Download the updated files.',
    ],
    technicalNotes: [
      'For a 35 × 45 mm print at a minimum of 300 pixels per inch (PPI), divide each edge in mm by 25.4, multiply by 300 and round up: 414 × 532 pixels. Rounding to the nearest pixel gives 413 × 531, just below 300 PPI on both edges.',
      'Changing the tag cannot add detail. If a form specifies exact pixel dimensions, follow those instead. Use Image Resizer to change the pixel count.',
    ],
    faqs: [
      {
        question: 'Does changing DPI reduce quality?',
        answer: 'JPG and PNG keep their original pixels. WebP and HEIC are converted to JPG, which can lose detail and does not support transparency.',
      },
      {
        question: 'How do I convert an image to 300 DPI?',
        answer: 'Choose 300, add the image and download it. The printed size shown below the file tells you how large it will print at that setting.',
      },
      {
        question: 'Will the file size change?',
        answer: 'A JPG or PNG can change slightly when its density tag is added. WebP and HEIC files are converted to JPG, so the size can change substantially.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['image-resizer', 'passport-photo-maker', 'increase-image-size-in-kb', 'compress-image-to-kb'],
  },
  {
    slug: 'remove-image-metadata',
    route: '/tools/remove-image-metadata/',
    name: 'Remove Image Metadata',
    shortName: 'Remove Metadata',
    cardSummary: 'See and remove hidden GPS location and camera details.',
    category: 'web',
    seoTitle: 'Remove EXIF & GPS Location Data from Photos | Squeezo',
    seoDescription:
      'See the hidden location, date and camera details stored in a photo, then remove them before you share it. Works with JPG, PNG, WebP and HEIC. Free and private.',
    h1: 'Remove location and metadata from photos',
    intro: 'See the hidden GPS location, date and camera details stored in a photo, remove them, and check the clean file.',
    keywords: [
      'remove exif data', 'remove gps from photo', 'remove image metadata', 'remove location from photo',
      'exif viewer', 'check photo metadata',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'HEIF'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Phones and cameras store extra information inside every photo, called EXIF metadata. It can include the exact GPS location where the photo was taken, the date and time, and the phone model. Anyone who downloads the original file can read it.',
      'This tool shows supported tags, removes the groups you choose, then reads the output again so you can check the result. Format information such as stored print density may remain.',
    ],
    steps: [
      'Add a photo to see the metadata it contains.',
      'Choose all supported groups, or only groups such as location.',
      'Check GPS and the remaining detected tags before downloading.',
    ],
    technicalNotes: [
      'Even after GPS tags are removed, street signs and landmarks can reveal where the photo was taken. Check the image itself before sharing.',
      'Photos that rely on a rotation tag are straightened before the tag is removed, so they stay upright.',
    ],
    faqs: [
      {
        question: 'Does removing metadata reduce quality?',
        answer: 'Ordinary JPG, PNG and WebP files can be cleaned without re-encoding pixels. HEIC/HEIF is converted to JPG, and files relying on a rotation tag may be re-encoded to stay upright. Removing a color profile can change how colors display.',
      },
      {
        question: 'How do I know the location was really removed?',
        answer: 'Look for GPS after in the audit. “No longer detected” means Squeezo found GPS tags before cleaning but not after. “Not detected” means neither scan found GPS tags.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['heic-to-jpg', 'jpg-compressor', 'crop-image', 'compress-image-to-kb'],
  },

  // ─────────────────────────────────────────────── Convert
  {
    slug: 'heic-to-jpg',
    route: '/tools/heic-to-jpg/',
    name: 'HEIC to JPG Converter',
    shortName: 'HEIC to JPG',
    cardSummary: 'Convert iPhone HEIC photos to JPG.',
    category: 'convert',
    seoTitle: 'HEIC to JPG Converter: Convert iPhone Photos Free | Squeezo',
    seoDescription:
      'Convert iPhone HEIC and HEIF photos to JPG in bulk. Works on Windows, Android and Mac, with no app to install. Your photos stay on your device.',
    h1: 'Convert HEIC to JPG',
    intro: 'Turn iPhone HEIC photos into JPG files that open everywhere. Convert one photo or a whole batch.',
    keywords: [
      'heic to jpg', 'heic to jpeg', 'convert iphone photo to jpg', 'heic converter', 'open heic on windows',
      'convert heic files',
    ],
    supportedInputs: ['HEIC', 'HEIF'],
    outputFormats: ['JPG'],
    howItWorks: [
      'iPhones save photos in HEIC format to save space. Many Windows programs, Android apps and upload forms cannot open HEIC files, so they need to be converted to JPG first.',
      'This tool converts HEIC to JPG at high quality and keeps portrait photos upright. The converter loads only when you use this page, and it runs on your device.',
    ],
    steps: [
      'Add one or more HEIC or HEIF photos.',
      'Keep the default quality of 90%, or change it.',
      'Download each JPG or all of them as a ZIP.',
    ],
    technicalNotes: [
      'To stop your iPhone saving HEIC, go to Settings > Camera > Formats and choose Most Compatible.',
      'The first conversion can take a few seconds while the converter loads.',
    ],
    faqs: [
      {
        question: 'Why does the first conversion take a moment?',
        answer: 'The HEIC converter is downloaded only when you need it, so other pages stay fast. Later photos convert immediately.',
      },
      {
        question: 'Will converting reduce quality?',
        answer: 'At 90% quality the difference is not visible in normal viewing. Choose 95% or higher for printing.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['compress-image-to-kb', 'remove-image-metadata', 'image-to-pdf', 'jpg-compressor'],
  },
  {
    slug: 'png-to-jpg',
    route: '/tools/png-to-jpg/',
    name: 'PNG to JPG Converter',
    shortName: 'PNG to JPG',
    cardSummary: 'Convert PNG images to smaller JPG files.',
    category: 'convert',
    seoTitle: 'PNG to JPG Converter: Convert PNG to JPEG Free | Squeezo',
    seoDescription:
      'Convert PNG to JPG in bulk with adjustable quality and a background color for transparent areas. Free, fast and private, right in your browser.',
    h1: 'Convert PNG to JPG',
    intro: 'Convert PNG images to JPG, choose a background color for transparent areas, and download one file or a ZIP.',
    keywords: [
      'png to jpg', 'png to jpeg', 'convert png to jpg', 'png to jpg converter', 'png to jpg high quality',
      'png to jpg without losing quality',
    ],
    supportedInputs: ['PNG'],
    outputFormats: ['JPG'],
    howItWorks: [
      'PNG files are often much larger than they need to be for photos and screenshots. JPG is accepted by almost every website and upload form, and is usually far smaller.',
      'JPG cannot store transparency, so transparent areas are filled with a color you choose. White is the usual choice for documents and product photos.',
    ],
    steps: [
      'Choose a background color for any transparent areas.',
      'Set the JPG quality. 90% keeps photos and text sharp.',
      'Add your PNG files and download the JPGs.',
    ],
    technicalNotes: [
      'Keep PNG for logos and graphics that need a transparent background.',
      'For text-heavy screenshots, use 90% quality or higher to keep letters crisp.',
    ],
    faqs: [
      {
        question: 'Will my transparent background turn black?',
        answer: 'No. Transparent areas are filled with the background color you choose, which is white by default.',
      },
      {
        question: 'Does converting PNG to JPG reduce quality?',
        answer: 'JPG uses lossy compression, but at 90% quality the difference is very hard to see. The file is usually much smaller.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['jpg-to-png', 'png-compressor', 'compress-image-to-kb', 'webp-to-jpg'],
  },
  {
    slug: 'jpg-to-png',
    route: '/tools/jpg-to-png/',
    name: 'JPG to PNG Converter',
    shortName: 'JPG to PNG',
    cardSummary: 'Convert JPG photos to lossless PNG.',
    category: 'convert',
    seoTitle: 'JPG to PNG Converter: Convert JPEG to PNG Free | Squeezo',
    seoDescription:
      'Convert JPG and JPEG images to PNG in bulk, without further quality loss. Free and private in your browser. Need a transparent background? Remove it in one click.',
    h1: 'Convert JPG to PNG',
    intro: 'Convert JPG images to PNG for editing or for forms that require PNG. Convert one image or a batch.',
    keywords: [
      'jpg to png', 'jpeg to png', 'convert jpg to png', 'jpg to png converter', 'jpg to png high quality',
      'jpg to png transparent',
    ],
    supportedInputs: ['JPG', 'JPEG'],
    outputFormats: ['PNG'],
    howItWorks: [
      'PNG stores every pixel without lossy compression, so a PNG does not lose more quality when you edit and save it again. Some forms and design tools also require PNG.',
      'Converting does not add a transparent background by itself. To make the background transparent, use the background remover, which saves a transparent PNG.',
    ],
    steps: [
      'Add one or more JPG files.',
      'Wait for the conversion. It takes a moment for large photos.',
      'Download the PNG files individually or as a ZIP.',
    ],
    technicalNotes: [
      'A PNG of a photo is usually 3 to 5 times larger than the JPG. Keep JPG when file size matters.',
    ],
    faqs: [
      {
        question: 'Does JPG to PNG make the background transparent?',
        answer: 'No. A JPG has no transparency to keep. Use the background remover to cut out the subject and download a transparent PNG.',
      },
      {
        question: 'Why is the PNG larger than my JPG?',
        answer: 'PNG keeps every pixel exactly, while JPG throws away detail the eye barely notices. That makes PNG files of photos larger.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['png-to-jpg', 'remove-image-background', 'png-compressor', 'image-resizer'],
  },
  {
    slug: 'webp-to-jpg',
    route: '/tools/webp-to-jpg/',
    name: 'WebP to JPG Converter',
    shortName: 'WebP to JPG',
    cardSummary: 'Convert WebP to JPG for apps and forms that require JPG.',
    category: 'convert',
    seoTitle: 'WebP to JPG Converter: Convert WebP Free | Squeezo',
    seoDescription:
      'Convert WebP images downloaded from websites to JPG in bulk. Choose quality and a background color for transparent areas. Free and private.',
    h1: 'Convert WebP to JPG',
    intro: 'Convert WebP to JPG for software or forms that require JPEG. Check the form’s size and pixel limits separately.',
    keywords: ['webp to jpg', 'webp to jpeg', 'convert webp to jpg', 'webp converter', 'open webp file', 'save webp as jpg'],
    supportedInputs: ['WebP'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Some older programs and online forms ask for JPG instead of WebP. Conversion changes the file format, not whether a file meets a separate upload rule.',
      'If the WebP has transparent areas, they are filled with the background color you choose, because JPG cannot store transparency.',
    ],
    steps: [
      'Pick a background color in case any image has transparent areas.',
      'Set the JPG quality (90% by default).',
      'Add your WebP files and download the JPGs.',
    ],
    technicalNotes: ['Animated WebP files are saved as a still image from the first frame.'],
    faqs: [
      {
        question: 'Why do I need a background color?',
        answer: 'JPG cannot store transparent pixels. Choose white or another fill color for transparent areas before converting.',
      },
      {
        question: 'Can I convert many WebP files at once?',
        answer: 'Yes. Add them all together and download the JPGs in a single ZIP file.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['jpg-to-webp', 'png-to-jpg', 'heic-to-jpg', 'compress-image-to-kb'],
  },
  {
    slug: 'jpg-to-webp',
    route: '/tools/jpg-to-webp/',
    name: 'JPG to WebP Converter',
    shortName: 'JPG to WebP',
    cardSummary: 'Convert JPG to WebP and compare the finished file sizes.',
    category: 'convert',
    seoTitle: 'JPG to WebP Converter: Compare File Sizes | Squeezo',
    seoDescription:
      'Convert JPG photos to WebP, preview the result and compare real file sizes. Adjust quality and download files individually or as a ZIP. Runs in your browser.',
    h1: 'Convert JPG to WebP',
    intro: 'Convert JPG photos to WebP, then compare the new file size and preview before downloading.',
    keywords: ['jpg to webp', 'jpeg to webp', 'convert jpg to webp', 'webp converter', 'bulk jpg to webp'],
    supportedInputs: ['JPG', 'JPEG'],
    outputFormats: ['WebP'],
    howItWorks: [
      'WebP can reduce the size of a photo, but converting a small or heavily compressed JPG can produce a larger file. The quality slider controls the new encoding, not the quality of your original.',
      'Each result compares the actual input and output sizes so you can choose which version to keep.',
    ],
    steps: [
      'Add one or more JPG files.',
      'Preview the result at the chosen WebP quality. Lower it if the file is too large.',
      'Download each WebP file or a ZIP of all of them.',
    ],
    technicalNotes: ['Keep a JPG copy if you also need to send the image to people using older software.'],
    faqs: [
      {
        question: 'Can WebP be larger than JPG?',
        answer: 'Yes. A heavily compressed JPG may already be smaller than the converted WebP. Compare each result instead of assuming a saving.',
      },
      {
        question: 'What quality should I use?',
        answer: 'Start with the default and compare the preview. A quality value in WebP is not equivalent to the same number on a JPG quality slider.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['webp-to-jpg', 'jpg-compressor', 'image-resizer', 'compress-image-to-kb'],
  },
  {
    slug: 'image-to-pdf',
    route: '/tools/image-to-pdf/',
    name: 'Image to PDF Converter',
    shortName: 'Image to PDF',
    cardSummary: 'Combine JPG, PNG, WebP and HEIC/HEIF stills into one PDF.',
    category: 'pdf',
    seoTitle: 'Image to PDF: Combine Photos into One PDF | Squeezo',
    seoDescription:
      'Combine JPG, PNG, WebP and HEIC stills into one PDF. Reorder pages, choose standard or exact print sizes, and see page dimensions before downloading. Private, no watermark.',
    h1: 'Convert images to PDF',
    intro: 'Put your photos or scans in order, choose a page size, and save them as one PDF.',
    keywords: [
      'jpg to pdf', 'image to pdf', 'png to pdf', 'combine images into one pdf', 'photos to pdf', 'multiple images to pdf',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC/HEIF'],
    outputFormats: ['PDF'],
    howItWorks: [
      'Use this tool to send several photos or scanned pages as a single document, for example certificates, receipts or ID scans for an application.',
      'Each image becomes one page without cropping. Choose a standard or custom paper size, or use Fit to each image and set the pixels per inch to control its printed size. Page previews show the resulting dimensions.',
    ],
    steps: [
      'Add your JPG, PNG, WebP or HEIC/HEIF still images.',
      'Drag them into the right order, or use the arrow buttons.',
      'Choose a page size, orientation and margins, then create the PDF.',
    ],
    technicalNotes: [
      'If the PDF must be under a size limit, choose Optimize size and lower the image quality before creating it.',
      'No watermark is added. You can add up to 50 images at a time; large jobs also depend on your device’s memory.',
    ],
    faqs: [
      {
        question: 'Can I mix portrait and landscape images?',
        answer: 'Yes. With Auto orientation, each page turns to match its image.',
      },
      {
        question: 'Is there a watermark or page limit?',
        answer: 'No watermark is added. You can add up to 50 images at a time, and the PDF is created on your device.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['heic-to-jpg', 'compress-image-to-kb', 'crop-image', 'passport-photo-maker'],
  },
  {
    slug: 'favicon-generator',
    route: '/tools/favicon-generator/',
    name: 'Favicon Generator',
    shortName: 'Favicon Generator',
    cardSummary: 'Make a favicon from a logo, initials or an emoji.',
    category: 'web',
    seoTitle: 'Favicon Generator from a Logo, Initials or Emoji | Squeezo',
    seoDescription:
      'Make a favicon from a logo, initials or an emoji in your browser. Download a ZIP with favicon.ico, PNG and SVG icons, and a web manifest, then copy the HTML tags.',
    h1: 'Create a favicon for your website',
    intro: 'Start with a logo, your initials or an emoji. Preview it at browser-tab size, download the icon set, then copy the HTML tags for your website.',
    keywords: ['favicon generator', 'png to ico', 'create favicon', 'favicon from logo', 'favicon maker', 'apple touch icon'],
    supportedInputs: ['PNG', 'JPG', 'WebP', 'SVG', 'Text'],
    outputFormats: ['ZIP with ICO, PNG, SVG and site.webmanifest'],
    howItWorks: [
      'A favicon is the small icon shown in browser tabs, bookmarks and on phone home screens. Each place needs a different size, so you need several files.',
      'The ZIP includes a multi-size favicon.ico, PNG and SVG icons, and a maskable Android icon with extra padding.',
    ],
    steps: [
      'Choose Text Monogram Icon for initials or an emoji, or Upload Logo for a square image. Emoji appearance depends on the device font.',
      'Adjust the background, padding and corner rounding while watching the preview.',
      'Download the ZIP, upload the files to your website and paste the HTML code into the head section.',
    ],
    technicalNotes: ['SVG uploads are checked for scripts before they are used.'],
    faqs: [
      {
        question: 'Which files are included?',
        answer: 'favicon.ico (16, 32 and 48 pixels), favicon-16x16.png, favicon-32x32.png, favicon.svg, apple-touch-icon.png, Android icons at 192 and 512 pixels, a maskable icon, and site.webmanifest.',
      },
      {
        question: 'What size should my logo be?',
        answer: 'Use a square image at least 512 × 512 pixels. Simple shapes and bold letters stay readable at 16 pixels.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['png-compressor', 'image-resizer', 'crop-image', 'remove-image-background'],
  },

  // ─────────────────────────────────────────────── Forms & ID photos
  {
    slug: 'form-notice-reader',
    route: NOTICE_READER_PATH,
    name: 'Form Notice Reader',
    shortName: 'Notice Reader',
    cardSummary: 'Paste an exam or job notice and get the photo, signature and document rules as a clear list.',
    category: 'documents',
    seoTitle: 'Form Notice Reader: Find Photo, Signature and KB Rules | Squeezo',
    seoDescription:
      'Paste the upload section of an exam, job or passport notice, or upload its PDF, and get the photo, signature, thumb impression and document size rules in a clear, editable list. Reads text in your browser.',
    h1: 'Read the photo and signature rules from a notice',
    intro: 'Paste the upload instructions or add the notice PDF. We list the size, pixel and file type rules for you to check and use.',
    keywords: [
      'photo size requirement from notice', 'signature size in kb', 'exam form photo size', 'extract photo signature size from pdf',
      'notice photo upload instructions', 'application form image requirements', 'thumb impression size',
    ],
    supportedInputs: ['Pasted text', 'PDF with text', 'Screenshot (only when the AI service is on)'],
    outputFormats: ['Editable rule list'],
    howItWorks: [
      'Exam and job notices bury the upload rules in long paragraphs: "20 KB to 50 KB", "3.5 cm x 4.5 cm", "140 x 60 pixels", "JPG only". This tool finds those numbers and sorts them under Photo, Signature, Thumb impression and Documents, so you can see them at a glance.',
      'It works inside your browser with a reader built for the way Indian notices are written. If the optional AI service is available, you can choose a second reading. Rules with strict limits, preferred dimensions or a required live photo stay with the browser’s reading so those distinctions are not lost.',
      'It only lists what the notice says. If a rule is missing, it shows "Not found" instead of guessing. Every value can be edited, and you should always confirm the numbers against the official notice.',
    ],
    steps: [
      'Paste the photo and signature section of the notice, or upload the notice PDF and let the tool find the right pages.',
      'Press Find the upload rules and check each card. Fix any value that looks wrong, and choose how the notice counts 1 KB.',
      'Open the application kit builder with these rules, or jump straight to the compress tools with your KB limit.',
    ],
    technicalNotes: [
      'Paste only the upload section for the best result. A whole notice contains many numbers that are not about files.',
      'A scanned notice (a PDF made of pictures) has no text to read. Take a screenshot instead, which needs the AI service, or type the text in.',
      'Rules like black ink, recent photographs or no cap are shown as notes, because they cannot be applied to a file automatically.',
      'When a notice does not say whether 1 KB is 1024 or 1000 bytes, leave a few KB of room under the limit.',
    ],
    faqs: [
      {
        question: 'Is my notice sent to a server?',
        answer: 'By default no: the text is read in your browser. If the optional AI service is available and you choose to use it, only the notice text or notice screenshot is sent. Your own photos, signatures and documents are never sent by this tool.',
      },
      {
        question: 'How accurate is it?',
        answer: 'Notices are written in many styles, so a reader can miss or misread a rule. That is why every value is editable, missing values stay empty, and the page asks you to confirm against the official notice before you upload anything.',
      },
      {
        question: 'Can it read a scanned PDF or a photo of the notice?',
        answer: 'A PDF made of scanned pictures has no text to extract. A screenshot can be read only when the AI service is switched on. Otherwise paste the text or type the numbers into the cards.',
      },
      {
        question: 'Does it work for every exam?',
        answer: 'It is not tied to any exam or board. It looks for common wording such as file size ranges, pixel sizes, centimetres, DPI and file types under photograph, signature, thumb impression and document headings.',
      },
    ],
    relatedSlugs: ['compress-image-to-kb', 'signature-resizer', 'passport-photo-maker', 'compress-pdf-to-kb'],
  },
  {
    slug: 'passport-photo-maker',
    route: '/tools/passport-photo-maker/',
    name: 'Passport Photo Maker',
    shortName: 'Passport Photo',
    cardSummary: 'Make passport and visa photos, and print sheets.',
    category: 'documents',
    seoTitle: 'Passport Photo Maker Online: India, US, UK & Visa Sizes | Squeezo',
    seoDescription:
      'Make a passport or visa photo at the correct size: India 630×810 px, 35×45 mm, US 2×2 inch and more. Download a digital photo or a printable 4×6 or A4 sheet.',
    h1: 'Make a passport size photo',
    intro: 'Choose your country or document, line up your face with the guides, and download a digital photo or a printable sheet.',
    keywords: [
      'passport photo maker', 'passport size photo', 'indian passport photo', '35x45 mm photo', '2x2 photo',
      'passport photo 4x6 sheet', 'visa photo maker',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP'],
    outputFormats: ['JPG digital photo', 'JPG 4×6 print sheet', 'JPG A4 print sheet'],
    howItWorks: [
      'Passport and visa photos have rules for size, head position and background. A preset sets the frame and guides; check the official instructions for additional limits and permitted edits.',
      'Line up your eyes and chin with the guides by dragging, zooming and straightening the photo. Then download a single photo for an online application, or a sheet of photos to print at a photo shop or at home.',
    ],
    steps: [
      'Add a front-facing photo taken in even light against a plain, light background.',
      'Choose your document, such as Indian passport (630 × 810 px), 35 × 45 mm or US 2 × 2 inch.',
      'Drag and zoom until your face fits the guides, then download the photo or a print sheet.',
    ],
    technicalNotes: [
      'Passport Seva specifies a 630 × 810 pixel unaltered color photo on white. Its photo guideline does not give a KB range; check your specific application before submitting.',
      'When printing a sheet, set the printer to Actual size or 100%, not Fit to page.',
      'Rules change. Check the latest official instructions for your application.',
    ],
    faqs: [
      {
        question: 'What size is an Indian passport photo?',
        answer: 'The Passport Seva photo guide specifies 630 × 810 pixels. Upload and print instructions can differ by application or mission, so follow the instructions that apply to yours.',
      },
      {
        question: 'How do I print the sheet at the right size?',
        answer: 'Print on 4 × 6 inch or A4 photo paper with scaling set to Actual size or 100%. Turn off Fit to page.',
      },
      {
        question: 'Can I change the background to white?',
        answer: 'For Passport Seva, retake the photo against a plain white background instead of replacing it digitally. For other documents, check the official rules on photo edits before uploading.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['signature-resizer', 'photo-signature-joiner', 'crop-image', 'compress-image-to-kb'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  {
    slug: 'signature-resizer',
    route: '/tools/signature-resizer/',
    name: 'Signature Resizer',
    shortName: 'Signature Resizer',
    cardSummary: 'Check or resize a signature before submitting a form.',
    category: 'documents',
    seoTitle: 'Signature Resizer & File Check for Exam Forms | Squeezo',
    seoDescription:
      'Check a signature’s actual format, bytes and dimensions before uploading. Resize and clean up a JPG for JEE Main, SSC, IBPS and other forms, privately in your browser.',
    h1: 'Resize a signature for online forms',
    intro: 'Check a signature you already have, or crop, clean and resize one for your form. Your file stays on this device.',
    keywords: [
      'signature resizer', 'resize signature to 20kb', 'signature 140x60', 'signature resize for ssc',
      'signature resize for ibps', 'signature resize for upsc', 'signature size for neet',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP'],
    outputFormats: ['JPG'],
    howItWorks: [
      'The file check reads the actual image format, size and pixel dimensions. A JPG filename alone does not make it a JPEG. Check the official instructions for rules this tool cannot verify, such as legibility.',
      'If you need to make a new file, the editor trims extra space, lightens shadows and saves a JPG. It checks the result first and warns if it is outside the selected limits.',
    ],
    steps: [
      'Use the ink color and paper specified by your form, and take a well-lit photo.',
      'Add the photo and choose your exam or form, or enter a custom size.',
      'If you need a new JPG, adjust the crop and cleanup, check the result, then download.',
    ],
    technicalNotes: [
      'Each preset lists the official source and the date it was last checked. Always confirm with the latest notification.',
      'Avoid shadows on the paper. Daylight near a window works well.',
    ],
    faqs: [
      {
        question: 'Why was my signature rejected for being too small in KB?',
        answer: 'Some forms have a minimum as well as a maximum. Choose your form and compare the exact bytes in the file check with the selected range.',
      },
      {
        question: 'Can I use blue ink?',
        answer: 'Use blue ink only if your form permits it. Some notices explicitly require black ink.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['photo-signature-joiner', 'passport-photo-maker', 'increase-image-size-in-kb', 'compress-image-to-kb'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  {
    slug: 'photo-signature-joiner',
    route: '/tools/photo-signature-joiner/',
    name: 'Photo and Signature Joiner',
    shortName: 'Photo + Signature Joiner',
    cardSummary: 'Join a photo and signature into one image for forms.',
    category: 'documents',
    seoTitle: 'Photo and Signature Joiner Online (Merge into One JPG) | Squeezo',
    seoDescription:
      'Join a photo and signature into one JPG. Set minimum and maximum file sizes, see the exact byte count, and download privately in your browser.',
    h1: 'Join a photo and signature into one image',
    intro: 'Combine both images in one JPG and check its exact file size before downloading. Only combine them if the form asks for one file.',
    keywords: [
      'photo and signature joiner', 'merge photo and signature', 'combine photo and signature',
      'photo signature joiner online', 'passport photo and signature joiner',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC'],
    outputFormats: ['JPG'],
    howItWorks: [
      'If your form asks for one file, you can stack the signature below the photo or place them side by side on a white background. If the form gives you separate upload fields, keep the files separate.',
      'Choose the output width and maximum file size. For forms with a range, open Exact form limits to set a minimum and choose whether 1 KB means 1,024 or 1,000 bytes. The result shows the exact byte count and warns if it falls outside your settings.',
    ],
    steps: [
      'Add your photo and your signature.',
      'Choose the output width and the maximum size in KB from your form.',
      'Check the preview and download the combined JPG.',
    ],
    technicalNotes: [
      'Crop the photo and the signature first if they have extra space around them. The Signature resizer can trim and clean a signature.',
      'If your form gives exact dimensions for the combined image, enter its width here and then use the Image resizer if the height must also match.',
    ],
    faqs: [
      {
        question: 'Can I put the signature next to the photo instead of below it?',
        answer: 'Yes. Choose Side by side under Layout.',
      },
      {
        question: 'What if the combined image is over the KB limit?',
        answer: 'The tool lowers the JPG quality step by step until it fits your limit. If that is not enough, reduce the output width.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['signature-resizer', 'passport-photo-maker', 'compress-image-to-kb', 'crop-image'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  // ─────────────────────────────────────────────── Edit (new)
  {
    slug: 'add-watermark',
    route: '/tools/add-watermark/',
    name: 'Add Watermark to Photo',
    shortName: 'Add watermark',
    cardSummary: 'Put your name or © text on photos, one image or a whole batch.',
    category: 'effects',
    seoTitle: 'Add Watermark to Photo Online Free (Text, Batch, No Upload) | Squeezo',
    seoDescription:
      'Add a text watermark to photos for free. Choose position, size, opacity and color, or repeat it across the image. Watermark many photos at once, privately in your browser.',
    h1: 'Add a watermark to your photos',
    intro: 'Type your name or brand, place it where you like, and download one photo or a ZIP of all of them.',
    keywords: [
      'add watermark to photo', 'watermark image online free', 'add text to image', 'batch watermark photos',
      'copyright watermark', 'watermark maker', 'put name on photo', 'logo watermark',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'A watermark shows who owns a photo and discourages people from reusing it without credit. Photographers, online sellers and creators add one before sharing pictures on Instagram, marketplaces or a portfolio.',
      'Choose one of nine positions, or repeat the text diagonally across the whole image so it cannot simply be cropped out. The size is set as a share of the photo, so the watermark looks the same on every image in a batch, whatever its resolution.',
    ],
    steps: [
      'Add one or more photos.',
      'Type your watermark text and choose its position, size, opacity and color.',
      'Download the current photo, or all of them as a ZIP.',
    ],
    technicalNotes: [
      'A repeated, semi-transparent watermark at 30–50% opacity is the hardest to remove while keeping the photo visible.',
      'White text with a shadow reads well on most photos. Use black on very bright images.',
      'Photos are saved at their full original resolution.',
    ],
    faqs: [
      { question: 'Can I watermark many photos at once?', answer: 'Yes. Add as many photos as you like; the same watermark is applied to each, and “Download all” saves them as a ZIP.' },
      { question: 'Does Squeezo add its own watermark?', answer: 'No. Only the text you type is added, and there are no limits or sign-up.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['blur-image', 'image-resizer', 'jpg-compressor', 'remove-image-metadata'],
  },
  {
    slug: 'rotate-image',
    route: '/tools/rotate-image/',
    name: 'Rotate & Flip Image',
    shortName: 'Rotate & flip',
    cardSummary: 'Rotate by 90°, straighten a tilted photo, or mirror an image.',
    category: 'edit',
    seoTitle: 'Rotate, Straighten or Flip a Photo Online | Squeezo',
    seoDescription:
      'Rotate a photo 90°, mirror it, or straighten a tilted horizon in half-degree steps. Try the sample or use your own images privately in your browser.',
    h1: 'Rotate, straighten or flip an image',
    intro: 'Turn a sideways photo upright, fix a tilted horizon, or mirror a selfie. Batch rotate many images at once.',
    keywords: [
      'rotate image', 'rotate photo online', 'flip image', 'mirror image', 'rotate jpg', 'straighten photo',
      'rotate picture 90 degrees', 'flip photo horizontally', 'rotate pdf image',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Phone photos and scans often come out sideways or upside down, and selfies are mirrored. This tool turns the actual pixels, so the image stays the right way up in every app, form and website, not just on your phone.',
      'Use Left or Right for quarter turns, or adjust the Straighten slider in half-degree steps. To level a horizon from measurements, use two points on the original image. Enter their horizontal distance and how far the right point sits below the left (negative if it sits higher). The tool suggests a correction up to 45° in either direction.',
    ],
    steps: ['Add one or more images.', 'Rotate, flip or straighten until the preview looks right.', 'Download the image, or all of them as a ZIP.'],
    technicalNotes: [
      'Try it without a file: the sample horizon drops 16 pixels over 160 pixels from left to right. Apply the suggested 5.5° counterclockwise correction. Applying a measurement replaces prior rotations and flips. By default the canvas expands. Choose Keep original canvas size to clip the rotated image to its original frame without scaling. Uncovered corners still use the corner fill you choose.',
      'The image is drawn upright using its EXIF orientation first, so phone photos are never rotated twice.',
      'Choose PNG or WebP to keep transparent corners after straightening. JPG fills them with white.',
    ],
    faqs: [
      { question: 'Does rotating reduce quality?', answer: '90° turns and flips keep every pixel. Saving as JPG re-encodes the image at high quality; choose PNG for a lossless copy.' },
      { question: 'Why does my photo look rotated in one app but not another?', answer: 'Many phones store a rotation flag instead of turning the pixels. Saving it here bakes the correct orientation into the image itself.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['crop-image', 'image-resizer', 'add-watermark', 'photo-filters'],
  },
  {
    slug: 'photo-filters',
    route: '/tools/black-and-white-photo/',
    name: 'Black & White Photo & Filters',
    shortName: 'Black & white / filters',
    cardSummary: 'Make a photo black and white, sepia or vintage, and adjust brightness.',
    category: 'effects',
    seoTitle: 'Black and White Photo Converter & Photo Filters Online Free | Squeezo',
    seoDescription:
      'Convert a photo to grayscale or pure black and white with an adjustable cutoff. Preview the result and save as PNG. Free, with no upload.',
    h1: 'Black and white photo converter and filters',
    intro: 'Keep shades of gray, or use a cutoff for pure black and white. Includes sepia and other filters.',
    keywords: [
      'black and white photo', 'convert image to black and white', 'grayscale image', 'sepia filter',
      'photo filters online', 'brighten photo', 'increase contrast', 'vintage filter', 'invert image colors', 'photo editor',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Black and white photos remove distracting color and make portraits, scanned documents and signatures look cleaner. The conversion uses perceptual brightness weights, so skin tones and skies keep natural contrast instead of turning flat grey.',
      'Pick a filter such as Black & white, Sepia, Vintage, Vivid, Warm or Cool, then adjust brightness, contrast, saturation and warmth. The same settings can be applied to a whole batch.',
    ],
    steps: ['Add one or more photos.', 'Choose a filter and adjust the sliders until the preview looks right.', 'Download the photo, or all of them as a ZIP.'],
    technicalNotes: [
      'For faint ink, try B&W high contrast first. If you need exactly black and white, choose Pure black & white and raise the cutoff if strokes disappear, or lower it if paper specks remain.',
      'Choose PNG to preserve transparency and exact black and white pixel values. JPG fills transparent areas with white and lossy compression can introduce gray pixels.',
    ],
    faqs: [
      { question: 'Is grayscale the same as black and white?', answer: 'Not quite. Grayscale keeps intermediate shades. Pure black & white uses a brightness cutoff: pixels meeting the cutoff become white and darker ones become black. Neither mode removes transparency when saved as PNG.' },
      { question: 'Can I brighten a dark photo?', answer: 'Yes. Start with Original and raise Brightness, then add a little Contrast so the photo does not look washed out.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['rotate-image', 'crop-image', 'blur-image', 'add-watermark'],
  },
  {
    slug: 'blur-image',
    route: '/tools/blur-image/',
    name: 'Blur & Pixelate Image',
    shortName: 'Blur / pixelate',
    cardSummary: 'Blur or pixelate photos, or cover private text with a solid box.',
    category: 'effects',
    seoTitle: 'Blur a Photo or Redact Text in a Screenshot | Squeezo',
    seoDescription:
      'Blur or pixelate a photo, or tap two corners to cover text in a screenshot with a solid black box. Save the redacted PNG in your browser.',
    h1: 'Blur, pixelate or redact an image',
    intro: 'Blur a photo for a softer look. To cover private text, choose Tap to redact after adding one image.',
    keywords: [
      'blur image', 'blur face in photo', 'pixelate image', 'censor image', 'blur license plate', 'hide text in screenshot',
      'blur background', 'redact image', 'blur part of image',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Blur softens details. Pixelate breaks them into blocks. Both can leave clues, especially in short words, numbers and codes. For private details, use an opaque box instead.',
      'Tap to redact replaces the covered pixels with solid black in a new PNG. It does not detect sensitive details for you or change your original.',
    ],
    steps: [
      'Choose Try a sample or add a single screenshot. Select Tap to redact.',
      'Tap opposite corners around the entire code, leaving a margin. Repeat for any other copies, including barcodes, QR codes and notification previews.',
      'Download the PNG and reopen it. Zoom in around every edge, then share the checked copy, not the original.',
    ],
    technicalNotes: [
      'Switching modes clears tap boxes. Use Undo last box to correct a selection without starting over.',
      'For a visual effect, use Selected areas and drag over the image. On a touch screen, choose Draw on image first. Whole image applies Blur or Pixelate everywhere.',
    ],
    faqs: [
      { question: 'Can I use this to redact a PDF?', answer: 'No. Covering a screenshot only changes that picture. Organizing PDF pages is not redaction either. To share a PDF, use a PDF redaction tool, apply the redactions and check for hidden content.' },
      { question: 'Is blur enough to hide an account number?', answer: 'No. Even if the digits look unreadable, someone may still infer them. Cover the whole number with a solid box and check the saved image.' },
      { question: 'Does Squeezo upload my photo?', answer: 'No. This editor processes the image in your browser.' },
    ],
    relatedSlugs: ['remove-image-metadata', 'add-watermark', 'crop-image', 'remove-image-background'],
  },
  {
    slug: 'merge-images',
    route: '/tools/merge-images/',
    name: 'Merge Images (Combine Photos)',
    shortName: 'Merge images',
    cardSummary: 'Combine photos side by side, stacked, or in a grid collage.',
    category: 'edit',
    seoTitle: 'Merge Images Online: Combine Photos Side by Side or in a Grid | Squeezo',
    seoDescription:
      'Combine two or more images into one: side by side, one above the other, or as a grid collage. Set spacing and background, then download as JPG, PNG or WebP. Free and private.',
    h1: 'Merge images into one',
    intro: 'Put photos side by side, stack them, or build a simple grid collage, then download a single image.',
    keywords: [
      'merge images', 'combine images', 'combine photos into one', 'join images', 'photo collage maker',
      'put two pictures side by side', 'stitch images', 'image grid', 'before and after photo',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Combine screenshots into one tall image, place before-and-after photos side by side, or make a quick collage for social media. Images are scaled to match, so a side-by-side layout has equal heights and a stacked layout has equal widths.',
      'Grid layouts crop each photo to the same cell size so the collage stays neat. Reorder images with the arrows, add spacing, and pick a background color or keep it transparent.',
    ],
    steps: ['Add two or more images.', 'Choose Side by side, Stacked or Grid, and set the spacing and background.', 'Reorder if needed and download the merged image.'],
    technicalNotes: [
      'To join a passport photo with a signature for an application form, use the Photo and Signature Joiner, which also controls the file size.',
      'The merged image can be up to 16,384 pixels on its longest side.',
    ],
    faqs: [
      { question: 'How do I put two pictures side by side?', answer: 'Add both images and choose Side by side. They are scaled to the same height automatically.' },
      { question: 'Can I combine screenshots into one long image?', answer: 'Yes. Choose Stacked to place them one above the other at the same width.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['photo-signature-joiner', 'image-to-pdf', 'image-resizer', 'crop-image'],
  },
  {
    slug: 'color-picker',
    route: '/tools/image-color-picker/',
    name: 'Image Color Picker',
    shortName: 'Color picker',
    cardSummary: 'Get the HEX, RGB and HSL color of any pixel, plus a palette.',
    category: 'web',
    seoTitle: 'Image Color Picker: Get HEX & RGB Codes from an Image | Squeezo',
    seoDescription:
      'Pick any color from an image and copy its HEX, RGB or HSL code. Also extracts the main color palette from a photo, logo or screenshot. Free and private.',
    h1: 'Pick a color from an image',
    intro: 'Click any pixel to get its HEX, RGB and HSL code, and see the main colors of the image.',
    keywords: [
      'image color picker', 'color picker from image', 'get color from image', 'hex color from image',
      'rgb color picker', 'color palette from image', 'eyedropper online', 'find color code',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF', 'GIF', 'BMP'],
    outputFormats: ['HEX', 'RGB', 'HSL'],
    howItWorks: [
      'Designers, developers and sellers often need the exact color from a logo, product photo or screenshot. Click a pixel and copy its code in HEX for CSS, RGB or HSL.',
      'The tool also finds the image’s most common distinct colors and shows them as a palette you can copy in one go, ready for a brand kit or design file.',
    ],
    steps: ['Add an image.', 'Click anywhere on it to pick that color.', 'Copy the HEX, RGB or HSL value, or the whole palette.'],
    technicalNotes: [
      'Colors are read from the full-resolution original, not the scaled preview.',
      'For a one-pixel line, enter X and Y and choose Pick pixel. Count right and down from 0, 0 at the top left. In the stripe example, X 799 and Y 450 gives green (#15803D), even if the line disappears in the preview.',
      'Values come from the decoded image, not raw file bytes. Translucent pixels may round during decoding; the background also changes their appearance. Fully transparent pixels have no visible color.',
    ],
    faqs: [
      { question: 'What is a HEX color code?', answer: 'A six-character code such as #F5C518 that describes a color’s red, green and blue values. It is used in CSS, design tools and brand guides.' },
      { question: 'Can I get a color palette from a photo?', answer: 'Yes. The main colors are extracted automatically as soon as you add an image.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['image-to-base64', 'favicon-generator', 'photo-filters', 'crop-image'],
  },
  {
    slug: 'image-to-base64',
    route: '/tools/image-to-base64/',
    name: 'Image to Base64 Converter',
    shortName: 'Image ⇄ Base64',
    cardSummary: 'Encode images to Base64 data URIs, or decode Base64 back to an image.',
    category: 'web',
    seoTitle: 'Image to Base64 Converter (and Base64 to Image) Online | Squeezo',
    seoDescription:
      'Encode images as Base64 or decode the original JPG, PNG, WebP, GIF, AVIF or BMP. SVG preview only. Runs on your device.',
    h1: 'Convert an image to Base64, or Base64 to an image',
    intro: 'Get a data URI, raw Base64, an HTML <img> tag or a CSS background, or paste Base64 to download the image.',
    keywords: [
      'image to base64', 'base64 to image', 'png to base64', 'jpg to base64', 'svg to base64', 'data uri generator',
      'base64 image encoder', 'base64 decoder image', 'convert base64 to jpg',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'GIF', 'SVG', 'AVIF', 'BMP', 'Base64 text'],
    outputFormats: ['Data URI', 'Base64', 'HTML', 'CSS', 'Image file'],
    howItWorks: [
      'Base64 turns an image into plain text, so it can be embedded directly in HTML, CSS, JSON or an email template without a separate file. It is useful for small icons, logos and placeholders.',
      'Paste Base64 or a full data URI. The decoder checks the image bytes, not the label, and keeps the original format. SVG is preview-only; unsupported or unreadable files are not relabeled.',
    ],
    steps: ['Choose Image → Base64 or Base64 → Image.', 'Add images, or paste your Base64 text.', 'Copy the format you need, or download the decoded image.'],
    technicalNotes: [
      'Base64 makes files about 33% larger, so it is best for images under about 10 KB. Compress the image first for smaller output.',
      'Decode images up to 10 MiB. UTF-8 SVG previews are limited to 512 KiB, use image-only rendering, and do not sanitize or download a standalone SVG.',
    ],
    faqs: [
      { question: 'What is a data URI?', answer: 'A PNG data URI starts with data:image/png;base64, followed by the encoded image. Other image formats use their own label.' },
      { question: 'Does decoding Base64 convert AVIF or PNG to JPG?', answer: 'No. Base64 decoding restores the original bytes. The file keeps its detected image format and is not converted.' },
      { question: 'Why is the Base64 bigger than my file?', answer: 'Base64 uses 4 text characters for every 3 bytes, adding about a third to the size.' },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['png-compressor', 'favicon-generator', 'color-picker', 'jpg-to-webp'],
  },
  // ─────────────────────────────────────────────── Photo checker and application kit
  {
    slug: 'photo-checker',
    route: PHOTO_CHECKER_PATH,
    name: 'AI Photo Checker',
    shortName: 'Photo checker',
    cardSummary: 'Check a photo for blur, lighting and framing before you submit.',
    category: 'documents',
    seoTitle: 'AI Photo Checker for Passport, Exam & Form Photos | Squeezo',
    seoDescription:
      'Check your photo against Indian passport, OCI, US, UK and Schengen rules or your own notice. Flags blur and lighting problems and helps adjust crop, dimensions and file size. Runs in your browser.',
    h1: 'Check your photo before you submit it',
    intro:
      'Add a photo and choose the form to check for common issues. You can adjust cropping and size here, but blur, glare and shadows need a retake. Only the portal or office can approve the photo.',
    keywords: [
      'passport photo checker', 'photo checker online', 'check passport photo', 'passport photo size checker',
      'exam photo checker', 'photo rejected passport seva', 'photo background white check', 'head size passport photo',
      'ai photo check for form', 'check photo for application',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'AVIF'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Portals and passport offices reject photos for small reasons: the head is too small, the eyes are too low, the face is tilted, the wall behind you is not plain, or the file is the wrong size. This tool finds your face, measures each of these, and tells you what is wrong in plain language, with the number it measured.',
      'Pick a passport or visa preset, rules saved from the Form Notice Reader, or your own size and KB limit. Every check shows a green tick, a yellow warning or a red cross. Press "Fix it for me" and the tool levels your head, crops so the eyes and head size land where the form wants them, can paint a plain background behind you, and saves a JPG at the exact pixel size inside the KB range.',
      'It then checks the new photo again, so you can compare before and after. A face model of about 0.5 MB runs inside your browser. Nothing is uploaded.',
    ],
    steps: [
      'Choose what the photo is for: a passport or visa preset, your saved notice rules, or a custom size.',
      'Add a front-facing photo. Take one now with your phone camera or choose one from your gallery.',
      'Read the checks. Press "Fix it for me", look at the before and after, then download the JPG.',
    ],
    technicalNotes: [
      'The tool finds 68 points on your face (eyes, brows, nose, jaw). The chin comes from the jaw points. The top of the head is estimated as 1.6 times the distance from the top of the eyebrows to the chin, because hair and turbans hide the real crown. Treat head size as accurate to a few percent.',
      'Head size and eye line come from the verified preset. The eye line may be off by 4 points of the photo height before a warning and 8 before a failure. A custom size uses general ID-photo guidance (head 55% to 78% of the height), not an official rule.',
      'Head tilt is the angle between your eyes (warning above 3 degrees, failure above 7). A turned face is read from the nose position against the jaw (warning above 8%, failure above 16%) and cannot be fixed without a new photo.',
      'Background: the tool samples the left, right and top edges and ignores the area where your head and shoulders can be. It checks the average colour and how much the brightness varies (warning above 7, failure above 14 on a 0 to 255 scale) and flags a darker side.',
      'Sharpness is the variance of the Laplacian on your face, resampled to 160 pixels. Light uses the average brightness of the face (best between 85 and 195 out of 255), pure white or black pixels, and the difference between the two halves of the face.',
      'Blur, glare and shadows on the face cannot be repaired. Retake the photo in soft daylight facing a window.',
      'The file size range uses 1,000-byte KB for the maximum and 1,024-byte KB for the minimum when the unit is not known, so the file passes whichever way the portal counts.',
    ],
    faqs: [
      {
        question: 'Does the checker upload my face anywhere?',
        answer: 'No. The face model and the checks run inside your browser, on your own device. The model files are downloaded once from Squeezo and then cached, but your photo is never sent anywhere.',
      },
      {
        question: 'Is this an official approval?',
        answer: 'No. It checks the rules published by each office and warns about the common reasons for rejection, but only the portal or office can approve a photo. Always read the current instructions on the application page.',
      },
      {
        question: 'Why does it say my head is too small when the photo looks fine?',
        answer: 'Official photos are cropped close. Passport Seva, OCI and visa photos need the head to fill most of the height. Press "Fix it for me" and the crop is made for you.',
      },
      {
        question: 'Can it change the background to white?',
        answer: 'Yes. Tick "Make the background plain" before fixing. An on-device cut-out model separates you from the wall. It works best with a clear outline, so check hair edges in the preview.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['passport-photo-maker', 'application-kit', 'remove-image-background', 'compress-image-to-kb'],
  },
  {
    slug: 'application-kit',
    route: KIT_BUILDER_PATH,
    name: 'Application Kit Builder',
    shortName: 'Application kit',
    cardSummary: 'Photo, signature, thumb and documents for one form, sized and named, in one ZIP.',
    category: 'documents',
    seoTitle: 'Application Kit: Photo, Signature & Documents in One ZIP | Squeezo',
    seoDescription:
      'Check application photos, signatures and documents against your form’s limits. Choose file names and download passing files in one ZIP.',
    h1: 'Make every file for your application in one go',
    intro:
      'Choose your form, add your photo, signature, thumb impression and documents, and download one ZIP with every file sized and named for the upload page.',
    keywords: [
      'application photo and signature in one', 'exam form photo signature resize', 'ssc photo signature size',
      'ibps photo signature thumb', 'resize photo signature for form', 'photo signature kb converter',
      'prepare documents for online form', 'application form images zip', 'photo signature thumb impression resize',
    ],
    supportedInputs: ['JPG', 'PNG', 'WebP', 'HEIC', 'PDF (documents)'],
    outputFormats: ['JPG', 'PDF', 'ZIP'],
    howItWorks: [
      'An application form usually needs several files, each with its own pixel size and KB range. Doing them one by one in different tools is slow. This builder asks which form you are filling, shows the rules, then fits every file to them.',
      'Choose a saved exam or passport preset, use the rules from a notice you read with the Form Notice Reader, or type the rules yourself. Add your photo, signature, left thumb impression and any documents. The photo is cropped around your face, signatures are trimmed and whitened, and each result is checked against your rules.',
      'Each file shows its final size and a green tick, or a clear problem with a button to adjust it. When everything is ticked, download one ZIP with clear names such as photo.jpg, signature.jpg and document-1.pdf, or download files one at a time.',
    ],
    steps: [
      'Choose your form, use the rules from your notice, or enter the rules yourself.',
      'Add your files. On a phone, take the photo and signature straight from the camera.',
      'Check the ticks, adjust anything marked, and download the ZIP.',
    ],
    technicalNotes: [
      'Presets are starting points. Always check the latest official notice. A preset that only covers the signature leaves the photo rules empty, and you can fill them in. Pixel sizes marked as Squeezo defaults are not official rules, so read your notice.',
      'Named presets use 1,000-byte KB so a file never lands above a decimal limit. When a notice does not say which KB it means, the minimum is counted in 1,024 bytes and the maximum in 1,000 bytes so the file passes both ways.',
      'Photos are cropped around your face with the same on-device face model as the Photo Checker. If no face is found, the photo is centre-cropped and marked so you can adjust it.',
      'Signatures and thumb impressions work best as dark ink on white paper photographed in daylight. Use Ink darkness if a result looks faint.',
      'Images added as documents become single-page PDFs under the limit. PDFs that are already under the limit are kept as they are. A PDF over the limit is flagged, because it cannot be rebuilt without recompressing every page.',
      'Everything runs in the browser and nothing is uploaded. The kit is kept in memory while you move between the steps and is cleared when you leave the page.',
    ],
    faqs: [
      {
        question: 'Which forms are supported?',
        answer: 'Presets for SSC, IBPS, SBI, RRB, UPSC, NTA exams, GATE and the passport and visa photos in Squeezo are included. For any other form use the rules from your notice, or type the pixel size and KB range yourself.',
      },
      {
        question: 'What if my form needs a different file name?',
        answer: 'Edit the file names before downloading. Only files that pass the selected checks go into the ZIP. Check the current notice before submission.',
      },
      {
        question: 'Why is my signature slot showing a problem?',
        answer: 'Usually the ink is faint or the page is not plain white. Retake it in daylight with a dark pen, or raise Ink darkness under Adjust.',
      },
      PRIVACY_FAQ,
    ],
    relatedSlugs: ['photo-checker', 'signature-resizer', 'passport-photo-maker', 'image-to-pdf'],
  },
];

// The form tools lead their group: the Kit Builder first, then the tools that feed it.
const FEATURED_ORDER = ['application-kit', 'form-notice-reader', 'photo-checker'];
const originalIndex = new Map(TOOLS.map((tool, index) => [tool.slug, index]));
const rank = (slug: string) => {
  const featured = FEATURED_ORDER.indexOf(slug);
  return featured >= 0 ? featured - FEATURED_ORDER.length : originalIndex.get(slug)!;
};
TOOLS.sort((a, b) => rank(a.slug) - rank(b.slug));

export const TOOL_MAP: Record<string, ToolDefinition> = Object.fromEntries(TOOLS.map((t) => [t.slug, t]));
