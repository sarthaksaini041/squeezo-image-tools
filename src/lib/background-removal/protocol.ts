export const MASK_SIZE = 320;

export type Quality = 'standard' | 'high';
export type AlphaMask = { bytes: Uint8ClampedArray; width: number; height: number };
export type MaskResult = { mask: AlphaMask; width: number; height: number; quality: Quality };
export type WorkerRequest = { file: File; quality: Quality };
export type WorkerResponse =
  | { type: 'status'; message: string }
  | ({ type: 'result' } & MaskResult)
  | { type: 'error'; message: string; restartWorker?: boolean };
