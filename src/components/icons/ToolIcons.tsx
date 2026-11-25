import React from 'react';
import { ScanLine } from 'lucide-react';

interface ToolIconProps {
  slug: string;
  size?: number;
  className?: string;
}

export function ToolIcon({ slug, size = 24, className }: ToolIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    strokeWidth: 1.65,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className,
  };

  switch (slug) {
    case 'remove-image-background':
      return <ScanLine size={size} className={className} aria-hidden="true" />;
    case 'compress-image-to-kb':
      return (
        <svg {...common}>
          <rect x="4" y="8.5" width="16" height="7" rx="1.8" fill="#1f2de6" fillOpacity="0.12" stroke="currentColor" />
          <path d="M12 2.5v4.5m0 0-2.5-2.2M12 7l2.5-2.2" stroke="#1f2de6" />
          <path d="M12 21.5V17m0 0-2.5 2.2M12 17l2.5 2.2" stroke="#1f2de6" />
          <path d="M8.5 12h7" stroke="currentColor" />
        </svg>
      );

    case 'jpg-compressor':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="14" rx="2.5" stroke="currentColor" />
          <circle cx="8.5" cy="9.5" r="1.4" fill="#1f2de6" fillOpacity="0.2" stroke="#1f2de6" />
          <path d="m6.5 16 4-4 3 2.8 2.5-2.3 2.5 3.5" stroke="currentColor" />
          <path d="M16 2.5v5.5m0 0-2-2m2 2 2-2" stroke="#1f2de6" />
        </svg>
      );

    case 'png-compressor':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" />
          <rect x="7" y="7" width="3.5" height="3.5" fill="#1f2de6" fillOpacity="0.18" stroke="none" />
          <rect x="10.5" y="10.5" width="3.5" height="3.5" fill="#1f2de6" fillOpacity="0.18" stroke="none" />
          <rect x="7" y="14" width="3.5" height="3" fill="#1f2de6" fillOpacity="0.18" stroke="none" />
          <rect x="14" y="7" width="3" height="3.5" fill="#1f2de6" fillOpacity="0.18" stroke="none" />
          <path d="M17.5 14v3.5H14M17.5 17.5l-3.8-3.8" stroke="#1f2de6" />
        </svg>
      );

    case 'image-resizer':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke="currentColor" strokeDasharray="3 2.5" />
          <rect x="4" y="11" width="9" height="9" rx="1.6" fill="#1f2de6" fillOpacity="0.14" stroke="currentColor" />
          <path d="M18 6h-4m4 0v4m0-4-5.5 5.5" stroke="#1f2de6" />
        </svg>
      );

    case 'jpg-to-webp':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="8.5" height="12" rx="1.8" stroke="currentColor" />
          <path d="m4.8 14.8 2-2.2 1.8 1.6 1.5-1.4" stroke="currentColor" />
          <rect x="13" y="6" width="8" height="12" rx="1.8" fill="#1f2de6" fillOpacity="0.14" stroke="#1f2de6" />
          <path d="M9.5 12h6m0 0-2-2m2 2-2 2" stroke="#1f2de6" />
        </svg>
      );

    case 'webp-to-jpg':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="12" height="12" rx="2" stroke="currentColor" strokeDasharray="2.5 2" />
          <rect x="8.5" y="7.5" width="12" height="12" rx="2" fill="#1f2de6" fillOpacity="0.14" stroke="currentColor" />
          <circle cx="12.5" cy="11.5" r="1.2" fill="#1f2de6" stroke="none" />
          <path d="m10.5 17 2.8-2.8 2 1.8 1.8-1.6 1.7 2.6" stroke="#1f2de6" />
        </svg>
      );

    case 'heic-to-jpg':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="9" height="17" rx="2" stroke="currentColor" />
          <circle cx="8" cy="17.5" r="0.8" fill="currentColor" stroke="none" />
          <rect x="14" y="7.5" width="7" height="9" rx="1.6" fill="#1f2de6" fillOpacity="0.14" stroke="#1f2de6" />
          <path d="M10.5 12h6.5m0 0-1.8-1.8M17 12l-1.8 1.8" stroke="#1f2de6" />
        </svg>
      );

    case 'image-to-pdf':
      return (
        <svg {...common}>
          <path d="M6 3.5h8l4.5 4.5v12.5a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20.5v-15A1.5 1.5 0 0 1 6 3.5Z" stroke="currentColor" />
          <path d="M14 3.5V8h4.5" stroke="currentColor" />
          <rect x="7.5" y="10.5" width="9" height="4" rx="1" fill="#1f2de6" fillOpacity="0.14" stroke="#1f2de6" />
          <path d="M7.5 17.5h9" stroke="currentColor" />
        </svg>
      );

    case 'passport-photo-maker':
      return (
        <svg {...common}>
          <path d="M7 4H5a1.5 1.5 0 0 0-1.5 1.5V7m13.5-3h2A1.5 1.5 0 0 1 20.5 5.5V7M7 20H5a1.5 1.5 0 0 1-1.5-1.5V17m13.5 3h2a1.5 1.5 0 0 0 1.5-1.5V17" stroke="#1f2de6" />
          <circle cx="12" cy="9.5" r="2.8" fill="#1f2de6" fillOpacity="0.14" stroke="currentColor" />
          <path d="M7.5 18a4.5 4.5 0 0 1 9 0" stroke="currentColor" />
        </svg>
      );

    case 'signature-resizer':
      return (
        <svg {...common}>
          <path d="m14.8 4.2 5 5-8.5 8.5-4.5 1.1 1.1-4.5 6.9-10.1Z" fill="#1f2de6" fillOpacity="0.14" stroke="currentColor" />
          <path d="M4 20h16" stroke="#1f2de6" />
          <path d="M4.5 17c1.6-2 2.9 1 4.6-.5" stroke="#1f2de6" />
        </svg>
      );

    case 'remove-image-metadata':
      return (
        <svg {...common}>
          <path d="M12 3.2 19 6.2v5.4c0 4.6-2.9 8.1-7 9.4-4.1-1.3-7-4.8-7-9.4V6.2l7-3Z" fill="#1f2de6" fillOpacity="0.12" stroke="currentColor" />
          <path d="M12 8.2a2.4 2.4 0 0 0-2.4 2.4c0 1.9 2.4 4.4 2.4 4.4s2.4-2.5 2.4-4.4A2.4 2.4 0 0 0 12 8.2Z" stroke="#1f2de6" />
          <path d="m8.2 15.8 7.6-7.6" stroke="#1f2de6" />
        </svg>
      );

    case 'favicon-generator':
      return (
        <svg {...common}>
          <rect x="3.5" y="4" width="17" height="16" rx="2.5" stroke="currentColor" />
          <path d="M3.5 8.5h17" stroke="currentColor" />
          <rect x="6.5" y="11" width="4.5" height="4.5" rx="1" fill="#1f2de6" fillOpacity="0.22" stroke="#1f2de6" />
          <rect x="13" y="11" width="4.5" height="4.5" rx="1" stroke="currentColor" />
          <path d="M6.5 17.5h4.5" stroke="currentColor" />
        </svg>
      );

    default:
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" />
          <circle cx="9.5" cy="9.5" r="1.5" fill="#1f2de6" />
          <path d="m6 17 4-4 3 2.5 2.5-2.5 2.5 4" stroke="currentColor" />
        </svg>
      );
  }
}
