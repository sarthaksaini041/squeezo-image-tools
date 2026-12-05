import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { BlurImage } from '@/components/tools/BlurImage';

const tool = TOOL_MAP['blur-image'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <BlurImage />
    </ToolPageLayout>
  );
}
