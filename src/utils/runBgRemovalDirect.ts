import { removeBackground } from '@imgly/background-removal';
import { autoTrim, type CropBounds } from './autoTrim';
import { getAiModelPublicPath, installResilientAiFetch } from './resilientAiFetch';
import type { BgRemovalPhase } from '../workers/bgRemoval.worker';

export interface DirectBgRemovalResult {
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  cropBounds: CropBounds;
}

async function runModel(
  imageBlob: Blob,
  model: 'isnet_fp16' | 'isnet_quint8',
  onProgress?: (progress: number, phase: BgRemovalPhase) => void,
): Promise<Blob> {
  return removeBackground(imageBlob, {
    publicPath: getAiModelPublicPath(),
    model,
    device: 'cpu',
    proxyToWorker: false,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      const isDownloading = key.startsWith('fetch:');
      const phase: BgRemovalPhase = isDownloading
        ? 'downloading'
        : 'processing';
      const ratio = total > 0 ? Math.min(1, current / total) : 0;
      const percentage = isDownloading ? ratio * 100 : ratio * 95;
      onProgress?.(Math.max(0, Math.min(100, Math.round(percentage))), phase);
    },
  });
}

/**
 * Main-thread fallback for local AI background removal.
 * Used automatically if the browser fails to spawn or crashes the Web Worker
 * (e.g., stale PWA worker chunk after an update, strict CSP, or browser quirk).
 */
export async function runBgRemovalDirect(
  imageBlob: Blob,
  onProgress?: (progress: number, phase: BgRemovalPhase) => void,
): Promise<DirectBgRemovalResult> {
  installResilientAiFetch();
  onProgress?.(0, 'processing');

  let removedBlob: Blob;
  try {
    removedBlob = await runModel(imageBlob, 'isnet_fp16', onProgress);
  } catch {
    onProgress?.(5, 'downloading');
    removedBlob = await runModel(imageBlob, 'isnet_quint8', onProgress);
  }

  onProgress?.(95, 'processing');
  const trimmed = await autoTrim(removedBlob);
  onProgress?.(100, 'processing');

  return {
    blob: trimmed.blob,
    width: trimmed.width,
    height: trimmed.height,
    originalWidth: trimmed.originalWidth,
    originalHeight: trimmed.originalHeight,
    cropBounds: trimmed.cropBounds,
  };
}
