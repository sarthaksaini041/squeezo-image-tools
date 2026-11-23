import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { JpgCompressor } from '@/components/tools/JpgCompressor';

const tool = TOOL_MAP['jpg-compressor'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <JpgCompressor />
    </ToolPageLayout>
  );
}
