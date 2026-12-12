import { IMAGE_CATEGORIES } from '@/data/image-navigation';
import { KB_PRESETS_FOR_SEARCH, kbPresetPath } from '@/data/kb-compression';
import { TOOLS, TOOL_CATEGORIES } from '@/data/tools';
import { Directory } from './Directory';

// Keep articles, FAQs and examples in the server registry and off the client JS path.
const catalog = TOOLS.map(({ slug, route, name, shortName, category, cardSummary, keywords, supportedInputs, outputFormats }) =>
  ({ slug, route, name, shortName, category, cardSummary, keywords, supportedInputs, outputFormats }));
const presets = KB_PRESETS_FOR_SEARCH.map(p => ({ href: kbPresetPath(p), kb: p.targetKb, label: p.linkLabel }));

export function HeroToolDirectory({ home = false, imagesOnly = false }: { home?: boolean; imagesOnly?: boolean }) {
  const tools = imagesOnly ? catalog.filter(t => IMAGE_CATEGORIES.includes(t.category)) : catalog;
  const categories = imagesOnly ? TOOL_CATEGORIES.filter(c => IMAGE_CATEGORIES.includes(c.id)) : TOOL_CATEGORIES;
  return <Directory tools={tools} categories={categories} presets={imagesOnly ? [] : presets} home={home} />;
}
