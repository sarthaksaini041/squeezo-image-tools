import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { FaviconGenerator } from '@/components/tools/FaviconGenerator';

const tool = TOOL_MAP['favicon-generator'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <FaviconGenerator />
    </ToolPageLayout>
  );
}
