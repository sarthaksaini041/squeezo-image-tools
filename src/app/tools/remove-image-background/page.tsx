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
          <li>To check an existing PNG, select Keep existing transparency <strong>before</strong> adding the file. Otherwise automatic removal can change the very pixels you want to check. To practice without a file, select that option and choose Try a sample.</li>
          <li>Choose Transparent and PNG, then Check transparency. The counts describe the full PNG at the export size, including any edits. If every pixel is opaque, no background can show through. Partially transparent pixels let some of it through, as on soft edges.</li>
          <li>In Cutout, switch Preview display between Dark and Light. If a checkerboard stays exactly the same in both views, it may be painted into the image. Check that spot in Grayscale mask: white is opaque, black is transparent, and gray is partly transparent. The preview setting does not change your download.</li>
          <li>Compare a suspect gap with Original. If the mask is white where background should show through, use Erase under Refine edges; if part of the subject is black, use Restore. Use Undo brush stroke if you remove too much.</li>
          <li>Keep the download background set to Transparent and save as PNG. A PNG can also contain a solid background, so its file extension alone is not proof. In your destination editor, place it over a contrasting shape: the shape should show through the cutout.</li>
        </ol>
        <p className="mt-3">To inspect the same mask in another editor, choose Download mask PNG in the grayscale view. This separate, opaque grayscale PNG records the final opacity, including brush edits. Match the export size in your editor so it lines up.</p>
        <p className="mt-3">If you need a smaller file, try the <Link className="link" href="/tools/png-compressor/">PNG compressor</Link> and check the result on the same contrasting background.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>How do I erase a thin line in a PNG without cropping?</summary>
        <ol className="tool-steps mt-3">
          <li>Select Keep existing transparency before adding your PNG. To practice, choose Try a sample instead. Open Refine edges, then Place a brush spot by coordinates.</li>
          <li>On the sample, enter X 250 and Y 200, choose Set as line start, then change only X to 190. Both ends count: the box spans 61 × 1 export pixels. For a vertical line, change only Y. Check the displayed dimensions because a large original can be scaled down for export.</li>
          <li>Choose Clear inside box to make just that strip transparent. Clear outside box does the opposite. Use Undo if needed, then choose Transparent, PNG and Download image to keep the full export frame.</li>
        </ol>
        <p className="mt-3">Clearing leaves a gap, not a repair. To cut away a border and make the canvas smaller, use <Link className="link" href="/tools/crop-image/">Crop Image</Link> instead.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>Why does my trimmed PNG still have empty space?</summary>
        <p className="mt-3">Choose Transparent, open Trim transparent margins, then choose Download trimmed PNG. To try it, select Keep existing transparency before Try a sample. The sample trims from 432 × 400 to 310 × 332 pixels. Download image and the masks keep the full frame, so use those together if you need layers to line up.</p>
        <p className="mt-3">Trimming removes only completely transparent outer rows and columns. Even one faint pixel can hold an edge in place. Check the margins on Dark and Light, then use Erase under Refine edges to remove stray marks. Leave shadows and fine hair you want to keep. Empty corners around a curved subject are normal, and the square downloads add padding on purpose.</p>
      </details>
      <details className="tool-seo-section mt-6">
        <summary>Why does my cutout have a white or colored outline?</summary>
        <p className="mt-3">A fine white rim on dark backgrounds can come from the color of the edge pixels, even when the shape is right. For example, a strand of hair photographed against a white wall can pick up some of that white.</p>
        <p className="mt-3">Choose Transparent and switch Preview display between Dark, Light and Grayscale mask. If the mask extends beyond the subject, use Erase under Refine edges to remove the extra area. If the mask already follows the hair, erasing more can make it thinner without fixing the tint. Try a <a className="link" href="https://helpx.adobe.com/photoshop/desktop/make-selections/refine-modify-selections/fringe-pixels-around-a-selection.html">Defringe or Color Decontaminate</a> tool in Photoshop on a copy instead. Compare it with the original so you don’t lose a real highlight.</p>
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
