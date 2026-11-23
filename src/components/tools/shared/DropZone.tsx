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
        className={`tool-dropzone ${isDragging ? 'is-drag' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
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
          hidden
          data-testid="file-input"
          onChange={(event) => void handleFileList(event.target.files)}
        />
        <div className="tool-dropzone__content">
          <span className="tool-dropzone__icon"><Upload size={20} aria-hidden="true" /></span>
          <button
            type="button"
            className="tool-btn tool-btn--primary tool-dropzone__button"
            disabled={disabled}
            aria-label={`Upload images (${formatHint})`}
            onClick={() => inputRef.current?.click()}
          >
            {multiple ? 'Choose images' : 'Choose an image'}
          </button>
          <p className="tool-dropzone__hint">
            <span className="tool-dropzone__drag-hint">or drop here · </span>
            {formatHint} · Up to 100 MB per file
          </p>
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
            className="tool-icon-button rounded hover:bg-black/5"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
