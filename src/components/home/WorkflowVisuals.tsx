import React from 'react';

function CheckBadgeIcon() {
  return (
    <span className="brim-wf-check" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="12" height="12">
        <path
          d="m3.5 8.2 2.8 2.8 6.2-6.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function ExactKbVisual() {
  const steps = [
    { label: 'Magic bytes verified', meta: 'JPEG FF D8' },
    { label: 'MozJPEG quality search', meta: 'Q79 · 47.8 KB' },
    { label: 'Aspect ratio locked', meta: '1600 × 1200' },
    { label: 'Ready for download', meta: 'Single / ZIP' },
  ];

  return (
    <div className="brim-wf-card ui ui-brim-wf">
      <div className="brim-wf-head">
        <span className="brim-wf-title">Exact KB optimizer</span>
        <span className="brim-wf-tag">Target: 50 KB</span>
      </div>

      <div className="brim-wf-meter">
        <div className="brim-wf-meter__row">
          <span className="brim-wf-muted">Original 1.42 MB</span>
          <span className="brim-wf-strong">Output 47.8 KB (-96.6%)</span>
        </div>
        <div className="brim-wf-track" aria-hidden="true">
          <span className="brim-wf-fill" style={{ width: '95.6%' }} />
        </div>
      </div>

      <ul className="brim-wf-list">
        {steps.map((step) => (
          <li key={step.label} className="brim-wf-row">
            <span className="brim-wf-row__left">
              <CheckBadgeIcon />
              <span>{step.label}</span>
            </span>
            <span className="brim-wf-row__meta">{step.meta}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PngAlphaVisual() {
  const rules = [
    { name: 'Keep alpha channel', detail: 'Never convert to opaque JPG', enabled: true },
    { name: 'UPNG RGBA palette', detail: '128 colors with soft alpha edges', enabled: true },
    { name: 'Flatten background', detail: 'Only applied on JPG export', enabled: false },
  ];

  return (
    <div className="brim-wf-card ui ui-brim-wf">
      <div className="brim-wf-head">
        <span className="brim-wf-title">PNG transparency guard</span>
        <span className="brim-wf-tag">Alpha Kept</span>
      </div>

      <div className="brim-wf-alpha-bar">
        <div className="brim-wf-checker" aria-hidden="true">
          <svg viewBox="0 0 28 28" width="24" height="24">
            <rect x="3" y="3" width="14" height="14" rx="4" fill="#1f2de6" />
            <circle cx="18" cy="18" r="7" fill="#0b0c0e" fillOpacity="0.82" />
          </svg>
        </div>
        <div className="brim-wf-alpha-info">
          <span className="brim-wf-strong">32-bit RGBA preserved</span>
          <span className="brim-wf-muted">218 KB lossless → 69 KB indexed (-68%)</span>
        </div>
      </div>

      <ul className="brim-wf-list">
        {rules.map((rule) => (
          <li key={rule.name} className="brim-wf-row">
            <span className="brim-wf-row__stack">
              <span className="brim-wf-row__title">{rule.name}</span>
              <span className="brim-wf-row__sub">{rule.detail}</span>
            </span>
            <span
              className={`brim-wf-pill ${rule.enabled ? 'is-on' : 'is-off'}`}
            >
              {rule.enabled ? 'ON' : 'OFF'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PortalPresetVisual() {
  const presets = [
    { name: 'Passport Seva Digital', spec: '630 × 810 px · 300 DPI · 112.4 KB', status: 'Pass' },
    { name: 'IBPS / SBI Signature', spec: '140 × 60 px · 200 DPI · 15.2 KB', status: 'Pass' },
    { name: 'UPSC OTR / SSC Photo', spec: '350 × 350 px · 300 DPI · 42.6 KB', status: 'Pass' },
  ];

  return (
    <div className="brim-wf-card ui ui-brim-wf">
      <div className="brim-wf-head">
        <span className="brim-wf-title">Official portal presets</span>
        <span className="brim-wf-tag">JFIF DPI</span>
      </div>

      <ul className="brim-wf-list">
        {presets.map((preset) => (
          <li key={preset.name} className="brim-wf-preset">
            <span className="brim-wf-row__stack">
              <span className="brim-wf-row__title">{preset.name}</span>
              <span className="brim-wf-row__sub">{preset.spec}</span>
            </span>
            <span className="brim-wf-pill is-on">{preset.status}</span>
          </li>
        ))}
      </ul>

      <div className="brim-wf-foot">
        <span className="brim-wf-muted">Physical DPI stamped in JFIF APP0</span>
        <span className="brim-wf-strong">100% Rule Fit</span>
      </div>
    </div>
  );
}

export function ExifAuditVisual() {
  const segments = [
    { block: 'APP1 EXIF / GPS', detail: 'Location & lens serial', state: 'Stripped', kept: false },
    { block: 'APP1 XMP History', detail: 'Edit layers & software', state: 'Stripped', kept: false },
    { block: 'APP2 MPF / Tail', detail: 'Embedded previews', state: 'Stripped', kept: false },
    { block: 'APP2 ICC Profile', detail: 'Display P3 / sRGB color', state: 'Kept', kept: true },
  ];

  return (
    <div className="brim-wf-card ui ui-brim-wf">
      <div className="brim-wf-head">
        <span className="brim-wf-title">Metadata privacy audit</span>
        <span className="brim-wf-tag">0 tags left</span>
      </div>

      <ul className="brim-wf-list">
        {segments.map((seg) => (
          <li key={seg.block} className="brim-wf-row">
            <span className="brim-wf-row__stack">
              <span className="brim-wf-row__title">{seg.block}</span>
              <span className="brim-wf-row__sub">{seg.detail}</span>
            </span>
            <span className={`brim-wf-pill ${seg.kept ? 'is-neutral' : 'is-on'}`}>
              {seg.state}
            </span>
          </li>
        ))}
      </ul>

      <div className="brim-wf-foot">
        <span className="brim-wf-muted">Verified with binary exifr re-parse</span>
        <span className="brim-wf-strong">Lossless Strip</span>
      </div>
    </div>
  );
}
