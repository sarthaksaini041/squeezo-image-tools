import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { IncreaseKb } from '@/components/tools/IncreaseKb';

const tool = TOOL_MAP['increase-image-size-in-kb'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <IncreaseKb />
    </ToolPageLayout>
  );
}
