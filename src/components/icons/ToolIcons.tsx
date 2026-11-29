import React from 'react';
import {
  AppWindow,
  ArrowRightLeft,
  Combine,
  Crop,
  Eraser,
  FileImage,
  FileText,
  FoldVertical,
  Layers,
  MapPinOff,
  PenLine,
  Printer,
  Scaling,
  Smartphone,
  SquareUser,
  UnfoldVertical,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  'compress-image-to-kb': FoldVertical,
  'increase-image-size-in-kb': UnfoldVertical,
  'jpg-compressor': FileImage,
  'png-compressor': Layers,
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
