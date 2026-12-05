import { notFound } from 'next/navigation';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ExactKbCompressor } from '@/components/tools/ExactKbCompressor';
import { KB_PRESETS_FOR_SEARCH, kbPresetLinks, kbPresetTool } from '@/data/kb-compression';
import { TOOL_MAP } from '@/data/tools';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ preset: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return KB_PRESETS_FOR_SEARCH.map(({ pathSegment }) => ({ preset: pathSegment }));
}

async function getPreset(params: Props['params']) {
  const { preset } = await params;
  const match = KB_PRESETS_FOR_SEARCH.find(({ pathSegment }) => pathSegment === preset);
  if (!match) notFound();
  return match;
}

export async function generateMetadata({ params }: Props) {
  const tool = kbPresetTool(await getPreset(params));
  return pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);
}

export default async function PresetPage({ params }: Props) {
  const preset = await getPreset(params);
  const tool = kbPresetTool(preset);
  const parentTool = TOOL_MAP['compress-image-to-kb'];
  return (
    <ToolPageLayout
      tool={tool}
      parentTool={parentTool}
      headings={preset.headings}
      contextualLinks={[
        { href: parentTool.route, label: 'Compress to a custom KB limit' },
        ...kbPresetLinks.filter(({ href }) => href !== tool.route),
      ]}
    >
      <ExactKbCompressor
        key={preset.pathSegment}
        showFormFormatHint={preset.pathSegment === '20-kb'}
        initialSettings={{ targetKb: preset.targetKb, outputFormat: preset.outputFormat, strictFormLimit: true }}
      />
    </ToolPageLayout>
  );
}
