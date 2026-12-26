import type {
  BgRemovalExecutionBackend,
  BgRemovalModelKey,
} from '../store/useSheetStore';
import {
  runBiRefNetCutout,
  type BiRefNetCutoutResult,
  type BiRefNetPhase,
} from './biRefNetEngine';

export type DirectBgRemovalResult = BiRefNetCutoutResult;

/**
 * Main-thread fallback for BiRefNet local background removal.
 * Used automatically if the browser fails to spawn or crashes the Web Worker.
 */
export async function runBgRemovalDirect(
  imageBlob: Blob,
  modelKey: BgRemovalModelKey,
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
  onBackendDetected?: (backend: BgRemovalExecutionBackend) => void,
): Promise<DirectBgRemovalResult> {
  return runBiRefNetCutout(
    imageBlob,
    modelKey,
    onProgress,
    onBackendDetected,
  );
}
