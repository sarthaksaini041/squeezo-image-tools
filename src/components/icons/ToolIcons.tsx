import React from 'react';
import {
  AppWindow,
  Binary,
  Droplet,
  Grid2x2,
  Pipette,
  RotateCw,
  Stamp,
  SunMoon,
  ArrowRightLeft,
  Combine,
  Crop,
  Eraser,
  FileDown,
  FileImage,
  FileText,
  FoldVertical,
  Layers,
  MapPinOff,
  PenLine,
  Printer,
  ScanText,
  Scaling,
  ScanFace,
  Smartphone,
  PackageCheck,
  SquareUser,
  UnfoldVertical,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  'organize-pdf': FileText,
  'image-converter': ArrowRightLeft,
  'compress-image-to-kb': FoldVertical,
  'increase-image-size-in-kb': UnfoldVertical,
  'jpg-compressor': FileImage,
  'png-compressor': Layers,
  'compress-pdf-to-kb': FileDown,
  'form-notice-reader': ScanText,
  'image-resizer': Scaling,
  'crop-image': Crop,
  'remove-image-background': Eraser,
  'change-image-dpi': Printer,
  'jpg-to-webp': ArrowRightLeft,
  'webp-to-jpg': ArrowRightLeft,
  'png-to-jpg': ArrowRightLeft,
  'jpg-to-png': ArrowRightLeft,
  'heic-to-jpg': Smartphone,
  'image-to-pdf': FileText,
  'passport-photo-maker': SquareUser,
  'signature-resizer': PenLine,
  'photo-signature-joiner': Combine,
  'remove-image-metadata': MapPinOff,
  'favicon-generator': AppWindow,
  'add-watermark': Stamp,
  'rotate-image': RotateCw,
  'photo-filters': SunMoon,
  'blur-image': Droplet,
  'merge-images': Grid2x2,
  'color-picker': Pipette,
  'image-to-base64': Binary,
  'photo-checker': ScanFace,
  'application-kit': PackageCheck,
};

interface ToolIconProps {
  slug: string;
  size?: number;
  className?: string;
}

export function ToolIcon({ slug, size = 20, className }: ToolIconProps) {
  const Icon = ICONS[slug] ?? FileImage;
  return <Icon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
}
