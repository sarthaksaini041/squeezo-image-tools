import React from 'react';

export function PipelineDiagram() {
  return (
    <div
      className="brim-pipe ui ui-brim-pipe"
      aria-label="Local browser image processing pipeline: File API input, magic-byte validation, Web Worker codecs, and direct save with zero server upload."
    >
      {/* Desktop Horizontal Flow SVG (>= 1024px) */}
      <svg
        viewBox="0 0 1120 470"
        className="brim-pipe__svg brim-pipe__svg--wide"
        role="img"
        aria-label="Local browser image processing pipeline showing Local File input, Header Check, 1 to 3 Web Worker lanes, Direct Save, and zero-upload safety guarantees."
      >
        <rect x="1" y="1" width="1118" height="468" rx="14" fill="#ffffff" stroke="#d5dae2" strokeWidth="1.5" />

        {/* Header Strip */}
        <rect x="28" y="22" width="232" height="28" rx="6" fill="#eef1ff" stroke="#c5cdff" />
        <text x="144" y="40" textAnchor="middle" fill="#1622b8" fontFamily="var(--font-text)" fontSize="13" fontWeight="600">
          100% Client-Side Execution
        </text>
        <text x="1090" y="40" textAnchor="end" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12.5">
          Zero server upload · Local File API
        </text>

        {/* Top Progress Schematic */}
        <line x1="60" y1="74" x2="1060" y2="74" stroke="#dde2eb" strokeWidth="2" />
        <line x1="290" y1="74" x2="830" y2="74" stroke="#1f2de6" strokeWidth="2.5" />
        <circle cx="135" cy="74" r="6" fill="#ffffff" stroke="#0b0c0e" strokeWidth="2" />
        <circle cx="385" cy="74" r="6" fill="#ffffff" stroke="#0b0c0e" strokeWidth="2" />
        <circle cx="675" cy="74" r="8" fill="#1f2de6" />
        <circle cx="990" cy="74" r="6" fill="#0b0c0e" />

        {/* Stage 1: Local File */}
        <rect x="28" y="102" width="214" height="218" rx="10" fill="#f8f9fc" stroke="#d9dfe8" />
        <text x="46" y="130" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          01 · INPUT
        </text>
        <text x="46" y="160" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Local File
        </text>
        <text x="46" y="188" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          JPG, PNG, WebP, HEIC
        </text>
        <text x="46" y="210" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          read from device memory
        </text>
        <rect x="46" y="262" width="178" height="38" rx="7" fill="#ffffff" stroke="#e2e6ef" />
        <text x="135" y="286" textAnchor="middle" fill="#0b0c0e" fontFamily="var(--font-mono)" fontSize="12.5" fontWeight="500">
          File / Drop API
        </text>

        {/* Arrow 1 -> 2 */}
        <line x1="250" y1="211" x2="270" y2="211" stroke="#454c58" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M266 206l6 5-6 5" fill="none" stroke="#454c58" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        {/* Stage 2: Header Check */}
        <rect x="280" y="102" width="214" height="218" rx="10" fill="#f8f9fc" stroke="#d9dfe8" />
        <text x="298" y="130" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          02 · GUARD
        </text>
        <text x="298" y="160" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Header Check
        </text>
        <text x="298" y="188" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          Verify binary magic bytes
        </text>
        <text x="298" y="210" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          Enforce 50 MP memory cap
        </text>
        <rect x="298" y="262" width="178" height="38" rx="7" fill="#ffffff" stroke="#e2e6ef" />
        <text x="387" y="286" textAnchor="middle" fill="#0b0c0e" fontFamily="var(--font-mono)" fontSize="12.5" fontWeight="500">
          EXIF &amp; ICC Scan
        </text>

        {/* Arrow 2 -> 3 */}
        <line x1="502" y1="211" x2="522" y2="211" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" />
        <path d="M518 206l6 5-6 5" fill="none" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Stage 3: Worker Pool */}
        <rect x="532" y="102" width="304" height="218" rx="10" fill="#f7f9ff" stroke="#8592f5" strokeWidth="1.5" />
        <text x="550" y="130" fill="#1622b8" fontFamily="var(--font-mono)" fontSize="12" fontWeight="600">
          03 · WORKER POOL (1–3 LANES)
        </text>
        <text x="550" y="160" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Codecs &amp; Resampling
        </text>

        <rect x="550" y="178" width="268" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="562" y="202" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13" fontWeight="500">
          Linear-light Lanczos-3
        </text>
        <text x="806" y="202" textAnchor="end" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12">
          Resampler
        </text>

        <rect x="550" y="222" width="268" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="562" y="246" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13" fontWeight="500">
          MozJPEG &amp; libwebp
        </text>
        <text x="806" y="246" textAnchor="end" fill="#1622b8" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          Lazy WASM
        </text>

        <rect x="550" y="266" width="268" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="562" y="290" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13" fontWeight="500">
          UPNG &amp; Binary Stripper
        </text>
        <text x="806" y="290" textAnchor="end" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12">
          Lossless EXIF
        </text>

        {/* Arrow 3 -> 4 */}
        <line x1="844" y1="211" x2="866" y2="211" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" />
        <path d="M862 206l6 5-6 5" fill="none" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Stage 4: Direct Export */}
        <rect x="876" y="102" width="216" height="218" rx="10" fill="#f8faf9" stroke="#cfd8d4" />
        <text x="894" y="130" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          04 · EXPORT
        </text>
        <text x="894" y="160" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Direct Save
        </text>
        <text x="894" y="188" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          Single file or STORE ZIP
        </text>
        <text x="894" y="210" fill="#454c58" fontFamily="var(--font-text)" fontSize="13.5">
          Object URLs revoked
        </text>
        <rect x="894" y="262" width="180" height="38" rx="7" fill="#ecfdf5" stroke="#a7f3d0" />
        <text x="984" y="286" textAnchor="middle" fill="#065f46" fontFamily="var(--font-mono)" fontSize="12.5" fontWeight="600">
          0 KB Uploaded
        </text>

        {/* Bottom Verification Guarantees Bar */}
        <rect x="28" y="346" width="340" height="96" rx="10" fill="#f8f9fc" stroke="#dce1eb" />
        <text x="48" y="376" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          ISOLATED EXECUTION
        </text>
        <text x="48" y="404" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15.5" fontWeight="600">
          Zero remote queue or upload
        </text>
        <text x="48" y="426" fill="#454c58" fontFamily="var(--font-text)" fontSize="13">
          Large batches compress across Web Workers
        </text>

        <rect x="390" y="346" width="340" height="96" rx="10" fill="#f8f9fc" stroke="#dce1eb" />
        <text x="410" y="376" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          RESAMPLING &amp; ALPHA
        </text>
        <text x="410" y="404" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15.5" fontWeight="600">
          Linear-light Lanczos-3 filter
        </text>
        <text x="410" y="426" fill="#454c58" fontFamily="var(--font-text)" fontSize="13">
          Premultiplied alpha keeps PNG edges clean
        </text>

        <rect x="752" y="346" width="340" height="96" rx="10" fill="#f8f9fc" stroke="#dce1eb" />
        <text x="772" y="376" fill="#1622b8" fontFamily="var(--font-mono)" fontSize="12" fontWeight="600">
          METADATA HYGIENE
        </text>
        <text x="772" y="404" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15.5" fontWeight="600">
          Display P3 &amp; JFIF DPI intact
        </text>
        <text x="772" y="426" fill="#454c58" fontFamily="var(--font-text)" fontSize="13">
          GPS EXIF &amp; XMP stripped losslessly
        </text>
      </svg>

      {/* Tablet 2x2 Stage Flow SVG (640px - 1023px) */}
      <svg
        viewBox="0 0 704 540"
        className="brim-pipe__svg brim-pipe__svg--tablet"
        role="img"
        aria-label="Local browser image processing pipeline: 2 by 2 view from Local File and Header Check to Worker Pool codecs and Direct Save."
      >
        <rect x="1" y="1" width="702" height="538" rx="14" fill="#ffffff" stroke="#d5dae2" strokeWidth="1.5" />

        <rect x="22" y="20" width="218" height="28" rx="6" fill="#eef1ff" stroke="#c5cdff" />
        <text x="131" y="38" textAnchor="middle" fill="#1622b8" fontFamily="var(--font-text)" fontSize="13" fontWeight="600">
          100% Client-Side Pipeline
        </text>
        <text x="682" y="38" textAnchor="end" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12.5">
          Zero server upload · Local File API
        </text>

        {/* Row 1 Left: Stage 1 */}
        <rect x="22" y="68" width="314" height="196" rx="10" fill="#f8f9fc" stroke="#d9dfe8" />
        <text x="42" y="96" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          01 · INPUT
        </text>
        <text x="42" y="124" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Local File
        </text>
        <text x="42" y="152" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          JPG, PNG, WebP, HEIC decoded locally
        </text>
        <text x="42" y="176" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          Never leaves browser memory
        </text>
        <rect x="42" y="206" width="274" height="38" rx="7" fill="#ffffff" stroke="#e2e6ef" />
        <text x="179" y="230" textAnchor="middle" fill="#0b0c0e" fontFamily="var(--font-mono)" fontSize="13" fontWeight="500">
          File &amp; Dropzone API
        </text>

        {/* Arrow 1 -> 2 */}
        <line x1="342" y1="166" x2="362" y2="166" stroke="#454c58" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M358 161l6 5-6 5" fill="none" stroke="#454c58" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        {/* Row 1 Right: Stage 2 */}
        <rect x="368" y="68" width="314" height="196" rx="10" fill="#f8f9fc" stroke="#d9dfe8" />
        <text x="388" y="96" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          02 · GUARD
        </text>
        <text x="388" y="124" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Header &amp; Magic-Byte Check
        </text>
        <text x="388" y="152" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          Validate true format before decoding
        </text>
        <text x="388" y="176" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          Enforce 50 MP memory guard
        </text>
        <rect x="388" y="206" width="274" height="38" rx="7" fill="#ffffff" stroke="#e2e6ef" />
        <text x="525" y="230" textAnchor="middle" fill="#0b0c0e" fontFamily="var(--font-mono)" fontSize="13" fontWeight="500">
          EXIF &amp; Display P3 ICC Scan
        </text>

        {/* Connector row 1 -> row 2 */}
        <path d="M525 266 v12 H179 v10" fill="none" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M174 284l5 6 5-6" fill="none" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Row 2 Left: Stage 3 */}
        <rect x="22" y="294" width="314" height="222" rx="10" fill="#f7f9ff" stroke="#8592f5" strokeWidth="1.5" />
        <text x="42" y="322" fill="#1622b8" fontFamily="var(--font-mono)" fontSize="12" fontWeight="600">
          03 · WORKER POOL (1–3 LANES)
        </text>
        <text x="42" y="350" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Codecs &amp; Resampling
        </text>
        <rect x="42" y="368" width="274" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="54" y="392" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13.5" fontWeight="500">
          Linear-light Lanczos-3 Resampler
        </text>
        <rect x="42" y="414" width="274" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="54" y="438" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13.5" fontWeight="500">
          MozJPEG &amp; libwebp SIMD WASM
        </text>
        <rect x="42" y="460" width="274" height="38" rx="7" fill="#ffffff" stroke="#d5dcf5" />
        <text x="54" y="484" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="13.5" fontWeight="500">
          UPNG Palette + Lossless EXIF Strip
        </text>

        {/* Arrow 3 -> 4 */}
        <line x1="342" y1="405" x2="362" y2="405" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" />
        <path d="M358 400l6 5-6 5" fill="none" stroke="#1f2de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Row 2 Right: Stage 4 */}
        <rect x="368" y="294" width="314" height="222" rx="10" fill="#f8faf9" stroke="#cfd8d4" />
        <text x="388" y="322" fill="#454c58" fontFamily="var(--font-mono)" fontSize="12" fontWeight="500">
          04 · EXPORT
        </text>
        <text x="388" y="350" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="18" fontWeight="600">
          Direct Browser Save
        </text>
        <text x="388" y="382" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          Single file or STORE ZIP download
        </text>
        <text x="388" y="408" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          JFIF physical DPI &amp; color kept intact
        </text>
        <text x="388" y="434" fill="#454c58" fontFamily="var(--font-text)" fontSize="14">
          Temporary URLs revoked on cleanup
        </text>
        <rect x="388" y="458" width="274" height="40" rx="7" fill="#ecfdf5" stroke="#a7f3d0" />
        <text x="525" y="483" textAnchor="middle" fill="#065f46" fontFamily="var(--font-mono)" fontSize="13.5" fontWeight="600">
          0 KB Uploaded · Privacy Verified
        </text>
      </svg>

      {/* Mobile Compact Stacked Flow SVG (< 640px) */}
      <svg
        viewBox="0 0 342 424"
        className="brim-pipe__svg brim-pipe__svg--narrow"
        role="img"
        aria-label="Local browser image processing pipeline: Local File input, Header Check, Worker Pool codecs, and Direct Save with 0 KB uploaded."
      >
        <rect x="1" y="1" width="340" height="422" rx="12" fill="#ffffff" stroke="#d5dae2" strokeWidth="1.5" />

        <rect x="14" y="14" width="314" height="68" rx="8" fill="#f8f9fc" stroke="#dce1ea" />
        <text x="26" y="34" fill="#454c58" fontFamily="var(--font-mono)" fontSize="11">
          01 · INPUT
        </text>
        <text x="26" y="54" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15" fontWeight="600">
          Local File
        </text>
        <text x="26" y="72" fill="#454c58" fontFamily="var(--font-text)" fontSize="13">
          JPG, PNG, WebP, HEIC from device memory
        </text>

        <line x1="171" y1="84" x2="171" y2="98" stroke="#454c58" strokeWidth="1.6" />
        <path d="M167 94l4 5 4-5" fill="none" stroke="#454c58" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="14" y="102" width="314" height="68" rx="8" fill="#f8f9fc" stroke="#dce1ea" />
        <text x="26" y="122" fill="#454c58" fontFamily="var(--font-mono)" fontSize="11">
          02 · GUARD
        </text>
        <text x="26" y="142" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15" fontWeight="600">
          Header &amp; Magic-Byte Check
        </text>
        <text x="26" y="160" fill="#454c58" fontFamily="var(--font-text)" fontSize="13">
          50 MP memory guard + Display P3 ICC scan
        </text>

        <line x1="171" y1="172" x2="171" y2="186" stroke="#1f2de6" strokeWidth="1.8" />
        <path d="M167 182l4 5 4-5" fill="none" stroke="#1f2de6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="14" y="190" width="314" height="122" rx="8" fill="#f7f9ff" stroke="#8592f5" strokeWidth="1.5" />
        <text x="26" y="210" fill="#1622b8" fontFamily="var(--font-mono)" fontSize="11" fontWeight="600">
          03 · WORKER POOL (1–3 LANES)
        </text>
        <rect x="26" y="220" width="290" height="24" rx="5" fill="#ffffff" stroke="#d5dcf5" />
        <text x="36" y="236" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="12.5" fontWeight="500">
          Linear-light Lanczos-3 Resampler
        </text>
        <rect x="26" y="249" width="290" height="24" rx="5" fill="#ffffff" stroke="#d5dcf5" />
        <text x="36" y="265" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="12.5" fontWeight="500">
          MozJPEG &amp; libwebp SIMD WASM
        </text>
        <rect x="26" y="278" width="290" height="24" rx="5" fill="#ffffff" stroke="#d5dcf5" />
        <text x="36" y="294" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="12.5" fontWeight="500">
          UPNG Palette + Lossless EXIF Stripper
        </text>

        <line x1="171" y1="314" x2="171" y2="328" stroke="#1f2de6" strokeWidth="1.8" />
        <path d="M167 324l4 5 4-5" fill="none" stroke="#1f2de6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="14" y="332" width="314" height="74" rx="8" fill="#ecfdf5" stroke="#a7f3d0" />
        <text x="26" y="352" fill="#065f46" fontFamily="var(--font-mono)" fontSize="11" fontWeight="600">
          04 · EXPORT · 0 KB UPLOADED
        </text>
        <text x="26" y="374" fill="#0b0c0e" fontFamily="var(--font-text)" fontSize="15" fontWeight="600">
          Direct Browser Save
        </text>
        <text x="26" y="394" fill="#065f46" fontFamily="var(--font-text)" fontSize="13">
          Single download or ZIP · Object URLs revoked
        </text>
      </svg>
    </div>
  );
}
