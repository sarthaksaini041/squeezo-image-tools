'use client';

import React, { useRef } from 'react';
import { Camera, ImagePlus, type LucideIcon } from 'lucide-react';

interface PickFileButtonProps {
  /** accept string for the file picker. */
  accept: string;
  /** Opens the phone camera (front camera for selfies, back for paper) instead of the gallery. */
  capture?: 'user' | 'environment';
  multiple?: boolean;
  label: string;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  /** Small button for tight rows. */
  compact?: boolean;
  icon?: LucideIcon;
  onFiles: (files: File[]) => void;
  testId?: string;
}

/** A big button that opens the file picker or camera. Validation happens when the file is read. */
export function PickFileButton({ accept, capture, multiple, label, variant = 'secondary', disabled, compact, icon: Icon, onFiles, testId }: PickFileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        {...(capture ? { capture } : {})}
        data-testid={testId}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      <button
        type="button"
        className={`tool-btn ${variant === 'primary' ? 'tool-btn--primary' : 'tool-btn--secondary'}${compact ? ' tool-btn--sm' : ''}`}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {Icon ? <Icon size={14} aria-hidden="true" /> : capture ? <Camera size={18} aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />}
        {label}
      </button>
    </>
  );
}
