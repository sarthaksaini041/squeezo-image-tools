import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { PdfCompressor } from '@/components/tools/PdfCompressor';

const tool = TOOL_MAP['compress-pdf-to-kb'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <PdfCompressor />
    </ToolPageLayout>
  );
}
