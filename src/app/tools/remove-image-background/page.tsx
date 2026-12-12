import Link from 'next/link';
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
      <details className="tool-seo-section mt-6">
        <summary>How to check whether a PNG is really transparent</summary>
        <ol className="tool-steps mt-3">
          <li>Try the built-in sample above. In Cutout, choose Transparent. Compare it with Original and check the spaces between the fingers and beans, not just the corners.</li>
          <li>Under Preview display, switch between Dark and Light to spot a pale or dark fringe. Choose Grayscale mask to inspect the cutout itself: white is kept, black is removed, and gray is partly transparent. Gray along a soft edge is not necessarily a mistake. These views do not change the cutout download. To use the mask in another editor, choose Download mask PNG in the grayscale view. It saves the final opacity, including brush edits, as an opaque grayscale PNG at the displayed export size. Match that size in your editor so the mask lines up.</li>
          <li>Compare a suspect gap with Original. If the mask is white where background should show through, use Erase under Refine edges; if part of the subject is black, use Restore. Use Undo brush stroke if you remove too much.</li>
          <li>Keep the download background set to Transparent and save as PNG. A PNG can also contain a solid background, so its file extension alone is not proof. In your destination editor, place it over a contrasting shape: the shape should show through the cutout.</li>
        </ol>
        <p className="mt-3">If you need a smaller file, try the <Link className="link" href="/tools/png-compressor/">PNG compressor</Link> and check the result on the same contrasting background.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>Why do soft edges fade when I apply the mask in another editor?</summary>
        <p className="mt-3">The grayscale mask PNG contains the finished cutout’s opacity. Use it as a layer mask on an opaque copy of the original at the same export size. Don’t apply it again to the transparent cutout: an edge that is already 50% opaque becomes about 25% opaque under a 50% mask.</p>
        <p className="mt-3">If your original already has transparency, keep a copy. In GIMP, <a className="link" href="https://docs.gimp.org/3.0/en/gimp-layer-mask-add.html">Transfer layer’s alpha channel</a> moves the original opacity into a mask and makes the layer itself opaque. Replace that mask with Squeezo’s final mask rather than stacking the two.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>Why does my CSS mask show the whole rectangle?</summary>
        <p className="mt-3">CSS normally reads a PNG mask’s transparency. Download mask PNG saves an opaque grayscale image, so even black areas show through. For the default CSS behavior, choose Grayscale mask → Use as a CSS mask → Download alpha mask PNG. This white silhouette keeps the edited transparency without the photo’s colors.</p>
        <p className="mt-3">If you already have the opaque grayscale PNG, use its brightness instead. Apply it to an opaque image with the same crop and proportions:</p>
        <pre className="mt-3 overflow-x-auto"><code>{`mask-image: url("photo-mask.png");
mask-mode: luminance;
mask-size: 100% 100%;
mask-repeat: no-repeat;`}</code></pre>
        <p className="mt-3">Replace the filename with your mask’s URL. In <a className="link" href="https://www.w3.org/TR/css-masking-1/#the-mask-mode">luminance mode</a>, black hides the image, white shows it, and gray reveals it partially. If you only need the finished cutout, use the transparent PNG directly without a CSS mask.</p>
      </details>
      <details className="tool-seo-section mt-6" id="glass-background">
        <summary>Why can I still see the old background through glass?</summary>
        <p className="mt-3">This tool removes the area around a subject. Clear glass can bend light from things behind it, so parts of that scene may still be visible inside the cutout. A transparent PNG can let a new background show through, but it cannot bend the new background like real glass.</p>
        <p className="mt-3">Before exporting a product photo, preview the cutout on both Dark and Light. If you can still see an old pattern inside the glass, try a new photo against a plain backdrop close to the final background color. Use a solid-color export for that background instead of relying on the cutout to work on every backdrop.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>How to save a cutout as a JPG with a white background</summary>
        <p className="mt-3">Choose White under the cutout, then select JPG in Download format and choose Download image. For another solid color, use Custom background color instead. JPG cannot store transparent pixels, so its option stays unavailable while Transparent is selected.</p>
        <p className="mt-3">Keep a transparent PNG too if you may need another background later. A white JPG has the white pixels baked in; converting it back to PNG does not recover the cutout.</p>
      </details>
    </ToolPageLayout>
  );
}
