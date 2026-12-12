import { KB_PRESETS_FOR_SEARCH } from '@/data/kb-compression';
import { TOOLS, type ToolCategory } from '@/data/tools';
import { indexTool, searchTools, terms } from '../tool-search';

const index = TOOLS.map(indexTool);
export function searchToolDirectory(query: string, category: 'all' | ToolCategory) {
  const tools = searchTools(index, query).filter(t => category === 'all' || t.category === category);
  const presets = tools.some(t => t.slug === 'compress-image-to-kb') && !/pdf|signature/i.test(query)
    ? KB_PRESETS_FOR_SEARCH.filter(p => terms(query).includes(p.targetKb + 'kb')) : [];
  return { tools, presets };
}
