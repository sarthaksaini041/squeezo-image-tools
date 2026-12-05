import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { NoticeReader } from '@/components/tools/NoticeReader';

const tool = TOOL_MAP['form-notice-reader'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <NoticeReader />
    </ToolPageLayout>
  );
}
