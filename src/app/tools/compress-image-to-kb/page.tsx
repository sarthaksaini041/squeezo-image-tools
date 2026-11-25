import { pageMetadata } from '@/lib/seo';
import { kbPresetLinks } from '@/data/kb-compression';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ExactKbCompressor } from '@/components/tools/ExactKbCompressor';

const tool = TOOL_MAP['compress-image-to-kb'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool} contextualLinks={kbPresetLinks}>
      <ExactKbCompressor />
    </ToolPageLayout>
  );
}
