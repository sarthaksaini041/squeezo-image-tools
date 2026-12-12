import Link from 'next/link';
import type { ToolDefinition } from '@/data/tools';
import { ToolIcon } from '@/components/icons/ToolIcons';

export function ToolCard({ tool }: { tool: Pick<ToolDefinition, 'slug' | 'route' | 'shortName' | 'cardSummary'> }) {
  return (
    <Link href={tool.route} className="tool-card" prefetch={false}>
      <span className="tool-card__icon">
        <ToolIcon slug={tool.slug} />
      </span>
      <span className="tool-card__title">{tool.shortName}</span>
      <span className="tool-card__desc">{tool.cardSummary}</span>
    </Link>
  );
}
