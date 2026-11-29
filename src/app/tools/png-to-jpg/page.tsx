import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { FormatConverter } from '@/components/tools/FormatConverter';

const tool = TOOL_MAP['png-to-jpg'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <FormatConverter conversion="png-to-jpg" />
    </ToolPageLayout>
  );
}
