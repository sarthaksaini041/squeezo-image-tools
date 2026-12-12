# Squeezo design system and tool audit

Squeezo has 32 tool entries in seven groups. Start with the job a visitor needs to complete, give them the shortest safe way to select files, then make the result verifiable. A video, tutorial or account should never be a prerequisite.

This is a review of the current local implementation. The checks in the inventory are acceptance criteria for future changes. For executed tests, use the regression and performance reports. This review does not certify WCAG compliance, portal acceptance or production behavior.

## Structure and navigation

- Keep tool metadata in `src/data/tools.ts` or import a typed definition there. Use the registry route for links. The filters and color picker have slugs that differ from their URL segments. Preserve existing URLs, including the individual KB preset pages.
- The local baseline showed 30 distinct cards on both the homepage and the directory. There was no local evidence of the suspected 19 versus 30 discrepancy. Separate directory renderers did give users different discovery controls. Both routes now use `HeroToolDirectory` and `Directory`. The server passes a subset of registry fields so client search can run without bundling all FAQ and article text.
- Search accepts tasks and formats. It previously required every non-filler word to match a prefix. “Make my photo less than 50 KB” returned nothing. The new ranker normalizes size phrases, handles longer-word typos and favors the relevant tool. Keep numerical matches precise. Test both “reduce a PDF to 200 KB” and “resize a signature for an exam” when changing ranking.
- A `ToolCard` is one link. Place its favorite toggle beside it as a separate button with an accessible name and pressed state. Favorites and up to four recent tool identifiers use local storage. Search and filtering must still work when storage is blocked.
- Use `ToolPageLayout` for tool pages. It provides the header, breadcrumb, main heading and introduction, workspace, supporting article, related links, structured data and footer. Keep ads outside editing and file controls. Keep one H1. Use H2 for distinct tasks and article sections.
- Use `ToolIcon` for registry icons and Lucide for controls. Decorative icons are hidden from assistive technology. Name icon-only actions by purpose and include the affected item when actions repeat.

## Tokens and components

Edit shared tokens and control rules in `src/app/globals.css`. Directory overrides live in `src/app/directory.css`. The history dialog and PDF organizer use scoped modules. Specialized layouts still have some literal colors and dimensions. Reuse a matching token before introducing another value.

| Decision | Implementation |
| --- | --- |
| Type | Local Reddit Sans, system fallbacks, 1rem body, 0.875rem supporting text, 1.375rem heading token. Use monospace for code and tabular numbers for changing measurements. |
| Color | White canvas, neutral surfaces, dark ink and primary actions, yellow selected states, blue focus. Pair warning, error and success colors with explanatory text. |
| Spacing | `--s-1` through `--s-8` use 4, 8, 12, 16, 24, 32, 48 and 64 px. Use 8, 12 or 16 px corners and a 10 px button radius. |
| Width | Shared maximum 1,200 px with 16–40 px fluid gutters. Keep long explanations near 68 characters per line. Allow input groups and filenames to wrap. |
| Touch | Standard buttons are 44 px high, XL 52 px. Compact buttons grow from 36 to 44 px on coarse pointers. Support pointer, keyboard and touch independently. |
| Responsive behavior | At 760 px and below the mobile bar reserves safe-area space and the directory uses compact rows. At 540 px and below the settings summary puts its value on a second line. Individual editors also use layout-specific breakpoints. |
| Motion and focus | Use the shared 180 ms transition where useful. Reduced-motion mode shortens animations. Keep a visible focus outline and space for focus scrolling around the header and mobile bar. |

### Selecting controls

1. Import `Button`, `Checkbox` and `Select` from `src/components/ui`. Use a primary button for the next action, secondary for alternatives and ghost for low-emphasis actions. Give navigation a real href. Associate each native field with a label. Use `aria-invalid` and a specific error for invalid input.
2. Place required choices on the main surface. Wrap optional choices in `ToolSettings` and pass the current selection as its value. This native disclosure already covers JPG/WebP quality, transparency fills and converter recipes. Keep blocking warnings outside a collapsed disclosure.
3. Use `DropZone` for supported image inputs. Specify accepted formats, single or multiple selection, format hint and any tighter limits. Native selection, dropping, focused paste and session handoff share validation. Default batch selection is 50 files, validated in groups of eight. Report rejected files individually. PDF and multipart form tools have dedicated inputs.
4. Use `BatchQueue` for independent results. Expose processing, cancellation, failures and measured bytes. Offer individual downloads even when a ZIP is available. Explain exclusions and keep over-limit results distinguishable. Use `CompareSlider` for before/after quality and `ImageEditorShell` for spatial editing. Revoke preview URLs when replacing or unmounting.
5. Use `ContinueEditing` to pass a single compatible result. Add a destination in `src/data/session-destinations.ts` only after checking JPG, PNG and WebP input, validation and keyboard access. The destination claims the file once. It must support removing the file and clearing history.

## Workflows and boundaries

**Photo editing.** Remove a background, continue to crop, resize and compress, then download. The destination list includes these four tools plus conversion, rotation, photo filters, watermark and blur. Where supported, a PNG intermediate avoids another lossy encode. The handoff sends one output, so download any other batch results before leaving. The history dialog previews, downloads, undoes and redoes saved versions. Opening one replaces the current inputs and settings. A new branch after undo discards later versions.

**Memory and privacy.** A pending handoff expires after 30 seconds. History keeps up to six versions and evicts older intermediates above 96 MiB. Original and current files are retained even if that pair exceeds this threshold. Decoded bitmaps use additional memory. A reload loses the workflow. The optional offline pack caches a build-time list of site files. Test offline behavior separately from saving local preferences. Large models and specialist decoders may require a connection.

**Web assets.** Choose conversion format, quality and maximum width. Save a settings recipe if desired, then export individual images, a batch ZIP or responsive variants with HTML. Reusable converter settings do not represent an arbitrary replayable cross-tool sequence.

**Forms.** Read a notice, compare the extracted rules to the current official notice, check a photo and assemble the kit. A user can set portable output names. The final checklist shows which entries pass and which remain for review. The ZIP can be partial. The remote AI option, if configured and chosen, sends notice content to a service. Keep personal application files out of that input.

**Documents.** Combine photos with Image to PDF, organize existing PDFs with the organizer, and check legibility after reducing file size. These tools have separate file inputs. Keep source documents, particularly when signatures, forms, links or tagged reading order matter.

## Individual tool review

Each row uses the route segment under `/tools/`. It identifies the key interaction and a concrete check or constraint. Most existing tools gained shared changes. The converter and organizer are new.

| Route | Interaction and check |
| --- | --- |
| compress-image-to-kb | Show the exact byte threshold and output. A detailed image can remain above target. Check strict decimal KB separately from binary KB. |
| increase-image-size-in-kb | Check minimum bytes after padding. A pre-existing JPG can retain its metadata. |
| jpg-compressor | Compare image quality and actual file savings. Keep the original if smaller. |
| png-compressor | Check strict lossless pixel and metadata preservation separately from palette reduction. Verify transparency. |
| image-resizer | Select files before tuning dimensions. Test locked proportions with mixed aspect ratios, fit, fill and stretch. |
| crop-image | Check keyboard movement, aspect lock, rotation and exact export dimensions. Continue with a lossless intermediate. |
| change-image-dpi | Inspect both density axes and confirm unchanged pixel dimensions. DPI alone cannot supply missing detail. |
| rotate-image | Verify orientation and corner fill after straightening. A new measurement can replace previous transformations. |
| merge-images | Check ordering, spacing and output dimensions in horizontal, vertical and grid layouts. |
| image-converter | Check mixed inputs, duplicate filenames, responsive widths and transparency. Still outputs omit animation, EXIF and original profiles. |
| heic-to-jpg | Check orientation and fallback decoding. Keep the original for unsupported capture features. |
| png-to-jpg | Confirm the chosen matte replaces transparency and the collapsed settings show the fill. |
| jpg-to-png | Verify dimensions and warn about larger files. PNG cannot recover detail lost during JPEG encoding. |
| webp-to-jpg | Verify the first frame and background. The output cannot preserve animation. |
| jpg-to-webp | Compare bytes and detail at the chosen quality. Check the warning if the result grows. |
| remove-image-background | Check edge correction, transparent pixels and standard-mode fallback when the optional large model is unavailable. |
| add-watermark | Inspect placement and opacity on portrait and landscape images in the same batch. |
| black-and-white-photo | Compare tonal effects with binary thresholding. Inspect faint writing before exporting. |
| blur-image | Check coverage and export at full size. Blur and pixelation do not guarantee permanent redaction. |
| compress-pdf-to-kb | Verify pages, result size and legibility. Redrawing pages can remove searchable text and invalidate signatures. |
| image-to-pdf | Check page order, rotation, mixed input formats and skipped invalid files before download. |
| organize-pdf | Verify reordered and rotated pages, extraction and split ZIP. The organizer rejects detected signatures, forms, encryption and some annotations. Links are dropped and bookmarks or accessibility tags can be lost. |
| application-kit | Check rule conflicts, incomplete dimensions, duplicate names and the exact list of files included in a partial ZIP. |
| form-notice-reader | Confirm ambiguous or missing numbers manually. Check behavior without a configured AI endpoint. |
| photo-checker | Verify dimensions and file size separately from estimated facial landmarks. A pass cannot guarantee acceptance. |
| passport-photo-maker | Compare digital export and print-sheet dimensions against the selected authority’s requirements. Check permitted edits. |
| signature-resizer | Recheck the applicable year, source and byte boundaries. Inspect faint strokes after cleanup. |
| photo-signature-joiner | Verify placement, white separation and final byte range. Trim excess margins first. |
| remove-image-metadata | Inspect GPS and camera tags after export. Visible identifying details remain in the picture. |
| favicon-generator | Validate the ICO, image dimensions, manifest paths and installation snippets for subdirectories. |
| image-color-picker | Check the sampled pixel and copied HEX, RGB and HSL values at different preview scales. |
| image-to-base64 | Round-trip bytes and reject malformed or oversized input. Allow for the encoding and data URI overhead. |

## Release checks

Check tab order from the skip link through each workspace, keyboard activation and dismissal of dialogs, focus after closing, visible errors at 200% zoom, reduced motion, forced colors and safe areas. Inspect widths of 320, 360, 375, 390, 430, 768, 1,024, 1,440 and 1,920 px. Use real touch and assistive technology in addition to browser automation. Compare actual decoded files with their inputs and displayed measurements. A successful download or a clean overflow scan alone cannot establish correctness.
