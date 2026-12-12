import { KB_PRESETS_FOR_SEARCH } from '@/data/kb-compression';
import { TOOLS, type ToolCategory } from '@/data/tools';

const SEARCH_FILLER = new Set(['a', 'an', 'and', 'for', 'in', 'my', 'of', 'online', 'free', 'please', 'the', 'to', 'image', 'images', 'photo', 'photos', 'picture']);
const KB_SEARCH_WORD = /^(compress(?:or|ion)?|reduc(?:e|er|tion)|shrink|resize|resizer|sizing|size|file|upload|under|below|limit|max|maximum|signature|jpg|png|form|\d+kb)$/;

function searchWords(text: string) {
  return text.toLowerCase().replace(/(\d)\s*kb\b/g, '$1kb').replace(/jpeg/g, 'jpg').match(/[a-z0-9]+/g) ?? [];
}

const TOOL_SEARCH_WORDS = new Map(
  TOOLS.map((tool) => [
    tool.slug,
    searchWords([tool.name, tool.shortName, tool.cardSummary, ...tool.supportedInputs, ...tool.outputFormats, ...tool.keywords].join(' ')),
  ]),
);

const EXACT_CONVERTERS = new Set(TOOLS
  .filter(({ category, slug }) => category === 'convert' && /^(?:heic|png|jpg|webp)-to-(?:png|jpg|webp)$/.test(slug))
  .map(({ slug }) => slug));

export function searchToolDirectory(query: string, category: 'all' | ToolCategory) {
  const tokens = searchWords(query);
  const words = tokens.filter((word) => !SEARCH_FILLER.has(word));
  const normalized = tokens.join(' ');
  // Keep “to” for direction; match only a converter the directory actually offers.
  const pair = /^(?:convert )?(heic|png|jpg|webp) to (png|jpg|webp)$/.exec(normalized);
  const converter = pair ? `${pair[1]}-to-${pair[2]}` : '';
  const exactConversion = EXACT_CONVERTERS.has(converter);

  const imageLimit = /\b(?:my )?(?:photo|picture|image|jpg|png|webp)\b/.test(normalized)
    && /\b(?:under|below|less than|at most|no more than) \d+kb\b/.test(normalized)
    && !/\b(?:pdf|signature|dpi|increase|minimum|minimums|between|or|and)\b/.test(normalized)
    && !/[.\d],\d|\d\.\d/.test(query);
  const signatureResize = /\b(?:resize|size|compress|shrink) (?:a |my |the )?signature\b/.test(normalized)
    && !/\b(?:photo|image|picture|pdf|join|merge|combine)\b/.test(normalized);
  const transparentLogo = /^(?:make|create) (?:a |my |the )?transparent logo$/.test(normalized);

  const preferred = imageLimit ? 'compress-image-to-kb'
    : signatureResize ? 'signature-resizer'
    : transparentLogo ? 'remove-image-background'
    : null;

  const tools = TOOLS.filter(({ slug, category: toolCategory }) => {
    if (category !== 'all' && toolCategory !== category) return false;
    if (exactConversion) return slug === converter;
    const searchIndex = TOOL_SEARCH_WORDS.get(slug) ?? [];
    return slug === preferred || words.every((word) => searchIndex.some((entry) => entry.startsWith(word)));
  });
  if (preferred && tools[0]?.slug !== preferred) {
    const preferredIndex = tools.findIndex(({ slug }) => slug === preferred);
    if (preferredIndex > 0) tools.unshift(...tools.splice(preferredIndex, 1));
  }

  const canShowPresets = category === 'all' || category === 'compress';
  const isPresetQuery = words.length > 0 && words.every((word) => KB_SEARCH_WORD.test(word));
  const presets = canShowPresets && (imageLimit || isPresetQuery)
    ? KB_PRESETS_FOR_SEARCH.filter(({ targetKb }) => words.includes(`${targetKb}kb`))
    : [];
  return { tools, presets };
}
