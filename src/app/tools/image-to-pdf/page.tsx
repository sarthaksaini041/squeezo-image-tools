import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ImageToPdf } from '@/components/tools/ImageToPdf';

const tool = TOOL_MAP['image-to-pdf'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ImageToPdf />
    </ToolPageLayout>
  );
}
