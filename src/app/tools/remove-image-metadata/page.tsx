import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { MetadataRemover } from '@/components/tools/MetadataRemover';

const tool = TOOL_MAP['remove-image-metadata'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <MetadataRemover />
    </ToolPageLayout>
  );
}
