import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { PngCompressor } from '@/components/tools/PngCompressor';

const tool = TOOL_MAP['png-compressor'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <PngCompressor />
    </ToolPageLayout>
  );
}
