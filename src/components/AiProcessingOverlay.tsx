import { Check, Paintbrush, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import { BG_REMOVAL_MODELS, useSheetStore } from '../store/useSheetStore';
import { AIImageLoader } from './AIImageLoader';

/**
 * Sleek obsidian AI processing modal powered by AIImageLoader (Flat 2D Chromatic
 * Halftone Dot-Matrix Wave + Progressive Denoising Reveal) whenever local AI
 * background removal is running, offering instant brush refinement right after cutout.
 */
export function AiProcessingOverlay() {
  const {
    isProcessing,
    activeDesignId,
    activeModelKey,
    executionBackend,
    progress,
    phase,
    queuedDesignIds,
  } = useBgRemoval();
  const designs = useSheetStore((state) => state.designs);
  const selectDesign = useSheetStore((state) => state.selectDesign);
  const setBrushRefineDesignId = useSheetStore(
    (state) => state.setBrushRefineDesignId,
  );

  const [revealingDesignId, setRevealingDesignId] = useState<string | null>(
    null,
  );
  const [smoothProgress, setSmoothProgress] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const lastActiveIdRef = useRef<string | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  // Smoothly advance perceived progress during local ONNX inference so the bar
  // never sits frozen at 0% between model callbacks.
  useEffect(() => {
    if (!isProcessing) return;

    const interval = window.setInterval(() => {
      setSmoothProgress((prev) => {
        const floor = Math.max(prev, progress);
        if (phase === 'downloading') return floor;
        if (floor >= 92) return floor;
        const step = floor < 40 ? 4 : floor < 75 ? 2 : 1;
        return Math.min(92, floor + step);
      });
    }, 240);

    return () => window.clearInterval(interval);
  }, [isProcessing, phase, progress]);

  useEffect(() => {
    if (isProcessing && activeDesignId) {
      lastActiveIdRef.current = activeDesignId;
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      return;
    }

    if (!isProcessing && lastActiveIdRef.current) {
      const finishedId = lastActiveIdRef.current;
      lastActiveIdRef.current = null;
      const frame = requestAnimationFrame(() => {
        setSmoothProgress(100);
        setRevealingDesignId(finishedId);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [activeDesignId, isProcessing]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  const dismissOverlay = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setRevealingDesignId(null);
    setSmoothProgress(0);
    setIsHovered(false);
  }, []);

  const handleRevealComplete = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
    }
    if (!isHovered) {
      dismissTimerRef.current = window.setTimeout(() => {
        setRevealingDesignId(null);
        setSmoothProgress(0);
      }, 5000);
    }
  }, [isHovered]);

  // Pause auto-dismiss while hovering the reveal card so the user can click "Ajustar con pincel".
  useEffect(() => {
    if (isProcessing || !revealingDesignId) return;
    if (isHovered) {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      return;
    }
    dismissTimerRef.current = window.setTimeout(() => {
      setRevealingDesignId(null);
      setSmoothProgress(0);
    }, 5000);
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    };
  }, [isHovered, isProcessing, revealingDesignId]);

  const handleOpenBrushRefine = useCallback(() => {
    if (!revealingDesignId) return;
    const targetId = revealingDesignId;
    dismissOverlay();
    selectDesign(targetId);
    setBrushRefineDesignId(targetId);
  }, [dismissOverlay, revealingDesignId, selectDesign, setBrushRefineDesignId]);

  const displayDesignId = isProcessing ? activeDesignId : revealingDesignId;

  const displayDesign = useMemo(
    () => designs.find((item) => item.id === displayDesignId) ?? null,
    [designs, displayDesignId],
  );

  if (!isProcessing && !revealingDesignId) {
    return null;
  }

  const effectiveProgress = isProcessing
    ? Math.max(progress, smoothProgress)
    : 100;

  const modelLabel =
    BG_REMOVAL_MODELS[activeModelKey ?? 'lite'].shortLabel;
  const backendLabel = executionBackend === 'webgpu' ? 'WebGPU' : 'CPU';

  const isDownloading = phase === 'downloading';
  const loadingText = isDownloading
    ? `Descargando ${modelLabel}... ${effectiveProgress}%`
    : `Recortando (${modelLabel} · ${backendLabel})... ${effectiveProgress}%`;

  const revealedImageUrl =
    !isProcessing && displayDesign?.bgRemoved ? displayDesign.src : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-6 backdrop-blur-md ${
        isProcessing ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="w-full max-w-sm space-y-3 rounded-3xl border border-white/10 bg-[#0d0e11] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Minimalist header */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-[#00AEEF]" />
            <span>ImpriFit IA</span>
          </div>
          {isProcessing ? (
            <span className="font-mono text-xs font-semibold text-slate-300">
              {effectiveProgress}%
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-emerald-400">
              ¡Listo!
            </span>
          )}
        </div>

        {/* 3D Chromatic Halftone Wave + Denoising Reveal */}
        <AIImageLoader
          isLoading={isProcessing}
          imageUrl={revealedImageUrl}
          alt={displayDesign?.name ?? 'Diseño recortado con IA'}
          loadingText={loadingText}
          aspectRatioClass="aspect-square"
          className="w-full"
          onRevealComplete={handleRevealComplete}
        />

        {/* Sleek bottom progress bar */}
        <div className="space-y-1.5 px-1">
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00AEEF] via-[#EC008C] to-[#FFF200] transition-all duration-300"
              style={{ width: `${Math.max(4, effectiveProgress)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="truncate">
              {displayDesign?.name ?? 'Procesando imagen'}
            </span>
            {queuedDesignIds.length > 0 && (
              <span className="shrink-0 font-mono text-sky-400">
                +{queuedDesignIds.length} en cola
              </span>
            )}
          </div>
        </div>

        {/* Post-cutout instant circular brush refine actions */}
        {!isProcessing && displayDesign?.bgRemoved && (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleOpenBrushRefine}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-500"
            >
              <Paintbrush className="h-3.5 w-3.5" />
              <span>Ajustar con pincel</span>
            </button>
            <button
              type="button"
              onClick={dismissOverlay}
              className="flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Listo</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AiProcessingOverlay;
