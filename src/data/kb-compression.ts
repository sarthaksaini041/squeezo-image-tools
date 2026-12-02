import { FORM_IMAGE_GUIDE_PATH, KB_COMPRESSOR_PATH } from '@/data/site';
import { TOOL_MAP, type ToolDefinition } from '@/data/tools';

interface KbPreset {
  pathSegment: string;
  targetKb: number;
  outputFormat: 'auto' | 'jpeg';
  linkLabel: string;
  content: Pick<ToolDefinition, 'name' | 'seoTitle' | 'seoDescription' | 'h1' | 'howItWorks' | 'steps' | 'technicalNotes' | 'faqs' | 'relatedSlugs'>;
  headings: { explanation: string; steps: string };
}

export const KB_PRESETS_FOR_SEARCH: KbPreset[] = [
  {
    pathSegment: '20-kb',
    targetKb: 20,
    outputFormat: 'auto',
    linkLabel: 'Compress an image to 20 KB',
    headings: { explanation: 'Fit a signature or photo under 20 KB', steps: 'Prepare a 20 KB file for a form' },
    content: {
      name: 'Compress Image to 20 KB',
      h1: 'Compress an image to 20 KB',
      seoTitle: 'Compress Image to 20 KB for Photos & Signatures | Squeezo',
      seoDescription: 'Set a 20 KB limit for a photo or signature. Check the final file size and compare the result before downloading. Your files stay on your device.',
      howItWorks: [
        'Crop empty margins around a signature before compressing it. That leaves more room for the ink strokes when the file has to fit a small upload limit. For a photo, keep the framing the form asks for.',
        'If the form specifies exact width and height, resize to those dimensions first and turn off “Resize large images when needed”. If the result stays over the limit, compare the more compressed version before submitting it.',
      ],
      steps: [
        'Leave the file size limit at 20 KB. If the form requires JPG or JPEG, choose JPG as the output format.',
        'Add your photo or signature and check the size shown beside the filename.',
        'Open Preview and zoom in on signature strokes or facial detail before downloading.',
      ],
      technicalNotes: ['This preset uses a 20,000-byte maximum by default. If the form says strictly below the limit rather than at or below, enter a slightly smaller maximum and check any minimum.'],
      faqs: [
        {
          question: 'What if my signature must be between 10 KB and 20 KB?',
          answer: 'Check the result against both numbers. This tool sets an upper limit. If the file comes out below the required minimum, use the signature resizer and choose a preset or settings that match the form.',
        },
        {
          question: 'Can I reach 20 KB and keep the original pixel dimensions?',
          answer: 'Turn off automatic resizing to keep the pixels the same. Simple images with clean backgrounds are easier to compress. A detailed photo may stay over 20 KB or lose detail at the same dimensions.',
        },
      ],
      relatedSlugs: ['signature-resizer', 'image-resizer'],
    },
  },
  {
    pathSegment: '50-kb',
    targetKb: 50,
    outputFormat: 'auto',
    linkLabel: 'Reduce image size to 50 KB',
    headings: { explanation: 'Keep an application photo readable', steps: 'Reduce a photo to 50 KB' },
    content: {
      name: 'Reduce Image Size to 50 KB',
      h1: 'Reduce image size to 50 KB',
      seoTitle: 'Reduce Image Size to 50 KB Online | Squeezo',
      seoDescription: 'Compress a photo or image to a 50 KB limit. Check the result for blur or lost detail, then download your file. Compression runs in your browser.',
      howItWorks: [
        'For an application or ID photo, make the required crop first. Compressing a finished crop avoids having to save the image again, which can change the file size.',
        'Compare the result with the original and check details a reviewer needs to see, such as the eyes and the outline of the face. If the form requires a fixed pixel size, turn off automatic resizing.',
      ],
      steps: [
        'Keep the 50 KB preset selected and choose the file format the uploader accepts.',
        'Add the image and check the size next to its filename. Select Preview to compare it with the original.',
        'Download the result and submit that downloaded file. Keep the original if you need to export again.',
      ],
      technicalNotes: ['This preset uses a 50,000-byte maximum by default. Check the exact bytes and pixel dimensions beside the result before submitting.'],
      faqs: [
        {
          question: 'Why is an image under 50 KB still rejected?',
          answer: 'Check the file type, pixel dimensions, and any minimum size. This preset uses a 50,000-byte maximum. If a form requires strictly less, use a slightly smaller target and check the exact bytes in the result.',
        },
        {
          question: 'Does 50 KB mean 250 pixels?',
          answer: 'No. KB measures the size of the saved file. Pixels measure width and height. If the uploader requires 250 pixels on one side, set those dimensions separately before compressing.',
        },
      ],
      relatedSlugs: ['image-resizer', 'passport-photo-maker'],
    },
  },
  {
    pathSegment: 'jpg-to-100-kb',
    targetKb: 100,
    outputFormat: 'jpeg',
    linkLabel: 'Compress a JPG to 100 KB',
    headings: { explanation: 'Make a JPG that meets an upload limit', steps: 'Save one or more JPGs under a 100 KB limit' },
    content: {
      name: 'Compress JPG to 100 KB',
      h1: 'Compress JPG to 100 KB',
      seoTitle: 'Compress JPG to 100 KB Online | Squeezo',
      seoDescription: 'Reduce a JPEG photo or scan to a 100 KB limit with JPG output preselected. Compare the result and download individual images or a batch ZIP.',
      howItWorks: [
        'JPG output is already selected for forms that require a .jpg or .jpeg file. You can start with a JPEG or convert a supported image such as a PNG. JPEG fills any transparent areas with the selected background color.',
        'For a scan or handwritten declaration, check the smallest letters, numbers, and strokes in Preview. Crop blank edges first if they are taking up space, and keep a copy of the original.',
      ],
      steps: [
        'Leave the limit at 100 KB and the output format on JPG.',
        'Add one photo or scan, or choose several files at once. The 100 KB target applies to each file.',
        'Check the size and legibility of each result. Save a single JPG or download the completed images together as a ZIP.',
      ],
      technicalNotes: ['This preset uses a 100,000-byte maximum by default. Check the exact bytes beside each output rather than the size of the ZIP.'],
      faqs: [
        {
          question: 'Is the 100 KB limit per JPG or for the full ZIP?',
          answer: 'The limit applies to each JPG. The ZIP contains the finished images, so its total size can exceed 100 KB. Extract the individual JPG if the form asks for one image.',
        },
        {
          question: 'Can I just rename a PNG file to .jpg?',
          answer: 'Changing the name leaves the image format as PNG. Choose JPG as the output format to create a real JPEG that an upload form can recognize.',
        },
      ],
      relatedSlugs: ['jpg-compressor', 'image-to-pdf'],
    },
  },
];

export function kbPresetPath(preset: KbPreset) {
  return `${KB_COMPRESSOR_PATH}${preset.pathSegment}/`;
}

export const kbPresetLinks = KB_PRESETS_FOR_SEARCH.map((preset) => ({
  href: kbPresetPath(preset),
  label: preset.linkLabel,
}));

export function kbPresetTool(preset: KbPreset): ToolDefinition {
  return {
    ...TOOL_MAP['compress-image-to-kb'],
    ...preset.content,
    route: kbPresetPath(preset),
    shortName: `${preset.targetKb} KB${preset.outputFormat === 'jpeg' ? ' JPG' : ''}`,
    guide: { href: FORM_IMAGE_GUIDE_PATH, label: 'Prepare a photo or signature for an online form' },
  };
}
