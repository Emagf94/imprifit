import { useCallback, useEffect, useRef, useState } from 'react';
import { useSheetStore } from '../store/useSheetStore';
import {
  autoNestDesigns,
  type NestingMode,
  type NestingResult,
} from '../utils/nesting';
import type {
  NestingWorkerDesignInput,
  NestingWorkerRequest,
  NestingWorkerResponse,
} from '../workers/nesting.worker';

export interface UseAutoNestingReturn {
  mode: NestingMode;
  setMode: (mode: NestingMode) => void;
  isNesting: boolean;
  progress: number;
  phase: 'analyzing' | 'optimizing' | null;
  runAutoNest: (overrideMode?: NestingMode) => Promise<NestingResult | null>;
}

/**
 * Manages both auto-nesting modes:
 * - `'true-shape'` (default): runs silhouette bitmask nesting with 0°/90°/180°/270°
 *   rotations and multi-strategy refinement in a dedicated Web Worker.
 * - `'fast-rect'`: runs instant rectangular MaxRects packing on the main thread.
 */
export function useAutoNesting(): UseAutoNestingReturn {
  const [mode, setMode] = useState<NestingMode>('true-shape');
  const [isNesting, setIsNesting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'analyzing' | 'optimizing' | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const applyPlacements = useCallback((result: NestingResult) => {
    if (result.placements.length === 0) return;

    const { designs, setDesigns, activeSheetIndex, setActiveSheetIndex } =
      useSheetStore.getState();
    const placementMap = new Map(
      result.placements.map((placement) => [placement.id, placement]),
    );

    const nextDesigns = designs.map((item) => {
      const placement = placementMap.get(item.id);
      if (!placement) return item;
      return {
        ...item,
        xCm: placement.xCm,
        yCm: placement.yCm,
        rotation: placement.rotation,
        sheetIndex: placement.sheetIndex,
      };
    });

    setDesigns(nextDesigns);
    if (activeSheetIndex >= result.sheetCount) {
      setActiveSheetIndex(0);
    }
  }, []);

  const runAutoNest = useCallback(
    async (overrideMode?: NestingMode): Promise<NestingResult | null> => {
      const effectiveMode = overrideMode ?? mode;
      const { sheetConfig, designs } = useSheetStore.getState();
      if (designs.length === 0) return null;

      if (effectiveMode === 'fast-rect') {
        const result = autoNestDesigns(sheetConfig, designs);
        applyPlacements(result);
        return result;
      }

      // True-Shape mode in dedicated Web Worker.
      if (isNesting) return null;

      setIsNesting(true);
      setProgress(0);
      setPhase('analyzing');

      const jobId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `nest-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      activeJobIdRef.current = jobId;

      try {
        const designInputs: NestingWorkerDesignInput[] = await Promise.all(
          designs.map(async (item) => {
            const response = await fetch(item.src);
            if (!response.ok) {
              throw new Error(
                `No se pudo leer la imagen "${item.name}" para analizar su silueta.`,
              );
            }
            const imageBlob = await response.blob();
            return {
              id: item.id,
              imageBlob,
              widthCm: item.widthCm,
              heightCm: item.heightCm,
            };
          }),
        );

        if (!workerRef.current) {
          workerRef.current = new Worker(
            new URL('../workers/nesting.worker.ts', import.meta.url),
            { type: 'module' },
          );
        }

        const worker = workerRef.current;

        const result = await new Promise<NestingResult>((resolve, reject) => {
          const handleMessage = (
            event: MessageEvent<NestingWorkerResponse>,
          ) => {
            const msg = event.data;
            if (msg.jobId !== jobId) return;

            if (msg.type === 'progress') {
              setProgress(msg.progress);
              setPhase(msg.phase);
              return;
            }

            worker.removeEventListener('message', handleMessage);
            worker.removeEventListener('error', handleError);

            if (msg.type === 'error') {
              reject(new Error(msg.message));
              return;
            }

            resolve({
              placements: msg.placements.map((p) => ({ ...p, sheetIndex: 0 })),
              unfittedCount: msg.unfittedCount,
              unfittedIds: msg.unfittedIds,
              utilizationPercent: msg.utilizationPercent,
              usedHeightCm: msg.usedHeightCm,
              sheetCount: 1,
              sheetHeightsCm: [msg.usedHeightCm],
              mode: 'true-shape',
            });
          };

          const handleError = (event: ErrorEvent) => {
            worker.removeEventListener('message', handleMessage);
            worker.removeEventListener('error', handleError);
            reject(
              new Error(
                event.message || 'Error inesperado en el Web Worker de acomodo.',
              ),
            );
          };

          worker.addEventListener('message', handleMessage);
          worker.addEventListener('error', handleError);

          const payload: NestingWorkerRequest = {
            jobId,
            sheetWidthCm: sheetConfig.widthCm,
            sheetHeightCm: sheetConfig.heightCm,
            marginCm: sheetConfig.marginCm,
            designs: designInputs,
          };
          worker.postMessage(payload);
        });

        if (activeJobIdRef.current === jobId) {
          applyPlacements(result);
        }

        return result;
      } finally {
        if (activeJobIdRef.current === jobId) {
          activeJobIdRef.current = null;
          setIsNesting(false);
          setProgress(0);
          setPhase(null);
        }
      }
    },
    [applyPlacements, isNesting, mode],
  );

  return {
    mode,
    setMode,
    isNesting,
    progress,
    phase,
    runAutoNest,
  };
}
