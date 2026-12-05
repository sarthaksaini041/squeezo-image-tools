import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { MergeImages } from '@/components/tools/MergeImages';

const tool = TOOL_MAP['merge-images'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <MergeImages />
    </ToolPageLayout>
  );
}
