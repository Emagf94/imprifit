import { useRef, useState } from 'react';

export interface AIImageLoaderProps {
  isLoading: boolean;
  imageUrl: string | null;
  alt?: string;
  loadingText?: string;
  aspectRatioClass?: string;
  className?: string;
  onRevealComplete?: () => void;
}

/**
 * Reusable ImpriFit AI image generation/processing loader featuring:
 * - Phase 1: Fluid CMYK + Deep Navy Aurora mesh gradient with glassmorphism & diagonal shimmer.
 * - Phase 2: Progressive denoising reveal (blurred + zoomed -> crisp + sharp).
 */
export function AIImageLoader({
  isLoading,
  imageUrl,
  alt = 'Imagen procesada con IA',
  loadingText = 'Procesando imagen...',
  aspectRatioClass = 'aspect-square',
  className = '',
  onRevealComplete,
}: AIImageLoaderProps) {
  // Tracks which imageUrl has finished loading and triggered its reveal transition.
  const [revealedUrl, setRevealedUrl] = useState<string | null>(null);
  const completedUrlRef = useRef<string | null>(null);

  const shouldRenderImage = !isLoading && Boolean(imageUrl);
  const isRevealed = shouldRenderImage && revealedUrl === imageUrl;

  const handleImageLoad = () => {
    if (!imageUrl) return;
    // Wait one animation frame so the browser paints opacity-0 blur-2xl scale-110 first,
    // guaranteeing a smooth progressive denoising transition.
    requestAnimationFrame(() => {
      setRevealedUrl(imageUrl);
    });
  };

  const handleTransitionEnd = (
    event: React.TransitionEvent<HTMLImageElement>,
  ) => {
    if (
      isRevealed &&
      imageUrl &&
      event.propertyName === 'opacity' &&
      completedUrlRef.current !== imageUrl
    ) {
      completedUrlRef.current = imageUrl;
      onRevealComplete?.();
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#0B132B] ${aspectRatioClass} ${className}`}
    >
      {/* Subtle checkerboard behind transparent cutouts once revealed */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${
          isRevealed ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          backgroundImage:
            'linear-gradient(45deg, rgba(148,163,184,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.12) 75%)',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
        }}
      />

      {/* Phase 2: Progressive denoising image reveal */}
      {shouldRenderImage && imageUrl && (
        <img
          key={imageUrl}
          src={imageUrl}
          alt={alt}
          onLoad={handleImageLoad}
          onTransitionEnd={handleTransitionEnd}
          className={`relative z-10 h-full w-full object-contain p-3 transition-all duration-1000 ease-out will-change-[opacity,filter,transform] ${
            isRevealed
              ? 'scale-100 opacity-100 blur-0'
              : 'scale-110 opacity-0 blur-2xl'
          }`}
        />
      )}

      {/* Phase 1: ImpriFit CMYK Aurora Mesh + Glassmorphism + Diagonal Shimmer */}
      <div
        aria-hidden={isRevealed}
        className={`absolute inset-0 z-20 transition-opacity duration-700 ${
          isRevealed ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        {/* Orbs layer */}
        <div className="absolute inset-0 overflow-hidden">
          {/* Cyan (#00AEEF) */}
          <div
            className="animate-aurora absolute -top-1/4 -left-1/4 h-3/4 w-3/4 rounded-full bg-[#00AEEF]/65 blur-3xl"
            style={{ animationDelay: '0s' }}
          />
          {/* Magenta (#EC008C) */}
          <div
            className="animate-aurora-reverse absolute -right-1/4 -bottom-1/4 h-3/4 w-3/4 rounded-full bg-[#EC008C]/60 blur-3xl"
            style={{ animationDelay: '-2.5s' }}
          />
          {/* Yellow (#FFF200) at controlled opacity so it doesn't oversaturate */}
          <div
            className="animate-aurora-slow absolute top-1/3 left-1/3 h-1/2 w-1/2 rounded-full bg-[#FFF200]/30 blur-3xl"
            style={{ animationDelay: '-5s' }}
          />
          {/* Deep Indigo / Navy bridge */}
          <div
            className="animate-aurora-reverse absolute -bottom-1/5 -left-1/5 h-2/3 w-2/3 rounded-full bg-indigo-900/75 blur-3xl"
            style={{ animationDelay: '-3.8s' }}
          />
        </div>

        {/* Glassmorphism fusion layer */}
        <div className="absolute inset-0 bg-slate-950/25 backdrop-blur-2xl" />

        {/* Diagonal shimmer sweep */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-shimmer-sweep h-full w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        </div>

        {/* Minimalist centered loading indicator */}
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-950/45 shadow-[0_0_24px_rgba(0,174,239,0.3)] backdrop-blur-md">
            <svg
              className="h-5 w-5 animate-spin text-[#00AEEF]"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                className="opacity-95"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
              />
            </svg>
          </div>

          <p className="animate-pulse text-xs font-semibold tracking-wide text-white/95 drop-shadow">
            {loadingText}
          </p>
        </div>
      </div>
    </div>
  );
}

export default AIImageLoader;
