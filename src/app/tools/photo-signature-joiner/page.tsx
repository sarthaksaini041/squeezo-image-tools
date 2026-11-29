import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { PhotoSignatureJoiner } from '@/components/tools/PhotoSignatureJoiner';

const tool = TOOL_MAP['photo-signature-joiner'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <PhotoSignatureJoiner />
    </ToolPageLayout>
  );
}
