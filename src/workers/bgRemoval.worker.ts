import type {
  BgRemovalExecutionBackend,
  BgRemovalModelKey,
} from '../store/useSheetStore';
import type { CropBounds } from '../utils/autoTrim';
import {
  detectWebGpuSupport,
  formatBiRefNetError,
  runBiRefNetCutout,
  type BiRefNetPhase,
} from '../utils/biRefNetEngine';

export type BgRemovalPhase = BiRefNetPhase;

export type BgRemovalWorkerRequest =
  | {
      type: 'probe';
    }
  | {
      type?: 'remove';
      jobId: string;
      imageBlob: Blob;
      modelKey: BgRemovalModelKey;
    };

export type BgRemovalWorkerResponse =
  | {
      type: 'backend';
      backend: BgRemovalExecutionBackend;
      webGpuSupported: boolean;
    }
  | {
      type: 'progress';
      jobId: string;
      progress: number;
      phase: BgRemovalPhase;
      backend?: BgRemovalExecutionBackend;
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
      backend: BgRemovalExecutionBackend;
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

// Immediately report hardware acceleration capability on worker boot
void detectWebGpuSupport().then((hasWebGpu) => {
  workerScope.postMessage({
    type: 'backend',
    backend: hasWebGpu ? 'webgpu' : 'wasm',
    webGpuSupported: hasWebGpu,
  });
});

workerScope.onmessage = async (event: MessageEvent<BgRemovalWorkerRequest>) => {
  const payload = event.data;

  if (payload.type === 'probe') {
    const hasWebGpu = await detectWebGpuSupport();
    workerScope.postMessage({
      type: 'backend',
      backend: hasWebGpu ? 'webgpu' : 'wasm',
      webGpuSupported: hasWebGpu,
    });
    return;
  }

  const { jobId, imageBlob, modelKey } = payload;

  try {
    workerScope.postMessage({
      type: 'progress',
      jobId,
      progress: 0,
      phase: 'processing',
    });

    const result = await runBiRefNetCutout(
      imageBlob,
      modelKey,
      (progress, phase) => {
        workerScope.postMessage({
          type: 'progress',
          jobId,
          progress,
          phase,
        });
      },
      (backend) => {
        workerScope.postMessage({
          type: 'backend',
          backend,
          webGpuSupported: backend === 'webgpu',
        });
      },
    );

    workerScope.postMessage({
      type: 'result',
      jobId,
      blob: result.blob,
      width: result.width,
      height: result.height,
      originalWidth: result.originalWidth,
      originalHeight: result.originalHeight,
      cropBounds: result.cropBounds,
      backend: result.backend,
    });
  } catch (error) {
    workerScope.postMessage({
      type: 'error',
      jobId,
      message: formatBiRefNetError(error),
    });
  }
};
