import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { PdfOrganizer } from '@/components/tools/PdfOrganizer';
import { TOOL_MAP } from '@/data/tools';
import { pageMetadata } from '@/lib/seo';

const tool = TOOL_MAP['organize-pdf'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return <ToolPageLayout tool={tool}><PdfOrganizer /></ToolPageLayout>;
}
