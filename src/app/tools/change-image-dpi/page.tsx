import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { DpiChanger } from '@/components/tools/DpiChanger';

const tool = TOOL_MAP['change-image-dpi'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <DpiChanger />
    </ToolPageLayout>
  );
}
