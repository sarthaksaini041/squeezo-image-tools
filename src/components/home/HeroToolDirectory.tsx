'use client';

import React, { useMemo, useState } from 'react';
import { TOOLS, TOOL_CATEGORIES, type ToolCategory } from '@/data/tools';
import { ToolCard } from '@/components/ui';

const SHORT_TAB_LABELS: Record<ToolCategory, string> = {
  compress: 'Compress',
  convert: 'Convert',
  documents: 'Docs',
  privacy: 'Privacy',
};

const SEARCH_FILLER = new Set(['a', 'an', 'for', 'in', 'my', 'online', 'please', 'the', 'to']);

function searchWords(text: string) {
  return text
    .toLowerCase()
    .replace(/(\d)\s*kb\b/g, '$1kb')
    .match(/[a-z0-9]+/g) ?? [];
}

const TOOL_SEARCH_WORDS = new Map(
  TOOLS.map((tool) => [
    tool.slug,
    searchWords([tool.name, tool.shortName, tool.cardSummary, ...tool.supportedInputs, ...tool.keywords].join(' ')),
  ]),
);

export function HeroToolDirectory() {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');

  const filteredTools = useMemo(() => {
    const queryWords = searchWords(query).filter((word) => !SEARCH_FILLER.has(word));

    return TOOLS.filter((tool) => {
      if (activeCategory !== 'all' && tool.category !== activeCategory) return false;
      const words = TOOL_SEARCH_WORDS.get(tool.slug) ?? [];
      return queryWords.every((queryWord) =>
        words.some((word) => /^\d/.test(queryWord) ? word === queryWord : word.startsWith(queryWord)),
      );
    });
  }, [activeCategory, query]);

  return (
    <div className="brim-hero-dir ui ui-brim-dir" aria-label={`All ${TOOLS.length} image utilities`}>
      <div className="brim-hero-bar">
        <div className="brim-tabs" role="group" aria-label="Filter tools by category">
          <button
            type="button"
            aria-pressed={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className="brim-tab"
          >
            All
          </button>
          {TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
                aria-pressed={activeCategory === cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className="brim-tab"
            >
              {SHORT_TAB_LABELS[cat.id]}
            </button>
          ))}
        </div>

        <div className="brim-search-wrap">
          <label htmlFor="hero-tool-search" className="brim-search-label">
            Search tools
          </label>
          <div className="brim-search-box">
            <svg className="brim-search-ico" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="m10.7 10.7 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <input
              id="hero-tool-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="50 KB, HEIC to JPG…"
              className="brim-search-input"
              data-testid="home-tool-search"
            />
          </div>
        </div>
      </div>

      <span className="sr-only" role="status">
        {filteredTools.length} {filteredTools.length === 1 ? 'tool' : 'tools'} found
      </span>

      {filteredTools.length === 0 ? (
        <div className="brim-hero-empty">
          <p>No tools match &ldquo;{query}&rdquo;.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveCategory('all');
            }}
            className="link"
          >
            Show all {TOOLS.length} tools
          </button>
        </div>
      ) : (
        <div className="brim-hero-tools">
          {filteredTools.map((tool) => (
            <ToolCard key={tool.slug} tool={tool} variant="hero" />
          ))}
        </div>
      )}
    </div>
  );
}
