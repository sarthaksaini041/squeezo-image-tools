import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { BackgroundRemover } from '@/components/tools/BackgroundRemover';
import { backgroundRemovalExamples } from '@/data/background-removal';
import { TOOL_MAP } from '@/data/tools';
import { pageMetadata } from '@/lib/seo';

const tool = TOOL_MAP['remove-image-background'];
export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription, backgroundRemovalExamples.cutout);

export default function Page() {
  return (
    <ToolPageLayout tool={tool} headings={{
      explanation: 'Transparent or solid backgrounds',
      steps: 'How to remove a photo background',
    }}>
      <BackgroundRemover />
    </ToolPageLayout>
  );
}
