import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { HeicToJpg } from '@/components/tools/HeicToJpg';

const tool = TOOL_MAP['heic-to-jpg'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <HeicToJpg />
    </ToolPageLayout>
  );
}
