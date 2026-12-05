import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { WatermarkImage } from '@/components/tools/WatermarkImage';

const tool = TOOL_MAP['add-watermark'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <WatermarkImage />
    </ToolPageLayout>
  );
}
