import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { JpgToWebp } from '@/components/tools/JpgToWebp';

const tool = TOOL_MAP['jpg-to-webp'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <JpgToWebp />
    </ToolPageLayout>
  );
}
