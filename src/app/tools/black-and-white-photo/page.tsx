import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ImageFilters } from '@/components/tools/ImageFilters';

const tool = TOOL_MAP['photo-filters'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ImageFilters />
    </ToolPageLayout>
  );
}
