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

export function HeroToolDirectory() {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ToolCategory>('all');

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      if (activeCategory !== 'all' && tool.category !== activeCategory) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.shortName.toLowerCase().includes(q) ||
        tool.cardSummary.toLowerCase().includes(q) ||
        tool.supportedInputs.some((f) => f.toLowerCase().includes(q)) ||
        tool.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, query]);

  return (
    <div className="brim-hero-dir ui ui-brim-dir" aria-label="All 12 image utilities">
      <div className="brim-hero-bar">
        <div className="brim-tabs" role="tablist" aria-label="Filter tools by category">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className="brim-tab"
          >
            All
          </button>
          {TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className="brim-tab"
            >
              {SHORT_TAB_LABELS[cat.id]}
            </button>
          ))}
        </div>

        <div className="brim-search-wrap">
          <label htmlFor="hero-tool-search" className="brim-search-label">
            Filter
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
              placeholder="KB, HEIC, EXIF..."
              className="brim-search-input"
              data-testid="home-tool-search"
            />
          </div>
        </div>
      </div>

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
            Show all 12 tools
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
