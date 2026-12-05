import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ColorPicker } from '@/components/tools/ColorPicker';

const tool = TOOL_MAP['color-picker'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ColorPicker />
    </ToolPageLayout>
  );
}
