import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ImageToBase64 } from '@/components/tools/ImageToBase64';

const tool = TOOL_MAP['image-to-base64'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ImageToBase64 />
    </ToolPageLayout>
  );
}
