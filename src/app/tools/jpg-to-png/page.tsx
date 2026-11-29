import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { FormatConverter } from '@/components/tools/FormatConverter';

const tool = TOOL_MAP['jpg-to-png'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <FormatConverter conversion="jpg-to-png" />
    </ToolPageLayout>
  );
}
