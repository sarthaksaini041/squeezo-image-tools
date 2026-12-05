'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { KB_PRESETS_FOR_SEARCH, kbPresetPath } from '@/data/kb-compression';
import { Search } from 'lucide-react';
import { TOOLS, TOOL_CATEGORIES, type ToolCategory } from '@/data/tools';
import { ToolCard } from '@/components/ui';

const SEARCH_FILLER = new Set(['a', 'an', 'and', 'for', 'in', 'my', 'of', 'online', 'free', 'please', 'the', 'to', 'image', 'images', 'photo', 'photos', 'picture']);

const KB_SEARCH_WORD = /^(compress(?:or|ion)?|reduc(?:e|er|tion)|shrink|resize|resizer|sizing|size|file|upload|under|below|limit|max|maximum|signature|jpg|png|form|\d+kb)$/;
const FORM_SHORTCUTS = [
  { href: '/tools/compress-image-to-kb/20-kb/', label: 'Compress to 20 KB' },
  { href: '/tools/signature-resizer/', label: 'Resize a signature' },
  { href: '/tools/image-to-pdf/', label: 'Image to PDF' },
];

function searchWords(text: string) {
  return text.toLowerCase().replace(/(\d)\s*kb\b/g, '$1kb').replace(/jpeg/g, 'jpg').match(/[a-z0-9]+/g) ?? [];
}

const TOOL_SEARCH_WORDS = new Map(
  TOOLS.map((tool) => [
    tool.slug,
    searchWords([tool.name, tool.shortName, tool.cardSummary, ...tool.supportedInputs, ...tool.outputFormats, ...tool.keywords].join(' ')),
  ]),
);

function matches(slug: string, queryWords: string[]) {
  const words = TOOL_SEARCH_WORDS.get(slug) ?? [];
  return queryWords.every((q) => words.some((w) => (/^\d/.test(q) ? w === q || w.startsWith(q) : w.startsWith(q))));
}

export function HeroToolDirectory({ autoFocus = false, formShortcuts = false }: { autoFocus?: boolean; formShortcuts?: boolean }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ToolCategory>('all');

  const filtered = useMemo(() => {
    const queryWords = searchWords(query).filter((w) => !SEARCH_FILLER.has(w));
    return TOOLS.filter((tool) => (category === 'all' || tool.category === category) && matches(tool.slug, queryWords));
  }, [category, query]);

  const presetMatches = useMemo(() => {
    if (category !== 'all' && category !== 'compress') return [];
    const words = searchWords(query).filter((word) => !SEARCH_FILLER.has(word));
    if (!words.length || !words.every((word) => KB_SEARCH_WORD.test(word))) return [];
    return KB_PRESETS_FOR_SEARCH.filter((preset) => words.includes(`${preset.targetKb}kb`));
  }, [category, query]);

  const grouped = category === 'all' && !query.trim();

  return (
    <div className="tool-directory">
      <div className="tool-directory__bar">
        <div className="tool-search">
          <Search size={18} aria-hidden="true" />
          <label htmlFor="tool-search" className="sr-only">Search tools</label>
          <input
            id="tool-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: 50 KB, crop, HEIC to JPG…"
            autoComplete="off"
            autoFocus={autoFocus}
            data-testid="home-tool-search"
          />
        </div>
        <div className="segmented" role="group" aria-label="Filter tools by category">
          <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All</button>
          {TOOL_CATEGORIES.map((cat) => (
            <button key={cat.id} type="button" aria-pressed={category === cat.id} onClick={() => setCategory(cat.id)}>
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {grouped && formShortcuts && (
        <nav className="home-presets tool-directory__quick-links" aria-label="Quick access to form and document tools">
          {FORM_SHORTCUTS.map(({ href, label }) => <Link href={href} key={href} prefetch={false}>{label}</Link>)}
        </nav>
      )}
      {presetMatches.length > 0 && (
        <nav className="home-presets tool-directory__quick-links" aria-label="Size preset matches">
          {presetMatches.map((preset) => (
            <Link key={preset.pathSegment} href={kbPresetPath(preset)} prefetch={false}>{preset.linkLabel}</Link>
          ))}
        </nav>
      )}
      <p className="sr-only" role="status">
        {filtered.length} {filtered.length === 1 ? 'tool' : 'tools'} found{presetMatches.length ? `; ${presetMatches.length} matching size preset${presetMatches.length === 1 ? '' : 's'}` : ''}
      </p>

      {filtered.length === 0 && presetMatches.length > 0 ? null : filtered.length === 0 ? (
        <div className="tool-empty">
          <p>No tools match “{query}”.</p>
          <button type="button" onClick={() => { setQuery(''); setCategory('all'); }}>
            Show all {TOOLS.length} tools
          </button>
        </div>
      ) : grouped ? (
        TOOL_CATEGORIES.map((cat) => (
          <section className="tool-group" key={cat.id} aria-labelledby={`group-${cat.id}`}>
            <h2 className="tool-group__title" id={`group-${cat.id}`}>{cat.label}</h2>
            <div className="tool-grid-list">
              {TOOLS.filter((t) => t.category === cat.id).map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
            </div>
          </section>
        ))
      ) : (
        <div className="tool-grid-list">
          {filtered.map((tool) => <ToolCard key={tool.slug} tool={tool} />)}
        </div>
      )}
    </div>
  );
}
