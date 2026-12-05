import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ApplicationKitBuilder } from '@/components/tools/ApplicationKitBuilder';

const tool = TOOL_MAP['application-kit'];

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ApplicationKitBuilder />
    </ToolPageLayout>
  );
}
