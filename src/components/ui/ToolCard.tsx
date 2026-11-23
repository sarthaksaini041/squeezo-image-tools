import React from 'react';
import Link from 'next/link';
import type { ToolDefinition } from '@/data/tools';
import { ToolIcon } from '@/components/icons/ToolIcons';

interface ToolCardProps {
  tool: ToolDefinition;
  variant?: 'hero' | 'grid';
  className?: string;
}

export function ToolCard({ tool, variant = 'hero', className = '' }: ToolCardProps) {
  return (
    <Link
      href={tool.route}
      className={`brim-tool-card brim-tool-card--${variant} ${className}`.trim()}
    >
      <div className="brim-tool-card__head">
        <span className="brim-icon-well">
          <ToolIcon slug={tool.slug} size={20} />
        </span>
        <span className="brim-tool-card__title">
          {variant === 'hero' ? tool.shortName : tool.name}
        </span>
        <svg className="brim-tool-card__arrow" viewBox="0 0 14 14" aria-hidden="true">
          <path
            d="M3 7h8m0 0L7.5 3.5M11 7l-3.5 3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <p className="brim-tool-card__desc">{tool.cardSummary}</p>
    </Link>
  );
}
