'use client';

import { useImageSession } from './SessionWorkspace';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Plus, AlertCircle, X } from 'lucide-react';
import { validateImageFile, MAX_FILE_BYTES } from '@/lib/image-engine/magic-bytes';
import type { DetectedFormat } from '@/lib/image-engine/types';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  compact?: boolean;
  allowedFormats: DetectedFormat[];
  formatHint: string;
  sizeHint?: string;
  maxFiles?: number;
  disabled?: boolean;
  onFilesAccepted: (files: File[], formats: DetectedFormat[]) => void;
}

export function DropZone({
  accept,
  multiple = true,
  compact = false,
  allowedFormats,
  formatHint,
  sizeHint = 'Up to 100 MB per file',
  maxFiles = 50,
  disabled = false,
  onFilesAccepted,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const validatingRef = useRef(false);
  const [isValidating, setIsValidating] = useState(false);
  const latest = useRef({ disabled, onFilesAccepted });
  useEffect(() => {
    latest.current = { disabled, onFilesAccepted };
  }, [disabled, onFilesAccepted]);
  const unavailable = disabled || isValidating;
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleFileList = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList?.length || latest.current.disabled || validatingRef.current) return;
      const limit = multiple ? maxFiles : 1;
      const files = Array.from({ length: Math.min(fileList.length, limit) }, (_, index) => fileList[index]);
      const foundErrors: string[] = [];
      if (multiple && fileList.length > maxFiles) {
        foundErrors.push(`Only the first ${maxFiles} files were added in one batch.`);
      }

      validatingRef.current = true;
      setIsValidating(true);
      // Clear the picker before awaiting validation so the same file can be selected again.
      if (inputRef.current) inputRef.current.value = '';

      try {
        const accepted: File[] = [];
        const formats: DetectedFormat[] = [];
        for (let offset = 0; offset < files.length; offset += 8) {
          const group = files.slice(offset, offset + 8);
          const results = await Promise.allSettled(
            group.map((file) => validateImageFile(file, allowedFormats, MAX_FILE_BYTES))
          );
          results.forEach((result, index) => {
            const validation = result.status === 'fulfilled' ? result.value : undefined;
            if (validation?.valid) {
              accepted.push(group[index]);
              formats.push(validation.format);
            } else {
              foundErrors.push(`${group[index].name || 'File'}: ${validation?.error || 'Could not read the file.'}`);
            }
          });
        }
        setErrors(foundErrors);
        if (accepted.length && !latest.current.disabled) latest.current.onFilesAccepted(accepted, formats);
      } finally {
        validatingRef.current = false;
        setIsValidating(false);
      }
    },
    [allowedFormats, maxFiles, multiple]
  );

  const workspace = useImageSession();
  useEffect(() => {
    if (workspace?.session && !unavailable) {
      const incoming = workspace.claim();
      if (incoming) void handleFileList([incoming]);
    }
  }, [workspace, unavailable, handleFileList]);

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
    <div className={compact ? "kb-compact-upload" : "space-y-3"} onPaste={onPaste}>
      <div
        className={compact ? undefined : `tool-dropzone ${isDragging ? 'is-drag' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!unavailable) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={unavailable}
          hidden
          data-testid="file-input"
          onChange={(event) => void handleFileList(event.target.files)}
        />
        {compact ? (
          <button
            type="button"
            className={`tool-btn tool-btn--secondary tool-btn--sm kb-add-images-button ${isDragging ? 'kb-add-images-drag' : ''}`}
            disabled={unavailable}
            onClick={() => inputRef.current?.click()}
          >
            <Plus size={16} aria-hidden="true" />
            {isValidating ? 'Checking files…' : 'Add images'}
          </button>
        ) : (
          <div className="tool-dropzone__content">
            <span className="tool-dropzone__icon"><Upload size={20} aria-hidden="true" /></span>
            <button
              type="button"
              className="tool-btn tool-btn--primary tool-dropzone__button"
              disabled={unavailable}
              aria-label={`Upload images (${formatHint})`}
              onClick={() => inputRef.current?.click()}
            >
              {isValidating ? 'Checking files…' : multiple ? 'Choose images' : 'Choose an image'}
            </button>
            <p className="tool-dropzone__hint">
              <span className="tool-dropzone__drag-hint">or drop or paste here · </span>
              {formatHint} · {sizeHint}
            </p>
          </div>
        )}
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="tool-alert-error rounded-lg p-3.5 flex items-start justify-between gap-3 text-sm"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertCircle size={17} className="shrink-0 mt-0.5" aria-hidden="true" />
            <ul className="space-y-1 list-none m-0 p-0">
              {errors.map((err, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">{err}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setErrors([])}
            aria-label="Dismiss error message"
            className="tool-icon-button shrink-0 rounded hover:bg-black/5"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
