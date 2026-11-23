import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { PassportPhotoMaker } from '@/components/tools/PassportPhotoMaker';

const tool = TOOL_MAP['passport-photo-maker'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <PassportPhotoMaker />
    </ToolPageLayout>
  );
}
