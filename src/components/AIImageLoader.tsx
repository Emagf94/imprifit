import { useEffect, useRef, useState } from 'react';

export interface AIImageLoaderProps {
  isLoading: boolean;
  imageUrl: string | null;
  alt?: string;
  loadingText?: string;
  aspectRatioClass?: string;
  className?: string;
  onRevealComplete?: () => void;
}

const DOT_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0, 174, 239], // ImpriFit Cyan (#00AEEF)
  [236, 0, 140], // ImpriFit Magenta (#EC008C)
  [255, 242, 0], // ImpriFit Yellow (#FFF200)
  [52, 211, 153], // Emerald accent
  [129, 140, 248], // Indigo accent
];

/**
 * Reusable ImpriFit AI image loader featuring:
 * - Phase 1: 60fps 3D undulating chromatic halftone dot-matrix wave (Nano Banana style)
 *   over a deep obsidian canvas with CMYK chromatic dispersion & subtle vignette.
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
  const [revealedUrl, setRevealedUrl] = useState<string | null>(null);
  const completedUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const shouldRenderImage = !isLoading && Boolean(imageUrl);
  const isRevealed = shouldRenderImage && revealedUrl === imageUrl;

  // 60fps 3D Chromatic Halftone Dot-Matrix Wave animation (runs only while visible).
  useEffect(() => {
    if (isRevealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const spacing = 10;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const elapsed = prefersReducedMotion ? 1.6 : (now - startTime) * 0.001;

      // Deep velvety obsidian base
      ctx.fillStyle = '#0d0e11';
      ctx.fillRect(0, 0, width, height);

      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const offsetX = (width - (cols - 1) * spacing) / 2;
      const offsetY = (height - (rows - 1) * spacing) / 2;

      // Flat 2D orthographic halftone dot grid with flowing organic chromatic waves
      for (let row = 0; row < rows; row++) {
        const y = offsetY + row * spacing;
        const ny = y / height; // 0..1 top-to-bottom

        for (let col = 0; col < cols; col++) {
          const x = offsetX + col * spacing;
          const nx = x / width; // 0..1 left-to-right

          // Smooth organic flowing wave field across the flat 2D plane
          const waveField =
            Math.sin(nx * 4.2 + ny * 2.8 - elapsed * 1.6) * 0.45 +
            Math.cos(nx * 2.6 - ny * 4.4 + elapsed * 1.25) * 0.35 +
            Math.sin((nx - ny) * 5.0 + elapsed * 1.9) * 0.2;

          // Normalize wave intensity to [0..1] and bias toward sweeping luminous bands
          const intensity = Math.max(0, Math.min(1, (waveField + 1) * 0.5));
          const glow = Math.pow(intensity, 1.85);

          // Soft radial falloff near the outer corners so edges melt cleanly
          const dx = nx - 0.5;
          const dy = ny - 0.5;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const edgeMask = Math.max(0.08, 1 - Math.pow(dist * 1.35, 2.2));

          const dotAlpha = Math.min(0.92, (0.08 + glow * 0.85) * edgeMask);
          if (dotAlpha < 0.05) continue;

          // Chromatic CMYK halftone triad pattern across the flat grid
          const paletteIndex = (col + row * 2) % DOT_PALETTE.length;
          const [r, g, b] = DOT_PALETTE[paletteIndex];

          const radius = 0.9 + glow * 1.9;

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${dotAlpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      // Soft dark vignette around the outer edges
      const vignette = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.22,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.75,
      );
      vignette.addColorStop(0, 'rgba(13, 14, 17, 0)');
      vignette.addColorStop(0.7, 'rgba(13, 14, 17, 0.28)');
      vignette.addColorStop(1, 'rgba(8, 9, 12, 0.92)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isRevealed]);

  const handleImageLoad = () => {
    if (!imageUrl) return;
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
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d0e11] ${aspectRatioClass} ${className}`}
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

      {/* Phase 1: 3D Chromatic Halftone Dot-Matrix Wave + Shimmer */}
      <div
        aria-hidden={isRevealed}
        className={`absolute inset-0 z-20 transition-opacity duration-700 ${
          isRevealed ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        <canvas
          ref={canvasRef}
          className="h-full w-full"
        />

        {/* Subtle diagonal light shimmer */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-shimmer-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        </div>

        {/* Minimalist glassmorphic status pill */}
        <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-black/45 px-4 py-2 shadow-2xl backdrop-blur-md">
            <svg
              className="h-4 w-4 animate-spin text-[#00AEEF]"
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
            <span className="animate-pulse text-xs font-medium tracking-wide text-white/90">
              {loadingText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AIImageLoader;
