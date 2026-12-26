import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import { useSheetStore } from '../store/useSheetStore';
import { AIImageLoader } from './AIImageLoader';

/**
 * Full-canvas AI processing modal powered by AIImageLoader (CMYK Aurora +
 * Shimmer + Progressive Denoising Reveal) whenever local AI background removal
 * is active, staying visible briefly on completion to showcase the reveal.
 */
export function AiProcessingOverlay() {
  const { isProcessing, activeDesignId, progress, phase, queuedDesignIds } =
    useBgRemoval();
  const designs = useSheetStore((state) => state.designs);

  const [revealingDesignId, setRevealingDesignId] = useState<string | null>(
    null,
  );
  const lastActiveIdRef = useRef<string | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isProcessing && activeDesignId) {
      lastActiveIdRef.current = activeDesignId;
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      return;
    }

    // Processing just finished: trigger the progressive denoising reveal!
    if (!isProcessing && lastActiveIdRef.current) {
      const finishedId = lastActiveIdRef.current;
      lastActiveIdRef.current = null;
      const frame = requestAnimationFrame(() => {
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

  const handleRevealComplete = useCallback(() => {
    dismissTimerRef.current = window.setTimeout(() => {
      setRevealingDesignId(null);
    }, 550);
  }, []);

  const displayDesignId = isProcessing ? activeDesignId : revealingDesignId;

  const displayDesign = useMemo(
    () => designs.find((item) => item.id === displayDesignId) ?? null,
    [designs, displayDesignId],
  );

  if (!isProcessing && !revealingDesignId) {
    return null;
  }

  const isDownloading = phase === 'downloading';
  const loadingText = isDownloading
    ? `Descargando red neuronal... ${progress}%`
    : `Recortando fondo con IA... ${progress}%`;

  const revealedImageUrl =
    !isProcessing && displayDesign?.bgRemoved ? displayDesign.src : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0B132B]/70 p-6 backdrop-blur-md"
    >
      <div className="w-full max-w-sm space-y-3 rounded-3xl border border-white/10 bg-[#0B132B]/95 p-5 shadow-[0_0_70px_rgba(0,174,239,0.22)]">
        {/* Header badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00AEEF]/30 bg-[#00AEEF]/10 px-3 py-1 text-[11px] font-semibold text-sky-200">
            <Sparkles className="h-3.5 w-3.5 text-[#FFF200]" />
            <span>ImpriFit IA · 100% Local</span>
          </div>
          {isProcessing ? (
            <span className="font-mono text-xs font-bold text-[#00AEEF]">
              {progress}%
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-emerald-300">
              ¡Recorte listo!
            </span>
          )}
        </div>

        {/* CMYK Aurora + Shimmer + Denoising Reveal component */}
        <AIImageLoader
          isLoading={isProcessing}
          imageUrl={revealedImageUrl}
          alt={displayDesign?.name ?? 'Diseño recortado con IA'}
          loadingText={loadingText}
          aspectRatioClass="aspect-square"
          className="w-full"
          onRevealComplete={handleRevealComplete}
        />

        {/* Progress bar & design info */}
        <div className="space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00AEEF] via-[#EC008C] to-[#FFF200] transition-all duration-300"
              style={{ width: `${isProcessing ? Math.max(5, progress) : 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="truncate">
              {displayDesign?.name ?? 'Procesando diseño'}
            </span>
            {queuedDesignIds.length > 0 && (
              <span className="shrink-0 font-mono text-sky-300">
                +{queuedDesignIds.length} en cola
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AiProcessingOverlay;
