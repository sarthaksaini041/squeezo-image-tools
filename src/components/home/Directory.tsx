'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Star, X } from 'lucide-react';
import type { ToolCategory } from '@/data/tools';
import { indexTool, searchTools, terms, type SearchTool } from '@/lib/tool-search';
import { ToolCard } from '@/components/ui/ToolCard';
import { RECENT_TOOLS_KEY } from '@/components/tools/shared/RecentToolsTracker';

const FAVORITES = 'squeezo.favorites';
const shortcuts = ['application-kit', 'image-converter', 'remove-image-background', 'organize-pdf'];
function readList(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(value)) return value.filter((x): x is string => typeof x === 'string');
  } catch { /* Storage may be unavailable. */ }
  return [];
}
type Props = {
  tools: SearchTool[];
  categories: { id: ToolCategory; label: string; description: string }[];
  presets: { href: string; kb: number; label: string }[];
  home: boolean;
};

export function Directory({ tools, categories, presets, home }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ToolCategory | 'all' | 'saved'>('all');
  const [saved, setSaved] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const searching = Boolean(query.trim());
  const index = useMemo(() => searching ? tools.map(indexTool) : [], [tools, searching]);
  const bySlug = useMemo(() => new Map(tools.map(t => [t.slug,t])), [tools]);
  useEffect(() => {
    setSaved(readList(FAVORITES));
    setRecent(readList(RECENT_TOOLS_KEY));
    if (location.hash === '#tool-search') document.getElementById('tool-search')?.focus();
  }, []);

  function toggle(tool: SearchTool) {
    const removing = saved.includes(tool.slug);
    const next = removing ? saved.filter(s => s !== tool.slug) : [...saved, tool.slug];
    setSaved(next);
    try {
      localStorage.setItem(FAVORITES, JSON.stringify(next));
      setMessage('');
    } catch { setMessage('Browser storage is unavailable. Favorites last only on this page.'); }
  }

  const grouped = !searching && category === 'all';
  const matches = useMemo(() => searching ? searchTools(index, query) : tools, [index, query, searching, tools]);
  const filtered = matches.filter(t => category === 'all' || (category === 'saved' ? saved.includes(t.slug) : t.category === category));
  const presetMatches = searching && filtered.some(t => t.slug === 'compress-image-to-kb') && !/pdf|signature/i.test(query)
    ? presets.filter(p => terms(query).includes(p.kb + 'kb')) : [];
  const groups = grouped ? categories.map(c => ({ ...c, list: tools.filter(t => t.category === c.id) }))
    : [{ id: 'results', label: query.trim() ? 'Search results' : category === 'saved' ? 'Favorites' : categories.find(c => c.id === category)?.label, list: filtered, description: '' }];
  function clearSearch() { setQuery(''); document.getElementById('tool-search')?.focus(); }
  return (
    <div className="tool-directory">
      <svg width="0" height="0" aria-hidden="true" className="directory-symbol">
        <defs><g id="favorite-star"><Star size={17} /></g></defs>
      </svg>
      <div className="tool-search">
        <Search size={21} aria-hidden />
        <label htmlFor="tool-search" className="sr-only">Search tools</label>
        <input id="tool-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
          placeholder="Try “50 KB” or “HEIC to JPG”" autoComplete="off" data-testid="home-tool-search" />
        {query && <button type="button" aria-label="Clear search" onClick={clearSearch}><X size={19} /></button>}
      </div>
      {home && grouped && <nav className="quick-tasks" aria-label="Popular tasks">
        <span>Quick start</span>
        {presets.filter(p => p.kb === 20 || p.kb === 50).map(p => <Link key={p.href} href={p.href} prefetch={false}>Compress to {p.kb} KB</Link>)}
        {shortcuts.map(slug => {
          const t = bySlug.get(slug);
          return t && <Link key={slug} href={t.route} prefetch={false}>{t.shortName}</Link>;
        })}
      </nav>}
      <div role="group" aria-label="Filter tools by category" className="directory-filters">
        {[{id:'all',label:'All tools'} as const, ...categories, {id:'saved', label:'Favorites'} as const].map(c =>
          <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
            {c.id === 'saved' && <Star size={16} aria-hidden />}{c.label}
          </button>)}
      </div>
      {grouped && recent.some(s => bySlug.has(s)) && <nav className="quick-tasks recent" aria-label="Recently used">
        <span>Recent</span>
        {recent.map(slug => {
          const t = bySlug.get(slug);
          return t && <Link href={t.route} key={slug} prefetch={false}>{t.shortName}</Link>;
        })}
        <button type="button" onClick={() => {
          setRecent([]);
          try { localStorage.removeItem(RECENT_TOOLS_KEY); } catch { setMessage('Could not clear browser storage.'); }
        }}>Clear history</button>
      </nav>}
      <div className={message ? 'directory-warning' : 'sr-only'} role="status">
        {message || `${filtered.length} tools found, ${presetMatches.length} matching size presets`}
      </div>
      {!!presetMatches.length && <nav className="home-presets" aria-label="Size preset matches">
        {presetMatches.map(p => <Link key={p.href} href={p.href} prefetch={false}>{p.label}</Link>)}
      </nav>}
      {!filtered.length && <div className="tool-empty">
        <p>{category === 'saved' && !saved.length ? 'Select the star beside a tool to save it here.' : 'No matching tools. Try a different format or category.'}</p>
        <button type="button" onClick={() => { setCategory('all'); clearSearch(); }}>Show all {tools.length} tools</button>
      </div>}
      {groups.map(group => group.list.length > 0 && (
        <section className="tool-group" key={group.id} aria-labelledby={'cat-' + group.id}>
          <h2 className="tool-group__title" id={'cat-' + group.id}>{group.label} <span>{group.list.length}</span></h2>
          {!home && group.description && <p>{group.description}</p>}
          <div className="tool-grid-list">
            {group.list.map(tool => (
              <div className="directory-entry" key={tool.slug}>
                <ToolCard tool={tool} />
                <button type="button" aria-label={`Favorite ${tool.shortName}`} aria-pressed={saved.includes(tool.slug)}
                  onClick={() => toggle(tool)}><svg width="17" height="17" aria-hidden="true"><use href="#favorite-star" /></svg></button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
