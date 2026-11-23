import { FORM_IMAGE_GUIDE_PATH } from '@/data/site';

export type ToolCategory = 'compress' | 'convert' | 'documents' | 'privacy';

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
  categoryLabel: string;
  seoTitle: string;
  seoDescription: string;
  h1: string;
  intro: string;
  keywords: string[];
  supportedInputs: string[];
  outputFormats: string[];
  howItWorks: string[];
  steps: string[];
  technicalNotes: string[];
  faqs: ToolFaq[];
  relatedSlugs: string[];
  guide?: { href: string; label: string };
}

export const TOOL_CATEGORIES: Array<{ id: ToolCategory; label: string; description: string }> = [
  { id: 'compress', label: 'Compress & resize', description: 'Exact KB limits, lossy quality tuning, lossless PNG packing, and pixel scaling.' },
  { id: 'convert', label: 'Convert formats', description: 'Convert JPG, WebP, and iPhone HEIC photos in the browser.' },
  { id: 'documents', label: 'Forms & documents', description: 'Passport sheets, exam signature sizing, and multi-image PDF export.' },
  { id: 'privacy', label: 'Privacy & icons', description: 'Verify and strip EXIF/GPS tags or build complete favicon packages.' },
];

export const TOOLS: ToolDefinition[] = [
  {
    slug: 'compress-image-to-kb',
    route: '/tools/compress-image-to-kb/',
    name: 'Exact KB Image Compressor',
    shortName: 'Compress to KB',
    cardSummary: 'Hit 20 KB, 50 KB, or any exact KB cap.',
    category: 'compress',
    categoryLabel: 'Compress',
    seoTitle: 'Compress Image to 20 KB, 50 KB or 100 KB | Squeezo',
    seoDescription:
      'Reduce JPG, PNG, and WebP images under an exact KB target in your browser. Uses quality binary search, optional resizing, and transparent PNG preservation with zero uploads.',
    h1: 'Compress an image to a KB limit',
    intro:
      'Choose a maximum size such as 20 KB, 50 KB, 100 KB, or 200 KB. Add a JPG, PNG, or WebP to compress it on your device, then check the final size before downloading.',
    keywords: [
      'compress image to 20KB',
      'compress image to 50KB',
      'compress image to 100KB',
      'compress image to 200KB',
      'compress image to a specific KB size',
      'reduce image file size online',
      'compress image without losing quality',
      'make photo smaller for an online form',
      'resize photo to 50 kb',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP'],
    outputFormats: ['Auto (keeps alpha transparency)', 'JPG', 'WebP', 'PNG'],
    howItWorks: [
      'Squeezo runs a 10-step binary search across encoder quality settings on OffscreenCanvas inside a background Web Worker.',
      'For transparent PNG inputs, the engine inspects pixel alpha channels first and preserves transparency using quantized PNG palettes or WebP.',
      'When your requested target KB cannot be satisfied at full dimensions even at low lossy quality, the optional resize toggle runs a secondary dimension binary search to shrink width and height proportionally until the limit is met.',
    ],
    steps: [
      'Drop one or more JPG, PNG, or WebP files into the workspace.',
      'Select a preset ceiling (20 KB, 30 KB, 50 KB, 100 KB, 200 KB, 500 KB) or enter any custom KB figure.',
      'Choose Auto format to preserve transparency, or select JPG/WebP explicitly.',
      'Keep dimension reduction enabled if you are compressing high-resolution camera photos to small limits like 20 KB or 50 KB.',
      'Inspect the before-and-after preview slider, check the actual resulting KB, and download individually or as a ZIP archive.',
    ],
    technicalNotes: [
      'Target KB is treated as a strict maximum file-size ceiling. Actual bytes are measured from the encoded Blob before finishing.',
      'Lossless PNG output is attempted first when targeting PNG; if lossless bytes exceed your ceiling, palette quantization reduces color count while retaining the alpha channel.',
      'All pixel decoding and binary search loops run locally in your browser memory and revoke object URLs immediately on reset.',
    ],
    faqs: [
      {
        question: 'Can every 10 MB photo fit into 20 KB without resizing dimensions?',
        answer:
          'No. A 4000×3000 photograph contains too much pixel entropy to encode under 20 KB at original dimensions without severe blocking artifacts. Enable automatic dimension reduction so the optimizer scales width and height down cleanly alongside quality tuning.',
      },
      {
        question: 'What happens when I upload a transparent PNG?',
        answer:
          'Squeezo detects alpha channel transparency before encoding. In Auto mode it keeps PNG (or lets you select WebP) so transparent backgrounds never turn solid black or white unless you explicitly pick JPEG.',
      },
      {
        question: 'Do my images leave my computer or phone?',
        answer:
          'No. File decoding, binary search compression, and ZIP packaging execute inside local Web Workers and browser canvas APIs.',
      },
    ],
    relatedSlugs: ['jpg-compressor', 'png-compressor', 'signature-resizer', 'image-resizer'],
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'How to prepare photos for online forms' },
  },
  {
    slug: 'jpg-compressor',
    route: '/tools/jpg-compressor/',
    name: 'JPG Compressor',
    shortName: 'JPG Compressor',
    cardSummary: 'Shrink single or batch JPEGs cleanly.',
    category: 'compress',
    categoryLabel: 'Compress',
    seoTitle: 'JPG Compressor – Reduce JPEG File Size | Squeezo',
    seoDescription:
      'Compress single or batch JPG and JPEG photographs locally in your browser with quality control, auto optimization, live visual comparison, and ZIP export.',
    h1: 'Compress JPG and JPEG images in batches',
    intro:
      'Shrink camera photos and web JPEGs using tuned encoder quality presets, side-by-side comparison, and one-click ZIP download.',
    keywords: [
      'JPG compressor online',
      'compress JPEG online',
      'reduce JPG file size',
      'compress JPG without losing quality',
      'compress multiple JPG images',
      'make JPEG smaller for email',
      'make JPG smaller',
    ],
    supportedInputs: ['JPG', 'JPEG'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Files are verified against JPEG FF D8 FF magic bytes, decoded with EXIF orientation applied via createImageBitmap, and re-encoded in a Web Worker using OffscreenCanvas.',
      'Auto optimization picks an 82% perceptual quality baseline and guarantees the output never exceeds the input byte size without alerting you.',
    ],
    steps: [
      'Select or drop one or more JPG/JPEG images.',
      'Use Auto optimization or drag the quality slider between 10% and 98%.',
      'Review original versus compressed byte counts and inspect detail using the split comparison slider.',
      'Download individual compressed files or package the whole batch into a ZIP archive.',
    ],
    technicalNotes: [
      'Browser-native JPEG encoders use platform hardware-accelerated libjpeg-turbo / CoreGraphics pipelines, keeping batch execution fast without heavy WASM downloads.',
      'Processed outputs strip bloated camera thumbnail blocks and application headers while preserving visual orientation.',
    ],
    faqs: [
      {
        question: 'What quality setting works best for email and websites?',
        answer:
          'Between 75% and 85% typically reduces camera JPEG sizes by 50% to 75% while keeping text, foliage, and skin tones sharp.',
      },
      {
        question: 'Can I compress multiple JPEGs together?',
        answer:
          'Yes. Add multiple JPG files at once and Squeezo processes them concurrently with controlled worker limits before bundling a single ZIP download.',
      },
    ],
    relatedSlugs: ['compress-image-to-kb', 'jpg-to-webp', 'image-resizer', 'remove-image-metadata'],
  },
  {
    slug: 'png-compressor',
    route: '/tools/png-compressor/',
    name: 'PNG Compressor',
    shortName: 'PNG Compressor',
    cardSummary: 'Optimize PNGs with lossless alpha.',
    category: 'compress',
    categoryLabel: 'Compress',
    seoTitle: 'PNG Compressor – Keep Transparency | Squeezo',
    seoDescription:
      'Optimize PNG screenshots, UI assets, and transparent graphics locally with lossless recompression or 256-color quantization while preserving full alpha transparency.',
    h1: 'Compress PNG images without losing transparency',
    intro:
      'Choose strict lossless compression or palette quantization to shrink PNG assets up to 70% while keeping every transparent pixel intact.',
    keywords: [
      'compress PNG online',
      'reduce PNG file size',
      'compress PNG without losing transparency',
      'lossless PNG compressor',
      'optimize PNG for websites',
      'compress transparent PNG',
    ],
    supportedInputs: ['PNG'],
    outputFormats: ['PNG'],
    howItWorks: [
      'In Lossless mode, Squeezo evaluates both UPNG deflate packing and native browser PNG encoding, keeps whichever produces fewer bytes, and never discards alpha values or alters pixels.',
      'In Lossy Quantized mode, UPNG color quantization reduces 24/32-bit RGBA colors into an indexed RGBA palette (16 to 256 colors) while retaining smooth translucent edges.',
    ],
    steps: [
      'Upload one or multiple PNG files.',
      'Select Lossless mode for bit-exact pixel fidelity, or Lossy Quantized mode for maximum byte savings on UI screenshots and icons.',
      'Adjust the palette color count if using lossy mode and preview transparency over the checkerboard backdrop.',
      'Download individual PNG files or grab all optimized assets in one ZIP.',
    ],
    technicalNotes: [
      'Full-color photographic PNGs benefit most from lossy palette quantization (128–256 colors) or converting to WebP/JPEG.',
      'Transparent PNGs keep 8-bit alpha channel fidelity across both lossless and quantized modes.',
    ],
    faqs: [
      {
        question: 'Does PNG compression remove transparent backgrounds?',
        answer:
          'No. Both lossless packing and palette quantization preserve RGBA transparency. Your transparent logos stay transparent.',
      },
      {
        question: 'When should I choose Lossy Quantized instead of Lossless?',
        answer:
          'Use Lossy Quantized (128 or 256 colors) for web UI graphics, illustrations, and screenshots where cutting file weight by 50%–75% matters more than keeping millions of subtle shades.',
      },
    ],
    relatedSlugs: ['compress-image-to-kb', 'favicon-generator', 'image-resizer', 'webp-to-jpg'],
  },
  {
    slug: 'image-resizer',
    route: '/tools/image-resizer/',
    name: 'Image Resizer',
    shortName: 'Image Resizer',
    cardSummary: 'Resize to exact pixels with Lanczos-3.',
    category: 'compress',
    categoryLabel: 'Resize',
    seoTitle: 'Image Resizer – Resize by Pixels | Squeezo',
    seoDescription:
      'Resize images to exact pixel dimensions like 200x200 or 512x512, scale by percentage, lock aspect ratio, prevent upscaling, and export batches in JPG, PNG, or WebP.',
    h1: 'Resize images to exact pixel dimensions',
    intro:
      'Scale single photos or batches by exact width and height, percentage, or platform preset with progressive downsampling and enlargement protection.',
    keywords: [
      'resize image online',
      'resize image to 200x200',
      'resize image to 512x512',
      'resize photo to exact dimensions',
      'resize multiple images',
      'image resizer in pixels',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP', 'GIF', 'BMP'],
    outputFormats: ['Keep Original', 'JPG', 'PNG', 'WebP'],
    howItWorks: [
      'When shrinking images by more than 50%, Squeezo performs progressive half-step canvas resampling instead of a single abrupt scale pass, avoiding jagged edges and moire patterns.',
      'Enlargement prevention stops small source images from accidentally getting stretched past their original dimensions unless you explicitly uncheck the guard.',
    ],
    steps: [
      'Add one or more images into the resizer.',
      'Choose Pixel mode, Percentage mode (10%–200%), or click a preset such as 200×200, 512×512, 1080×1080, or 1920×1080.',
      'Keep Aspect Ratio checked for distortion-free proportional scaling, or clear it for exact independent width and height.',
      'Select output format and quality, then process and download.',
    ],
    technicalNotes: [
      'Batch mode resizes heterogeneous images accurately: with Aspect Ratio locked and Width set, each image calculates its proportional height independently.',
      'Prevent Enlargement is enabled by default so low-resolution inputs keep crisp pixel edges.',
    ],
    faqs: [
      {
        question: 'How do I resize an image to 200×200 or 512×512 without stretching?',
        answer:
          'Select the 200×200 or 512×512 preset. Square photos scale cleanly with aspect lock enabled; for non-square photos, clear Maintain aspect ratio or crop first in Passport Photo Maker.',
      },
      {
        question: 'Does batch resizing maintain quality?',
        answer:
          'Yes. High-quality bicubic smoothing and progressive halving keep downscaled typography and fine edges legible.',
      },
    ],
    relatedSlugs: ['compress-image-to-kb', 'passport-photo-maker', 'signature-resizer', 'jpg-compressor'],
  },
  {
    slug: 'jpg-to-webp',
    route: '/tools/jpg-to-webp/',
    name: 'JPG to WebP Converter',
    shortName: 'JPG to WebP',
    cardSummary: 'Convert JPG batches to light WebP.',
    category: 'convert',
    categoryLabel: 'Convert',
    seoTitle: 'Convert JPG to WebP Online | Squeezo',
    seoDescription:
      'Convert JPG and JPEG files to lighter WebP images locally in your browser. Supports quality selection, batch conversion, percentage savings tracking, and ZIP export.',
    h1: 'Convert JPG images to WebP locally',
    intro:
      'Turn heavy JPEG batches into smaller WebP files ready for faster page loads and Core Web Vitals optimization.',
    keywords: [
      'JPG to WebP',
      'convert JPG to WebP online',
      'JPEG to WebP converter',
      'bulk JPG to WebP',
      'convert JPG to WebP without losing quality',
    ],
    supportedInputs: ['JPG', 'JPEG'],
    outputFormats: ['WebP'],
    howItWorks: [
      'Your browser decodes each JPEG with its EXIF orientation applied and encodes directly into WebP using native libwebp canvas encoding inside a Web Worker.',
      'You get side-by-side size comparisons showing exact byte reductions per image.',
    ],
    steps: [
      'Drop one or more JPG/JPEG files.',
      'Adjust the WebP quality slider (80% is recommended for web delivery).',
      'Click Convert to WebP and review byte savings for every file.',
      'Download individual .webp files or click Download all as ZIP.',
    ],
    technicalNotes: [
      'WebP typically cuts JPEG file size by 25% to 45% at equivalent visual sharpness.',
      'Zero server transfer: suitable for private product photography and confidential layouts.',
    ],
    faqs: [
      {
        question: 'Will my converted WebP photos work in modern browsers?',
        answer:
          'Yes. Chrome, Safari, Edge, Firefox, Android, and iOS all support WebP natively.',
      },
      {
        question: 'What quality value matches a standard web JPEG?',
        answer:
          'Setting WebP quality to 80%–85% usually retains crisp visual edges while delivering noticeably smaller files than JPEG.',
      },
    ],
    relatedSlugs: ['webp-to-jpg', 'compress-image-to-kb', 'jpg-compressor', 'image-resizer'],
  },
  {
    slug: 'webp-to-jpg',
    route: '/tools/webp-to-jpg/',
    name: 'WebP to JPG Converter',
    shortName: 'WebP to JPG',
    cardSummary: 'Convert WebP to universal JPG files.',
    category: 'convert',
    categoryLabel: 'Convert',
    seoTitle: 'Convert WebP to JPG Online | Squeezo',
    seoDescription:
      'Convert single or batch WebP images to standard JPG/JPEG files locally. Choose a background color for transparent WebP graphics and download as ZIP.',
    h1: 'Convert WebP files to standard JPG',
    intro:
      'Turn WebP downloads into universally compatible JPG files with explicit background color fill for transparent stickers and logos.',
    keywords: [
      'WebP to JPG',
      'WebP to JPEG',
      'convert WebP to JPG online',
      'open WebP as JPG',
      'bulk WebP to JPG',
    ],
    supportedInputs: ['WebP'],
    outputFormats: ['JPG'],
    howItWorks: [
      'JPEG does not support alpha transparency. When a WebP contains transparent areas, Squeezo composites the decoded bitmap over your chosen solid background color before JPEG encoding.',
      'Batch processing converts multiple WebP images concurrently inside Web Workers.',
    ],
    steps: [
      'Upload one or more .webp images.',
      'Pick a background fill color (White, Black, Light Gray, or custom hex) in case any input has transparent pixels.',
      'Set your desired JPEG output quality (default 90%).',
      'Convert and download individual JPGs or one ZIP archive.',
    ],
    technicalNotes: [
      'Animated WebP files render their first frame when exported to static JPEG.',
      'Because JPEG lacks an alpha channel, selecting a clean background color avoids black transparency artifacts.',
    ],
    faqs: [
      {
        question: 'Why does a WebP to JPG converter need a background color?',
        answer:
          'The JPEG format cannot store transparent pixels. Without a background color fill, transparent areas turn solid black. Choosing white or a matching tint keeps icons and product cutouts clean.',
      },
      {
        question: 'Can I convert dozens of WebP files at once?',
        answer:
          'Yes. Drop all your WebP files together and export the finished JPGs inside a single ZIP file.',
      },
    ],
    relatedSlugs: ['jpg-to-webp', 'png-compressor', 'heic-to-jpg', 'image-to-pdf'],
  },
  {
    slug: 'heic-to-jpg',
    route: '/tools/heic-to-jpg/',
    name: 'HEIC to JPG Converter',
    shortName: 'HEIC to JPG',
    cardSummary: 'Decode iPhone HEIC photos to JPG.',
    category: 'convert',
    categoryLabel: 'Convert',
    seoTitle: 'Convert HEIC to JPG Online | Squeezo',
    seoDescription:
      'Convert iPhone HEIC and HEIF photos to universal JPG format directly in your browser via WebAssembly libheif decoding. Batch convert with zero server uploads.',
    h1: 'Convert iPhone HEIC photos to JPG',
    intro:
      'Decode Apple HEIC and HEIF captures locally using WebAssembly libheif and export standard JPEGs with orientation preserved.',
    keywords: [
      'HEIC to JPG',
      'HEIC to JPEG',
      'convert iPhone photos to JPG',
      'HEIC converter online',
      'convert multiple HEIC files',
      'open HEIC images on Windows',
    ],
    supportedInputs: ['HEIC', 'HEIF'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Most desktop and Android browsers cannot decode HEIC natively. This tool dynamically loads a WebAssembly build of libheif only when you open the HEIC converter.',
      'Each HEIC container is validated by its ISO BMFF ftyp header, decoded into RGBA pixels in memory, and encoded to JPEG at your chosen quality.',
    ],
    steps: [
      'Drop one or more .heic or .heif photos taken on iPhone or iPad.',
      'Select your JPEG quality level (90% preserves high photographic fidelity).',
      'Wait for local WASM decoding and inspect the rendered preview.',
      'Save each converted JPG or download the full batch as a ZIP file.',
    ],
    technicalNotes: [
      'Powered client-side by libheif via heic-to (LGPL-3.0). The WASM decoder is lazy-loaded only on this page so other tools stay lightweight.',
      'Orientation transforms stored in HEIC metadata are applied during decoding so portrait iPhone shots stay upright.',
    ],
    faqs: [
      {
        question: 'Why does the first HEIC conversion take a second to start?',
        answer:
          'Squeezo loads the WebAssembly HEIC decoder on demand when you visit this tool instead of shipping it on every page. Once cached in memory, subsequent photos decode immediately.',
      },
      {
        question: 'Are my personal iPhone photos sent to a server for conversion?',
        answer:
          'No. The libheif WASM decoder runs strictly inside your browser tab.',
      },
    ],
    relatedSlugs: ['jpg-compressor', 'remove-image-metadata', 'image-to-pdf', 'compress-image-to-kb'],
  },
  {
    slug: 'image-to-pdf',
    route: '/tools/image-to-pdf/',
    name: 'Image to PDF Converter',
    shortName: 'Image to PDF',
    cardSummary: 'Combine images into A4 or Letter PDF.',
    category: 'documents',
    categoryLabel: 'Documents',
    seoTitle: 'Image to PDF – Combine JPG & PNG | Squeezo',
    seoDescription:
      'Combine multiple JPG, PNG, and WebP photos into a clean PDF document in your browser. Reorder pages, pick A4, A3, Letter or custom sizes, adjust margins, and download.',
    h1: 'Combine multiple images into one PDF',
    intro:
      'Arrange photos in order, choose A4, A3, Letter, or custom page dimensions with margins, preview every sheet, and build one PDF locally.',
    keywords: [
      'JPG to PDF',
      'PNG to PDF',
      'multiple images to PDF',
      'combine pictures into one PDF',
      'convert photos to PDF',
      'images to PDF online',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP'],
    outputFormats: ['PDF'],
    howItWorks: [
      'You arrange pages using drag-and-drop or keyboard reorder buttons, choose page format and margins, and adjust JPEG embedding quality.',
      'When you click Generate PDF, pdf-lib creates each PDF page directly in browser memory—one image per page, scaled cleanly inside margins without cropping.',
    ],
    steps: [
      'Upload one or multiple JPG, PNG, or WebP files.',
      'Reorder pages by dragging cards or clicking the move arrows, and remove unwanted frames.',
      'Pick Page Size (A4, A3, Letter, or Custom mm), Orientation (Auto, Portrait, Landscape), Margins, and Quality.',
      'Review the live page layout preview and click Create & Download PDF.',
    ],
    technicalNotes: [
      'Auto orientation inspects each image’s aspect ratio and matches Portrait or Landscape per page automatically.',
      'WebP and re-compressed images are normalized cleanly before embedding with pdf-lib.',
    ],
    faqs: [
      {
        question: 'Can I mix portrait and landscape images in one PDF?',
        answer:
          'Yes. Set Page Orientation to Auto so vertical scans stay Portrait and horizontal certificates or slides automatically become Landscape.',
      },
      {
        question: 'Is there any watermark or page limit?',
        answer:
          'No watermarks are added. Because PDF construction happens locally in memory, batch size is bounded only by your device RAM.',
      },
    ],
    relatedSlugs: ['compress-image-to-kb', 'heic-to-jpg', 'passport-photo-maker', 'signature-resizer'],
  },
  {
    slug: 'passport-photo-maker',
    route: '/tools/passport-photo-maker/',
    name: 'Passport Photo Maker',
    shortName: 'Passport Photo',
    cardSummary: 'Create 300 DPI passport photo sheets.',
    category: 'documents',
    categoryLabel: 'Documents',
    seoTitle: 'Passport Photo Maker for India | Squeezo',
    seoDescription:
      'Create compliant passport and visa photos locally with official Indian Passport Seva (630x810 px & 35x45mm), US, UK, Schengen, Canada, and printable 4x6 or A4 sheets.',
    h1: 'Prepare passport and visa photos to official sizes',
    intro:
      'Crop to official country presets including updated Indian Passport Seva 630×810 digital specs, US 2×2, UK, and Schengen 35×45 mm, or export a 4×6 and A4 print sheet.',
    keywords: [
      'passport photo maker online',
      'Indian passport photo maker',
      '35x45 mm photo maker',
      'passport photo resize online',
      'passport photo 4x6 sheet',
      'passport photo with white background',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP'],
    outputFormats: ['JPG (Single Photo)', 'JPG (4×6 Print Sheet)', 'JPG (A4 Print Sheet)'],
    howItWorks: [
      'Choose a verified government specification first so aspect ratio, digital pixel size, KB limits, and face-positioning guides adjust automatically.',
      'Align eye level, crown, and chin inside the overlay using touch drag, zoom slider, and fine tilt rotation, and apply optional background fill or edge lightening.',
    ],
    steps: [
      'Upload a front-facing portrait taken in even lighting.',
      'Select your target document preset (such as Indian Passport Seva Digital 630×810 px, 35×45 mm Print, or US 2×2 inch).',
      'Zoom, pan, and straighten your portrait so your eyes and chin sit within the ICAO guide bands.',
      'Download a single digital JPEG (auto-sized within any KB limit) or export a 300 DPI 4×6 / A4 sheet to print at actual size.',
    ],
    technicalNotes: [
      'Not every application uses printed sheets: Indian Passport Seva online uploads require a single 630×810 px JPEG between 10 KB and 250 KB, whereas physical counters and Schengen centers often request printed 35×45 mm photos.',
      'Canada paper applications require commercial photographer details stamped on the back; check IRCC rules before self-printing.',
    ],
    faqs: [
      {
        question: 'Does Indian Passport Seva still use 2×2 inch photos online?',
        answer:
          'No. Standard Indian Passport Seva online submissions follow updated ICAO 630×810 px (7:9 ratio, 35×45 mm print proportion) rules between 10 KB and 250 KB. Separate OCI and certain visa forms still use 2×2 inches, which is included as a separate preset.',
      },
      {
        question: 'How do I print my 4×6 or A4 sheet at true physical size?',
        answer:
          'Set your printer scale to 100% / Actual Size (disable Fit to Page) on 4×6 inch or A4 photo paper, or use the Print at Actual Size button.',
      },
    ],
    relatedSlugs: ['signature-resizer', 'compress-image-to-kb', 'image-resizer', 'remove-image-metadata'],
  },
  {
    slug: 'signature-resizer',
    route: '/tools/signature-resizer/',
    name: 'Signature Resizer',
    shortName: 'Signature Resizer',
    cardSummary: 'Clean and size IBPS, SSC, UPSC scans.',
    category: 'documents',
    categoryLabel: 'Documents',
    seoTitle: 'Signature Resizer for SSC, UPSC & IBPS | Squeezo',
    seoDescription:
      'Crop, clean paper shadows, enhance black ink contrast, and resize signatures to verified UPSC, SSC, IBPS, SBI, RRB, JEE, NEET, CUET, and GATE pixel and KB limits.',
    h1: 'Crop, clean, and resize exam signatures to KB limits',
    intro:
      'Pick a verified Indian exam preset or custom size, strip grey paper shadows, darken ink strokes, and export within exact min–max KB bounds.',
    keywords: [
      'signature resizer online',
      'resize signature to 20KB',
      'signature resizer 140x60',
      'resize signature for UPSC',
      'signature resize for SSC',
      'signature resize for IBPS',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP'],
    outputFormats: ['JPG'],
    howItWorks: [
      'Squeezo scans pixel luminance to automatically detect ink bounds and trim blank white margins around your signature.',
      'Background cleanup pushes off-white paper greys to pure #FFFFFF while contrast and ink-darkening sliders preserve crisp black pen strokes before exact pixel and min–max KB encoding.',
    ],
    steps: [
      'Take a well-lit photo of your signature written in black ink on plain white paper and drop it here.',
      'Pick your target examination (such as IBPS 140×60 10–20 KB, RRB 30–49 KB, SSC 10–20 KB, UPSC OTR, or JEE/NEET) or choose Custom.',
      'Click Auto-Detect Signature Area or drag crop boundaries, then tune White Cleanup and Ink Contrast.',
      'Download the verified JPEG and confirm the dimension and KB compliance badges are green.',
    ],
    technicalNotes: [
      'Strict lower-bound exams like RRB (30–49 KB) and IBPS/SSC (10–20 KB) fail uploads if files are either too large OR too small. Our optimizer respects both minimum and maximum KB limits.',
      'Each preset records its official portal URL and last verification date; always double-check your latest official exam bulletin.',
    ],
    faqs: [
      {
        question: 'Why did my signature upload fail for being too small in KB?',
        answer:
          'Portals like RRB (30–49 KB) and IBPS (10–20 KB) enforce both minimum and maximum KB limits. Clean tiny 140×60 JPEGs often fall under 10 KB unless quality and encoder padding stay within the target band.',
      },
      {
        question: 'Does white background cleanup turn paper pure white?',
        answer:
          'Yes. The paper-shadow cleanup threshold lifts dull camera grey paper toward clean white while darkening pen strokes so signatures stay legible.',
      },
    ],
    relatedSlugs: ['passport-photo-maker', 'compress-image-to-kb', 'image-resizer', 'image-to-pdf'],
  },
  {
    slug: 'remove-image-metadata',
    route: '/tools/remove-image-metadata/',
    name: 'Image Metadata Remover',
    shortName: 'Remove Metadata',
    cardSummary: 'Strip GPS, EXIF, and XMP metadata.',
    category: 'privacy',
    categoryLabel: 'Privacy',
    seoTitle: 'Remove EXIF & GPS Data from Photos | Squeezo',
    seoDescription:
      'Inspect EXIF, GPS location coordinates, camera make, and timestamps inside images, strip selected or all metadata cleanly, and verify the cleaned file in your browser.',
    h1: 'Inspect and remove EXIF, GPS, and image metadata',
    intro:
      'View hidden GPS coordinates, camera serial tags, and creation dates stored inside photos, remove them at the binary level, and verify zero tags remain.',
    keywords: [
      'remove EXIF data online',
      'remove GPS location from photo',
      'remove image metadata',
      'remove location information from JPG',
      'EXIF viewer online',
      'check photo metadata',
    ],
    supportedInputs: ['JPG', 'JPEG', 'PNG', 'WebP', 'HEIC', 'HEIF'],
    outputFormats: ['JPG', 'PNG', 'WebP'],
    howItWorks: [
      'Squeezo parses EXIF, GPS, XMP, and IPTC blocks using exifr before processing.',
      'When orientation is standard (1), JPEG APP1/APP13/COM segments, PNG eXIf/tEXt/iTXt/tIME chunks, and WebP EXIF/XMP RIFF chunks are removed directly from binary bytes without re-compressing image pixels. If an image relies on EXIF rotation, Squeezo bakes upright orientation cleanly before saving without metadata.',
      'After stripping, Squeezo immediately re-parses the output Blob with exifr so you can inspect the verified clean metadata report.',
    ],
    steps: [
      'Upload a photo to inspect all embedded EXIF, GPS coordinates, camera model, lens, and software metadata.',
      'Choose whether to strip all supported metadata or target specific blocks (EXIF/GPS, XMP, IPTC, Comments).',
      'Click Clean Image Metadata and review the post-clean verification table confirming zero remaining tags.',
      'Download your cleaned image safely.',
    ],
    technicalNotes: [
      'Supported binary metadata removal covers JPEG (EXIF, XMP, IPTC, COM, optional ICC), PNG (eXIf, tEXt, zTXt, iTXt, tIME), and WebP (EXIF, XMP chunks and VP8X flags).',
      'All inspection and byte stripping happen inside your browser; your original GPS location never touches any remote server.',
    ],
    faqs: [
      {
        question: 'Does removing EXIF data reduce image visual quality?',
        answer:
          'When your photo has normal upright orientation, Squeezo performs lossless segment/chunk removal on JPEG, PNG, and WebP bytes—zero pixel re-encoding occurs.',
      },
      {
        question: 'How can I be sure GPS coordinates were actually removed?',
        answer:
          'Every cleaned file is automatically re-parsed through the exifr binary reader right after stripping so you see a live Before vs After verification count before downloading.',
      },
    ],
    relatedSlugs: ['heic-to-jpg', 'compress-image-to-kb', 'jpg-compressor', 'passport-photo-maker'],
  },
  {
    slug: 'favicon-generator',
    route: '/tools/favicon-generator/',
    name: 'Favicon Generator',
    shortName: 'Favicon Generator',
    cardSummary: 'Build ICO, PNG, and Apple Touch icons.',
    category: 'privacy',
    categoryLabel: 'Icons',
    seoTitle: 'Favicon Generator – Convert PNG to ICO | Squeezo',
    seoDescription:
      'Generate a complete website favicon package from a logo or custom text monogram: multi-size favicon.ico, 16x16, 32x32, SVG, Apple Touch Icon, Android icons, and HTML code.',
    h1: 'Generate favicons, ICO files, and web manifests',
    intro:
      'Turn any uploaded logo or custom monogram into a complete icon bundle with multi-resolution favicon.ico, Apple Touch, Android maskable PNGs, SVG, and HTML snippet.',
    keywords: [
      'favicon generator',
      'create favicon online',
      'PNG to ICO converter',
      'favicon from logo',
      'website favicon maker',
      'generate favicon HTML code',
    ],
    supportedInputs: ['PNG', 'JPG', 'WebP', 'SVG (sanitized)', 'Text Monogram'],
    outputFormats: ['ZIP Bundle (ICO + PNG + SVG + site.webmanifest)'],
    howItWorks: [
      'Upload a logo or design a crisp monogram badge with configurable background fill, padding, and corner radius.',
      'Squeezo renders square canvas sizes (16, 32, 48, 180, 192, and 512 px), packs the 16/32/48 PNG buffers into a valid binary Windows ICONDIR/ICONDIRENTRY favicon.ico file, generates a maskable Android icon with safe-zone padding, builds site.webmanifest, and zips everything together.',
    ],
    steps: [
      'Upload a square or transparent logo (PNG, SVG, JPG, WebP) or switch to Text Icon mode to craft a letter mark.',
      'Set background color or transparency, inner padding percentage, and corner rounding.',
      'Preview the output in simulated browser tab and mobile home-screen mockups.',
      'Download the complete ZIP package and copy the HTML <head> installation snippet.',
    ],
    technicalNotes: [
      'The generated favicon.ico contains three embedded PNG frames (16×16, 32×32, 48×48) readable by Windows, desktop browsers, and legacy crawlers.',
      'Android maskable icons keep artwork inside the central 80% safe zone so circular and squircle launcher masks never clip edges.',
    ],
    faqs: [
      {
        question: 'Which files are included inside the downloaded ZIP?',
        answer:
          'You receive favicon.ico (16/32/48), favicon-16x16.png, favicon-32x32.png, favicon.svg, apple-touch-icon.png (180×180), android-chrome-192x192.png, android-chrome-512x512.png, android-chrome-maskable-512x512.png, and site.webmanifest.',
      },
      {
        question: 'Can I upload an SVG logo safely?',
        answer:
          'Yes. SVG uploads are scanned to reject scripts or event handlers before browser rendering and rasterization.',
      },
    ],
    relatedSlugs: ['png-compressor', 'image-resizer', 'webp-to-jpg', 'compress-image-to-kb'],
  },
];

export const TOOL_MAP: Record<string, ToolDefinition> = Object.fromEntries(
  TOOLS.map((t) => [t.slug, t])
);
