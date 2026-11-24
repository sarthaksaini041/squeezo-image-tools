export type DetectedFormat =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'heic'
  | 'heif'
  | 'avif'
  | 'gif'
  | 'bmp'
  | 'svg'
  | 'unknown';

export type OutputFormat = 'jpeg' | 'png' | 'webp';
export type ResizeFitMode = 'contain' | 'cover' | 'stretch';

export interface ValidationResult {
  valid: boolean;
  format: DetectedFormat;
  mimeType: string;
  extension: string;
  error?: string;
}

export interface DecodedImageInfo {
  width: number;
  height: number;
  hasAlpha: boolean;
  bitmap: ImageBitmap;
}

export interface CompressKbOptions {
  targetMaxBytes: number;
  targetMinBytes?: number;
  outputFormat: 'auto' | OutputFormat;
  allowResize: boolean;
  allowAggressiveCompression?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  backgroundColor?: string;
  flattenTransparencyToJpeg?: boolean;
}

export interface CompressKbResult {
  blob: Blob;
  mimeType: string;
  format: OutputFormat;
  originalBytes: number;
  actualBytes: number;
  targetMaxBytes: number;
  targetMinBytes?: number;
  targetReached: boolean;
  qualityUsed: number;
  compressionKind: 'lossless' | 'lossy' | 'quantized' | 'passthrough';
  encoderUsed?: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  resized: boolean;
  preservedAlpha: boolean;
  previewOriginalBlob?: Blob;
  warning?: string;
}

export interface MetadataStripOptions {
  stripExifGps: boolean;
  stripXmp: boolean;
  stripIptc: boolean;
  stripComments: boolean;
  stripIcc?: boolean;
}

export interface MetadataSummary {
  format: DetectedFormat;
  width?: number;
  height?: number;
  hasGps: boolean;
  latitude?: number;
  longitude?: number;
  altitude?: number;
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  dateTaken?: string;
  software?: string;
  orientation?: number;
  hasExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasComments?: boolean;
  hasIcc?: boolean;
  iccProfileName?: string;
  hasTrailingData?: boolean;
  tagCount: number;
  previewTags: Array<{ key: string; value: string }>;
}

export interface BatchItemResult {
  id: string;
  originalFile: File;
  outputBlob?: Blob;
  previewOriginalBlob?: Blob;
  outputFilename?: string;
  originalBytes: number;
  outputBytes?: number;
  originalWidth?: number;
  originalHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  meta?: Record<string, string | number | boolean | undefined>;
  status: 'queued' | 'processing' | 'done' | 'error' | 'cancelled' | 'stale';
  error?: string;
}
