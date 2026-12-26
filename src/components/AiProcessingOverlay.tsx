import { Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import { useSheetStore } from '../store/useSheetStore';

/**
 * Futuristic Nano Banana 3-inspired generative AI overlay rendered over the
 * workspace while the local ONNX neural network segments and trims an image.
 */
export function AiProcessingOverlay() {
  const { isProcessing, activeDesignId, progress, phase, queuedDesignIds } =
    useBgRemoval();
  const designs = useSheetStore((state) => state.designs);

  const activeDesign = useMemo(
    () => designs.find((item) => item.id === activeDesignId) ?? null,
    [activeDesignId, designs],
  );

  if (!isProcessing) return null;

  const isDownloading = phase === 'downloading';
  const titleText = isDownloading
    ? 'Descargando red neuronal al equipo...'
    : 'Recortando silueta con IA local...';
  const subtitleText = isDownloading
    ? 'Instalación permanente ISNet FP16 (solo la primera vez)'
    : 'Segmentación neuronal + auto-recorte de precisión';

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-6 backdrop-blur-md"
    >
      {/* Outer iridescent Nano Banana prism container */}
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl p-[2px] shadow-[0_0_60px_rgba(168,85,247,0.35)]">
        {/* Rotating holographic conic border */}
        <div className="nanobanana-aurora absolute -inset-[50%] opacity-90 blur-[2px]" />

        {/* Inner dark glass card */}
        <div className="relative flex flex-col items-center gap-4 rounded-[22px] bg-slate-950/95 p-5 text-center">
          {/* Top AI badge */}
          <div className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-500/30 bg-gradient-to-r from-sky-500/15 via-violet-500/15 to-amber-500/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-fuchsia-200">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-amber-300" />
            <span>ImpriFit Neural Engine · 100% Local</span>
          </div>

          {/* Image preview with neural scanline + generative shimmer */}
          <div className="relative flex h-48 w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90">
            {/* Subtle glowing grid background */}
            <div
              className="absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.45) 1px, transparent 0)',
                backgroundSize: '14px 14px',
              }}
            />

            {activeDesign ? (
              <img
                src={activeDesign.src}
                alt={activeDesign.name}
                className="relative z-10 max-h-40 max-w-[85%] rounded-lg object-contain opacity-90 drop-shadow-[0_0_18px_rgba(192,132,252,0.45)]"
              />
            ) : (
              <img
                src="/logo-imprifit.png"
                alt="ImpriFit IA"
                className="relative z-10 h-24 w-24 object-contain opacity-80"
              />
            )}

            {/* Iridescent generative shimmer veil */}
            <div className="nanobanana-shimmer absolute inset-0 z-20 mix-blend-screen" />

            {/* Sweeping laser scanline beam */}
            <div className="nanobanana-scanline absolute right-0 left-0 z-30 h-10 bg-gradient-to-b from-transparent via-cyan-400/50 to-transparent">
              <div className="mt-5 h-[2px] w-full bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_16px_4px_rgba(56,189,248,0.95)]" />
            </div>

            {/* Floating generative sparkles */}
            <span
              className="nanobanana-sparkle absolute top-4 left-6 z-30 h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_10px_#fbbf24]"
              style={{ animationDelay: '0s' }}
            />
            <span
              className="nanobanana-sparkle absolute top-10 right-8 z-30 h-2.5 w-2.5 rounded-full bg-fuchsia-400 shadow-[0_0_12px_#e879f9]"
              style={{ animationDelay: '0.6s' }}
            />
            <span
              className="nanobanana-sparkle absolute bottom-6 left-10 z-30 h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_10px_#67e8f9]"
              style={{ animationDelay: '1.2s' }}
            />
            <span
              className="nanobanana-sparkle absolute right-10 bottom-8 z-30 h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_#6ee7b7]"
              style={{ animationDelay: '1.8s' }}
            />
          </div>

          {/* Status text + progress bar */}
          <div className="w-full space-y-2">
            <div>
              <p className="text-sm font-bold tracking-tight text-white">
                {titleText}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {activeDesign ? `${activeDesign.name} · ` : ''}
                {subtitleText}
              </p>
            </div>

            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-fuchsia-400 to-amber-300 transition-all duration-200"
                  style={{ width: `${Math.max(4, progress)}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-slate-400">
                  {queuedDesignIds.length > 0
                    ? `+${queuedDesignIds.length} en cola`
                    : 'Procesamiento local activo'}
                </span>
                <span className="font-semibold text-fuchsia-300">
                  {progress}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AiProcessingOverlay;
