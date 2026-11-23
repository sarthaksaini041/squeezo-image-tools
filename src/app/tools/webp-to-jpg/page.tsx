import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { WebpToJpg } from '@/components/tools/WebpToJpg';

const tool = TOOL_MAP['webp-to-jpg'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <WebpToJpg />
    </ToolPageLayout>
  );
}
