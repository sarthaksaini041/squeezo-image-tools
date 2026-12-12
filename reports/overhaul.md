# Squeezo overhaul and release checks

Local production export, December 12, 2026. The baseline is commit 547b2c0. No live site was updated. See [design system and 32-tool inventory](design-system.md), [processing measurements](performance.md) and [product research](research.md).

## What changed

- The homepage and directory already listed the same 30 distinct URLs. The 19-tool number described an older browser suite. The live site could not be checked. Both pages now use the same searchable directory, with 32 entries in seven groups. Primary navigation and footer labels use registry data.
- Search previously required every prefix to match. It missed two of the seven example tasks and returned only the kit for the signature request. The new index handles common wording, size and format aliases and single edits on longer words. Test cases cover the seven tasks and a typo. Search moved above application guidance. Favorites, recent tools and quick tasks are available without sign-in.
- Full articles and FAQs previously reached the mobile navigation client bundle on every page. Navigation now receives route and category only. Search indexing waits until someone types. The intermediate build added extra buttons and more HTML. The final build reuses the star graphic and avoids unnecessary initial sorting.
- Common settings, controls, states and results use shared styles. In-memory handoff supports nine destinations. History retains the original, the latest file and up to four intermediate versions. Older intermediates are discarded above 96 MiB. Closing or reloading the tab loses the files. Multi-file handoff is intentionally limited to the selected result.
- The converter adds batch output, reusable settings and responsive website images with HTML. The organizer merges, splits, extracts, rotates and reorders PDF pages with document protection checks. The application kit validates requirements, supports file naming and excludes failing results from ZIP downloads. Always check the current official notice.
- The offline pack is optional. Its allowlist includes the directory, eleven lightweight routes and their public resources. It excludes arbitrary queries and user files. The pack needs an initial connection and a secure origin or localhost.
- Existing URL paths remain. New tools join the sitemap, collection and related links through registry metadata. Test builds use a reserved domain for canonical checks. Never publish the test export. Configure the real origin and rebuild for production. The default build keeps advertising disabled. No ad placement or consent changes were made.

## Verification

The Chromium suite passed 29 route checks across five widths, background metadata and sitemap assertions, and 19 interactive workflows without console errors. A second suite exercised 11 editor, PDF and form cases. Focused browser tests covered the converter, PDF organizer, application ZIP, notice handoff, session history and discovery. Offline testing included a real JPG-to-WebP download and removal of the cache. The full suites ran before the last directory rendering optimization. The focused workflow suites and page checks ran again afterward. All 42 non-error pages have canonical URLs matching the sitemap. All 42 distinct internal paths resolve and 38 JSON-LD scripts parse successfully.

All eight original overhaul unit scripts passed, including 78 notice cases. After integrating main through 00725e6, all nine unit scripts passed, including the new directional search and print-planning checks. TypeScript and the production build passed. Webpack warned about a dynamic require in the existing face-api dependency.

The viewport sweep grew from 41 to 43 HTML index pages including the 404 page. At 320, 360, 375, 390, 430, 768, 1024, 1440 and 1920 CSS pixels, no page showed horizontal document overflow. Each had one H1, no uncaught browser errors and no initial ONNX or WASM requests. These checks do not detect every visual overlap.

## Homepage measurements

The sum of individually gzipped initial JavaScript responses changed from 143,321 to 120,000 bytes (16.3% smaller). CSS changed from 18,261 to 19,515 bytes. The JavaScript target of 100 KB is still unmet. Chromium's approximate initial JS heap reading changed from 4,140,227 to 4,507,284 bytes. See the separate processing report for whole-browser memory.

| Run | Profile | Performance | Accessibility | SEO | LCP ms | CLS |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| before | mobile | 94 | 100 | 100 | 1659 | 0 |
| before | desktop | 100 | 100 | 100 | 344 | 0 |
| after | mobile | 88 | 100 | 100 | 1805 | 0 |
| after | desktop | 100 | 100 | 100 | 363 | 0 |
| final | mobile | 98 | 100 | 100 | 1804 | 0 |
| final | desktop | 100 | 100 | 100 | 373 | 0 |

Each Lighthouse cell reflects a single local run on uncompressed HTTP with Chromium 156. The intermediate “after” run overlapped regression tests. The final run followed the directory optimization with the other suites stopped. Contention and server behavior affect the scores. No real-user speedup, accessibility conformance or mobile hardware performance is established.

## Repeat locally

Run in the repository with Node 24, npm and Chromium available. Override CHROME_PATH if needed.

```sh
npm ci
npm run test:unit
npm run lint
NEXT_PUBLIC_SITE_URL=https://squeezo.test npm run build
npm run test:e2e
python3 -m http.server 4321 --bind 127.0.0.1 --directory out
```

In another terminal run the following commands.

```sh
npm run test:workflows
npm run audit:pages
BASE_URL=http://127.0.0.1:4321 node scripts/benchmark-workflow.mjs
```

## Open checks

The network proxy blocked the live site and several research sources. No preview deployment, real-device tests, Safari, Firefox, Edge, screen-reader validation, ad policy review or exhaustive adverse-input matrix was completed. Live presets, search demand and third-party AI integrations still require independent verification. The existing AI service remains optional. The expansion prioritizes the shared converter, application files and PDF operations. OCR, scanner workflows, AI enhancement and the remaining speculative utilities were not added. Processing measurements cover JPEG to WebP, not every format or batch mix.
