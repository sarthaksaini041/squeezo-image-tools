import { pageMetadata } from '@/lib/seo';
import { TOOL_MAP } from '@/data/tools';
import { ToolPageLayout } from '@/components/layout/ToolPageLayout';
import { ColorPicker } from '@/components/tools/ColorPicker';

const tool = {
  ...TOOL_MAP['color-picker'],
  seoDescription: 'Pick HEX, RGB and HSL colors from an image, copy a palette or check text contrast between two pixels in a screenshot. Works on your device.',
};

export const metadata = pageMetadata(tool.route, tool.seoTitle, tool.seoDescription);

export default function Page() {
  return (
    <ToolPageLayout tool={tool}>
      <ColorPicker />
      <details className="tool-seo-section mt-6">
        <summary>How do I check text contrast in a screenshot?</summary>
        <ol className="tool-steps mt-3">
          <li>Pick a solid pixel inside a thick letter, not its softened edge. Choose <strong>Use as contrast reference</strong>, then pick the background beside that letter. Both pixels must be opaque.</li>
          <li>For a photo or gradient, keep the reference and sample several spots next to the text. Look for the lowest ratio, not the average. If no solid letter pixels remain, check the original design colors instead.</li>
          <li>To practice without a file, choose <strong>Try a one-pixel stripe</strong>. Set Y to 450, enter X 798 and choose Pick pixel. Save that blue as the reference. Change X to 800 and pick again. The orange looks different, but 1.843:1 falls below both text thresholds.</li>
        </ol>
        <p className="mt-3">The <a className="link" href="https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html">WCAG AA text thresholds</a> are 4.5:1 for normal text and 3:1 for large text (at least 18 pt regular or 14 pt bold). A screenshot alone cannot establish the displayed font size or certify the whole page.</p>
      </details>
    </ToolPageLayout>
  );
}
