import { removeBackground } from '@imgly/background-removal';
import { autoTrim, type CropBounds } from '../utils/autoTrim';
import {
  getAiModelPublicPath,
  installResilientAiFetch,
} from '../utils/resilientAiFetch';

// Patch worker fetch immediately for verified CacheStorage, concurrency throttling,
// automatic retries, and same-origin / CDN multi-origin fallback.
installResilientAiFetch();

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

async function runModelInference(
  jobId: string,
  imageBlob: Blob,
  model: 'isnet_fp16' | 'isnet_quint8',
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

      // Reserve 95% -> 100% of the processing phase for autoTrim.
      const percentage = isDownloading ? ratio * 100 : ratio * 95;
      emitProgress(jobId, percentage, phase);
    },
  });
}

function formatFriendlyError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Error desconocido al recortar el fondo.';

  if (
    typeof navigator !== 'undefined' &&
    navigator.onLine === false &&
    /fetch|network|download|recurso|resource/i.test(raw)
  ) {
    return 'Sin conexión a internet para descargar el modelo IA por primera vez. Conéctate una vez para guardarlo en este equipo y luego funcionará 100% offline.';
  }

  if (/failed to fetch|networkerror|load failed|abort/i.test(raw)) {
    return 'No se pudo descargar el modelo IA por una interrupción de red. Verifica tu conexión e inténtalo nuevamente (el progreso ya descargado queda guardado).';
  }

  return raw;
}

workerScope.onmessage = async (event: MessageEvent<BgRemovalWorkerRequest>) => {
  const { jobId, imageBlob } = event.data;

  try {
    emitProgress(jobId, 0, 'processing');

    let removedBlob: Blob;
    try {
      removedBlob = await runModelInference(jobId, imageBlob, 'isnet_fp16');
    } catch {
      // Automatic lightweight fallback (44 MB quantized IS-Net) for slower networks or low-RAM devices.
      emitProgress(jobId, 5, 'downloading');
      removedBlob = await runModelInference(jobId, imageBlob, 'isnet_quint8');
    }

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
    workerScope.postMessage({
      type: 'error',
      jobId,
      message: formatFriendlyError(error),
    });
  }
};
