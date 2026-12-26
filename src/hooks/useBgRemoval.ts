import { useCallback, useSyncExternalStore } from 'react';
import { useSheetStore } from '../store/useSheetStore';
import { calculateEffectiveDpi } from '../utils/units';
import type {
  BgRemovalPhase,
  BgRemovalWorkerRequest,
  BgRemovalWorkerResponse,
} from '../workers/bgRemoval.worker';

interface BgRemovalJob {
  jobId: string;
  designId: string;
}

interface BgRemovalSnapshot {
  isProcessing: boolean;
  activeDesignId: string | null;
  progress: number;
  phase: BgRemovalPhase | null;
  queuedDesignIds: string[];
  error: string | null;
}

export interface UseBgRemovalReturn extends BgRemovalSnapshot {
  removeBackgroundForDesign: (designId: string) => void;
  removeBackgroundForDesigns: (designIds: string[]) => void;
  clearError: () => void;
}

const MIN_TRIMMED_SIZE_CM = 0.5;

/**
 * Reads a design's image Blob reliably, falling back to an HTMLImageElement +
 * Canvas rasterization if `fetch(src)` fails on any browser/PWA edge case.
 */
async function readDesignBlobResilient(src: string): Promise<Blob> {
  try {
    const response = await fetch(src);
    if (response.ok) {
      const blob = await response.blob();
      if (blob.size > 0) return blob;
    }
  } catch {
    // Fall through to canvas fallback below
  }

  return new Promise<Blob>((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth);
      canvas.height = Math.max(1, img.naturalHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('No se pudo inicializar el canvas para leer la imagen.'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new Error('No se pudo leer la imagen para quitar el fondo.'));
        }
      }, 'image/png');
    };
    img.onerror = () => {
      reject(new Error('No se pudo cargar la imagen seleccionada.'));
    };
    img.src = src;
  });
}

/**
 * Module-level singleton controller so only one ONNX/WASM worker and one
 * image-processing job run at a time across the entire application,
 * preventing RAM spikes.
 */
class BgRemovalQueueController {
  private worker: Worker | null = null;
  private queue: BgRemovalJob[] = [];
  private activeJob: BgRemovalJob | null = null;
  private listeners = new Set<() => void>();

  private snapshot: BgRemovalSnapshot = {
    isProcessing: false,
    activeDesignId: null,
    progress: 0,
    phase: null,
    queuedDesignIds: [],
    error: null,
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): BgRemovalSnapshot => this.snapshot;

  enqueue = (designId: string): void => {
    const store = useSheetStore.getState();
    const design = store.designs.find((item) => item.id === designId);
    if (!design) return;

    const alreadyActive = this.activeJob?.designId === designId;
    const alreadyQueued = this.queue.some((job) => job.designId === designId);
    if (alreadyActive || alreadyQueued) return;

    const jobId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `bg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    this.queue.push({ jobId, designId });
    store.updateDesign(designId, { isProcessingBg: true });

    this.updateSnapshot({
      queuedDesignIds: this.queue.map((job) => job.designId),
      error: null,
    });

    void this.processNext();
  };

  clearError = (): void => {
    if (this.snapshot.error !== null) {
      this.updateSnapshot({ error: null });
    }
  };

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/bgRemoval.worker.ts', import.meta.url),
        { type: 'module' },
      );
      this.worker.onmessage = this.handleWorkerMessage;
      this.worker.onerror = this.handleWorkerError;
    }
    return this.worker;
  }

  private async processNext(): Promise<void> {
    if (this.activeJob || this.queue.length === 0) return;

    const nextJob = this.queue.shift()!;
    const store = useSheetStore.getState();
    const design = store.designs.find((item) => item.id === nextJob.designId);

    if (!design) {
      this.updateSnapshot({
        queuedDesignIds: this.queue.map((job) => job.designId),
      });
      void this.processNext();
      return;
    }

    this.activeJob = nextJob;
    this.updateSnapshot({
      isProcessing: true,
      activeDesignId: nextJob.designId,
      progress: 0,
      phase: 'processing',
      queuedDesignIds: this.queue.map((job) => job.designId),
    });

    try {
      const imageBlob = await readDesignBlobResilient(design.src);
      const worker = this.ensureWorker();
      const payload: BgRemovalWorkerRequest = {
        jobId: nextJob.jobId,
        imageBlob,
      };
      worker.postMessage(payload);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudo iniciar el recorte de fondo.';
      this.failActiveJob(message);
    }
  }

  private handleWorkerMessage = (
    event: MessageEvent<BgRemovalWorkerResponse>,
  ): void => {
    const message = event.data;
    if (!this.activeJob || message.jobId !== this.activeJob.jobId) return;

    if (message.type === 'progress') {
      this.updateSnapshot({
        progress: message.progress,
        phase: message.phase,
      });
      return;
    }

    if (message.type === 'error') {
      this.failActiveJob(message.message);
      return;
    }

    if (message.type === 'result') {
      const { designId } = this.activeJob;
      const store = useSheetStore.getState();
      const currentDesign = store.designs.find((item) => item.id === designId);

      if (currentDesign) {
        const nextSrc = URL.createObjectURL(message.blob);
        const originalSrc = currentDesign.originalSrc ?? currentDesign.src;

        // Revoke previous processed blob URL if re-processing to avoid leaks.
        if (
          currentDesign.bgRemoved &&
          currentDesign.src !== originalSrc &&
          currentDesign.src.startsWith('blob:')
        ) {
          URL.revokeObjectURL(currentDesign.src);
        }

        const { widthCm, heightCm } = computeTrimmedCmDimensions(
          currentDesign.widthCm,
          currentDesign.heightCm,
          currentDesign.naturalWidth,
          currentDesign.naturalHeight,
          message.width,
          message.height,
        );

        const dpiX = calculateEffectiveDpi(message.width, widthCm);
        const dpiY = calculateEffectiveDpi(message.height, heightCm);
        const effectiveDpi = Math.min(dpiX, dpiY);

        // Preserve xCm / yCm while adjusting physical cm dimensions to the trimmed bounds.
        store.updateDesign(designId, {
          src: nextSrc,
          originalSrc,
          trimOffset: {
            x: message.cropBounds.x,
            y: message.cropBounds.y,
            originalWidth: message.originalWidth,
            originalHeight: message.originalHeight,
          },
          naturalWidth: message.width,
          naturalHeight: message.height,
          widthCm,
          heightCm,
          effectiveDpi,
          bgRemoved: true,
          isProcessingBg: false,
        });
      }

      this.finishActiveJob();
    }
  };

  private handleWorkerError = (event: ErrorEvent): void => {
    const message =
      event.message || 'Error inesperado en el Web Worker de recorte de fondo.';
    this.failActiveJob(message);
  };

  private failActiveJob(message: string): void {
    if (this.activeJob) {
      const store = useSheetStore.getState();
      const exists = store.designs.some(
        (item) => item.id === this.activeJob?.designId,
      );
      if (exists) {
        store.updateDesign(this.activeJob.designId, { isProcessingBg: false });
      }
    }

    this.activeJob = null;
    this.updateSnapshot({
      isProcessing: this.queue.length > 0,
      activeDesignId: null,
      progress: 0,
      phase: null,
      queuedDesignIds: this.queue.map((job) => job.designId),
      error: message,
    });

    void this.processNext();
  }

  private finishActiveJob(): void {
    this.activeJob = null;
    this.updateSnapshot({
      isProcessing: this.queue.length > 0,
      activeDesignId: null,
      progress: this.queue.length > 0 ? 0 : 100,
      phase: null,
      queuedDesignIds: this.queue.map((job) => job.designId),
    });

    void this.processNext();
  }

  private updateSnapshot(partial: Partial<BgRemovalSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    this.listeners.forEach((listener) => listener());
  }
}

function computeTrimmedCmDimensions(
  currentWidthCm: number,
  currentHeightCm: number,
  previousNaturalWidth: number,
  previousNaturalHeight: number,
  trimmedWidthPx: number,
  trimmedHeightPx: number,
): { widthCm: number; heightCm: number } {
  if (
    previousNaturalWidth > 0 &&
    previousNaturalHeight > 0 &&
    trimmedWidthPx > 0 &&
    trimmedHeightPx > 0
  ) {
    const scaledWidthCm =
      (currentWidthCm * trimmedWidthPx) / previousNaturalWidth;
    const scaledHeightCm =
      (currentHeightCm * trimmedHeightPx) / previousNaturalHeight;

    return {
      widthCm: Number(Math.max(MIN_TRIMMED_SIZE_CM, scaledWidthCm).toFixed(2)),
      heightCm: Number(
        Math.max(MIN_TRIMMED_SIZE_CM, scaledHeightCm).toFixed(2),
      ),
    };
  }

  if (trimmedWidthPx > 0 && trimmedHeightPx > 0) {
    const aspectRatio = trimmedHeightPx / trimmedWidthPx;
    return {
      widthCm: Number(Math.max(MIN_TRIMMED_SIZE_CM, currentWidthCm).toFixed(2)),
      heightCm: Number(
        Math.max(MIN_TRIMMED_SIZE_CM, currentWidthCm * aspectRatio).toFixed(2),
      ),
    };
  }

  return {
    widthCm: currentWidthCm,
    heightCm: currentHeightCm,
  };
}

const bgRemovalController = new BgRemovalQueueController();

export function useBgRemoval(): UseBgRemovalReturn {
  const snapshot = useSyncExternalStore(
    bgRemovalController.subscribe,
    bgRemovalController.getSnapshot,
    bgRemovalController.getSnapshot,
  );

  const removeBackgroundForDesign = useCallback((designId: string) => {
    bgRemovalController.enqueue(designId);
  }, []);

  const removeBackgroundForDesigns = useCallback((designIds: string[]) => {
    for (const id of designIds) {
      bgRemovalController.enqueue(id);
    }
  }, []);

  const clearError = useCallback(() => {
    bgRemovalController.clearError();
  }, []);

  return {
    ...snapshot,
    removeBackgroundForDesign,
    removeBackgroundForDesigns,
    clearError,
  };
}
