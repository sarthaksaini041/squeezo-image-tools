import type { ToolDefinition } from '@/data/tools';

export type SearchTool = Pick<ToolDefinition, 'name' | 'shortName' | 'slug' | 'route' | 'cardSummary' | 'category' | 'keywords' | 'supportedInputs' | 'outputFormats'>;

const stop = new Set('a an and at by can do for free how i in is it make me my of on online or please the to with'.split(' '));
const aliases: Record<string, string> = {
  jpeg: 'jpg', smaller: 'compress', reduce: 'compress', shrink: 'compress', minimize: 'compress',
  decrease: 'compress', optimise: 'compress', optimize: 'compress', iphone: 'heic', heif: 'heic',
  cutout: 'background', bg: 'background', erase: 'remove', trim: 'crop', autographs: 'signature',
  pictures: 'image', picture: 'image', images: 'image', photos: 'photo', bigger: 'increase',
  combine: 'merge', grayscale: 'monochrome', grey: 'gray', icons: 'icon',
};
export function terms(input: string): string[] {
  const tokens = input.toLowerCase().replace(/(less than|below|under|at most)/g, 'compress')
    .replace(/(\d)\s*(kb|mb)\b/g, '$1$2').match(/[a-z0-9]+/g) ?? [];
  return [...new Set(tokens.filter(t => !stop.has(t)).map(t => Object.hasOwn(aliases,t) ? aliases[t] : t))];
}

// Allow one edit or adjacent transposition on longer words only. Never guess formats or sizes.
function near(a: string, b: string) {
  if (a.length < 5 || b.length < 5 || /\d/.test(a + b) || Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return near(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

export function indexTool(tool: SearchTool) {
  const title = terms(tool.name + ' ' + tool.shortName);
  const words = terms([tool.cardSummary, ...tool.keywords, ...tool.supportedInputs, ...tool.outputFormats].join(' '));
  return { tool, title, words };
}

export function searchTools(index: ReturnType<typeof indexTool>[], query: string) {
  const text = query.trim().toLowerCase().replace(/jpeg/g, 'jpg').replace(/\s+/g, ' ');
  if (/\d[.,]\d/.test(text) && /kb\b/.test(text)) return [];
  const pair = /^(?:convert )?(heic|png|jpg|webp) to (png|jpg|webp)$/.exec(text);
  const direct = pair && index.find(({tool}) => tool.slug === pair[1] + '-to-' + pair[2]);
  if (direct) return [direct.tool];
  const tokens = terms(query);
  if (tokens.includes('heic') && tokens.includes('jpg') && /iphone/.test(text))
    return index.filter(({tool}) => tool.slug === 'heic-to-jpg').map(row => row.tool);
  if (/^make (?:a )?passport photo$/.test(text))
    return index.filter(({tool}) => tool.slug === 'passport-photo-maker').map(row => row.tool);
  const size = tokens.some(t => /^\d+(kb|mb)$/.test(t));
  const specific = tokens.filter(t => !['image','photo','file','create'].includes(t));
  const keys = specific.length ? specific : tokens;
  const preferred = keys.includes('signature') && !keys.includes('join') && !keys.includes('merge') ? 'signature-resizer'
    : size && keys.includes('pdf') ? 'compress-pdf-to-kb'
    : size && keys.includes('increase') ? 'increase-image-size-in-kb'
    : size ? 'compress-image-to-kb'
    : keys.includes('transparent') && keys.includes('logo') ? 'remove-image-background' : '';
  const ranked = index.map(({tool, title, words}) => {
    let score = 0;
    for (const key of keys) {
      const prefix = (word: string) => /^\d/.test(key) ? word === key : word.startsWith(key);
      if (title.includes(key)) score += 12;
      else if (title.some(prefix)) score += 9;
      else if (words.some(prefix)) score += 4;
      else if (title.some(w => near(w,key)) || words.some(w => near(w,key))) score += 3;
      else if (tool.slug !== preferred || !(/^(\d+(kb|mb)|exam|form|transparent|logo|limit|size|max|maximum|upload|jpg|png|pdf|compress)$/.test(key))) return {tool,score:-1};
    }
    if (tool.slug === preferred) score += 15;
    return {tool,score};
  });
  return ranked.filter(r => r.score >= 0).sort((a,b) => b.score-a.score).map(r => r.tool);
}
