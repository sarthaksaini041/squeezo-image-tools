import type { ToolDefinition } from './tools';

export const pdfOrganizerTool: ToolDefinition = {
  slug: 'organize-pdf',
  route: '/tools/organize-pdf/',
  name: 'Merge, split and organize PDFs',
  shortName: 'Organize PDF',
  cardSummary: 'Merge files, extract pages, change their order or rotate scans.',
  category: 'pdf',
  seoTitle: 'Merge, Split, Rotate and Reorder PDF Pages | Squeezo',
  seoDescription: 'Combine PDFs, extract selected pages or split a document into separate PDFs. Rotate scans and preview the page order in your browser.',
  h1: 'Organize PDF pages',
  intro: 'Combine documents, reorder pages or save just the pages you need. Your PDFs stay on this device.',
  keywords: ['pdf merger', 'join pdf files', 'combine documents', 'pdf splitter', 'extract pdf pages', 'rotate pdf', 'reorder pages', 'delete pages'],
  supportedInputs: ['PDF'],
  outputFormats: ['PDF', 'ZIP'],
  howItWorks: [
    'When you add several documents, the pages appear in file order. Move individual pages earlier or later, turn sideways scans upright and uncheck anything you want to leave out.',
    'The organizer copies page content directly. This keeps text selectable and preserves the resolution of scanned images. Rotating a page changes its viewing angle without recompressing the scan.',
  ],
  steps: [
    'Add one or more ordinary PDFs. Keep signed, protected and interactive documents in their original form.',
    'Preview the pages, adjust their order and check the ones to include. For a single page, clear the selection and check only that page.',
    'Choose one combined PDF or separate files. Create the result, then download and check it before sharing.',
  ],
  technicalNotes: [
    'A new PDF can lose bookmarks, accessibility tags, document metadata, links and attachments. Keep the originals.',
    'Extracting pages is not secure redaction. Hidden information can remain in page resources.',
    'Use Compress PDF afterwards if the combined document exceeds an upload limit.',
  ],
  faqs: [
    { question: 'How do I split a PDF?', answer: 'Select the pages to keep and choose Separate PDFs. Download the ZIP and extract it to get one PDF per selected page.' },
    { question: 'Can I merge a signed certificate?', answer: 'Keep signed certificates unchanged. A new file cannot preserve the original digital signature. The organizer blocks detected signatures and form fields, but it cannot verify every signature.' },
    { question: 'Does a scan become searchable?', answer: 'No. Existing text stays selectable, but text inside a scanned picture remains part of the picture.' },
  ],
  relatedSlugs: ['compress-pdf-to-kb', 'image-to-pdf', 'application-kit'],
};
