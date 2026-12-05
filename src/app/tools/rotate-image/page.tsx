import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { RotateImage } from '@/components/tools/RotateImage';

const tool = TOOL_MAP['rotate-image'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <RotateImage />
    </ToolPageLayout>
  );
}
