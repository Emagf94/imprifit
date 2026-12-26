import { removeBackground } from '@imgly/background-removal';
import { autoTrim, type CropBounds } from '../utils/autoTrim';

export type BgRemovalPhase = 'downloading' | 'processing';

export interface BgRemovalWorkerRequest {
  jobId: string;
  imageBlob: Blob;
}

export type BgRemovalWorkerResponse =
  | {
      type: 'progress';
      jobId: string;
      progress: number;
      phase: BgRemovalPhase;
    }
  | {
      type: 'result';
      jobId: string;
      blob: Blob;
      width: number;
      height: number;
      originalWidth: number;
      originalHeight: number;
      cropBounds: CropBounds;
    }
  | {
      type: 'error';
      jobId: string;
      message: string;
    };

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<BgRemovalWorkerRequest>) => void) | null;
  postMessage: (message: BgRemovalWorkerResponse) => void;
}

const workerScope = self as unknown as WorkerGlobalScopeLike;

function emitProgress(
  jobId: string,
  progress: number,
  phase: BgRemovalPhase,
): void {
  workerScope.postMessage({
    type: 'progress',
    jobId,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    phase,
  });
}

workerScope.onmessage = async (event: MessageEvent<BgRemovalWorkerRequest>) => {
  const { jobId, imageBlob } = event.data;

  try {
    emitProgress(jobId, 0, 'processing');

    const removedBlob = await removeBackground(imageBlob, {
      model: 'isnet_fp16',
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
        const ratio = total > 0 ? current / total : 0;

        // Reserve 95% -> 100% of the processing phase for autoTrim.
        const percentage = isDownloading ? ratio * 100 : ratio * 95;
        emitProgress(jobId, percentage, phase);
      },
    });

    emitProgress(jobId, 95, 'processing');
    const trimmed = await autoTrim(removedBlob);
    emitProgress(jobId, 100, 'processing');

    workerScope.postMessage({
      type: 'result',
      jobId,
      blob: trimmed.blob,
      width: trimmed.width,
      height: trimmed.height,
      originalWidth: trimmed.originalWidth,
      originalHeight: trimmed.originalHeight,
      cropBounds: trimmed.cropBounds,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error desconocido al recortar el fondo.';

    workerScope.postMessage({
      type: 'error',
      jobId,
      message,
    });
  }
};
