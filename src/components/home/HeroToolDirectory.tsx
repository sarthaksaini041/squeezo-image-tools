import { KB_PRESETS_FOR_SEARCH, kbPresetPath } from '@/data/kb-compression';
import { TOOLS, TOOL_CATEGORIES } from '@/data/tools';
import { Directory } from './Directory';

// Keep articles, FAQs and examples in the server registry and off the client JS path.
const catalog = TOOLS.map(({ slug, route, name, shortName, category, cardSummary, keywords, supportedInputs, outputFormats }) =>
  ({ slug, route, name, shortName, category, cardSummary, keywords, supportedInputs, outputFormats }));
const presets = KB_PRESETS_FOR_SEARCH.map(p => ({ href: kbPresetPath(p), kb: p.targetKb, label: p.linkLabel }));

export function HeroToolDirectory({ home = false }: { home?: boolean }) {
  return <Directory tools={catalog} categories={TOOL_CATEGORIES} presets={presets} home={home} />;
}
