'use client';

import React, { useCallback, useRef, useState } from 'react';
import { Upload, AlertCircle, X } from 'lucide-react';
import { validateImageFile, type DetectedFormat, MAX_FILE_BYTES } from '@/lib/image-engine';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  allowedFormats: DetectedFormat[];
  formatHint: string;
  maxFiles?: number;
  disabled?: boolean;
  onFilesAccepted: (files: File[]) => void;
}

export function DropZone({
  accept,
  multiple = true,
  allowedFormats,
  formatHint,
  maxFiles = 50,
  disabled = false,
  onFilesAccepted,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleFileList = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList || disabled) return;
      const raw = Array.from(fileList);
      if (raw.length === 0) return;

      const sliced = multiple ? raw.slice(0, maxFiles) : [raw[0]];
      const accepted: File[] = [];
      const foundErrors: string[] = [];

      if (multiple && raw.length > maxFiles) {
        foundErrors.push(`Only the first ${maxFiles} files were added in one batch.`);
      }

      for (const file of sliced) {
        const res = await validateImageFile(file, allowedFormats, MAX_FILE_BYTES);
        if (res.valid) {
          accepted.push(file);
        } else {
          foundErrors.push(`${file.name || 'File'}: ${res.error || 'Unsupported file.'}`);
        }
      }

      setErrors(foundErrors);
      if (accepted.length > 0) {
        onFilesAccepted(accepted);
      }
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    },
    [allowedFormats, disabled, maxFiles, multiple, onFilesAccepted]
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      void handleFileList(e.dataTransfer.files);
    },
    [handleFileList]
  );

  const onPaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      if (e.clipboardData?.files?.length) {
        e.preventDefault();
        void handleFileList(e.clipboardData.files);
      }
    },
    [handleFileList]
  );

  return (
    <div className="space-y-3" onPaste={onPaste}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={`Upload images (${formatHint})`}
        aria-disabled={disabled}
        className={`tool-dropzone ${isDragging ? 'is-drag' : ''} ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          data-testid="file-input"
          onChange={(e) => void handleFileList(e.target.files)}
        />
        <div className="flex flex-col items-center gap-3">
          <div className="tool-dropzone__icon">
            <Upload size={19} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-medium m-0" style={{ color: 'var(--ink)' }}>
              {multiple ? 'Drop images here or click to browse' : 'Drop an image here or click to browse'}
            </p>
            <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
              {formatHint} · Up to 100 MB per file · Processed locally
            </p>
          </div>
        </div>
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="tool-alert-error rounded-lg p-3.5 flex items-start justify-between gap-3 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle size={17} className="shrink-0 mt-0.5" aria-hidden="true" />
            <ul className="space-y-1 list-none m-0 p-0">
              {errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setErrors([])}
            aria-label="Dismiss error message"
            className="p-1 rounded hover:bg-black/5"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
