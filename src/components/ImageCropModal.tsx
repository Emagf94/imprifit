import {
  Check,
  Crop,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useSheetStore, type DesignItem } from '../store/useSheetStore';
import { autoTrim } from '../utils/autoTrim';
import { calculateEffectiveDpi } from '../utils/units';

interface CropRect {
  /** Normalized coordinates [0..1] relative to the natural image dimensions. */
  x: number;
  y: number;
  width: number;
  height: number;
}

type DragHandle =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

interface DragState {
  handle: DragHandle;
  startClientX: number;
  startClientY: number;
  startRect: CropRect;
  containerWidth: number;
  containerHeight: number;
}

interface AspectPreset {
  id: 'free' | 'original' | '1:1' | '4:3' | '16:9';
  label: string;
}

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Libre' },
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '16:9', label: '16:9' },
];

const MIN_NORM_SIZE = 0.04;
const FULL_RECT: CropRect = { x: 0, y: 0, width: 1, height: 1 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeEffectiveDpi(
  naturalWidth: number,
  naturalHeight: number,
  widthCm: number,
  heightCm: number,
): number {
  const dpiX = calculateEffectiveDpi(naturalWidth, widthCm);
  const dpiY = calculateEffectiveDpi(naturalHeight, heightCm);
  if (dpiX === 0) return dpiY;
  if (dpiY === 0) return dpiX;
  return Math.min(dpiX, dpiY);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    img.src = src;
  });
}

export interface ImageCropModalProps {
  design: DesignItem;
  onClose: () => void;
}

export function ImageCropModal({ design, onClose }: ImageCropModalProps) {
  const updateDesign = useSheetStore((state) => state.updateDesign);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [crop, setCrop] = useState<CropRect>(FULL_RECT);
  const [aspectPreset, setAspectPreset] = useState<AspectPreset['id']>('free');
  const [isApplying, setIsApplying] = useState(false);
  const [isAutoTrimming, setIsAutoTrimming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);

  const targetAspectRatio = useMemo(() => {
    if (aspectPreset === 'free') return null;
    if (aspectPreset === 'original') {
      return design.naturalHeight > 0
        ? design.naturalWidth / design.naturalHeight
        : 1;
    }
    if (aspectPreset === '1:1') return 1;
    if (aspectPreset === '4:3') return 4 / 3;
    return 16 / 9;
  }, [aspectPreset, design.naturalHeight, design.naturalWidth]);

  // Pixel preview dimensions for the current selection.
  const cropPx = useMemo(() => {
    const x = Math.round(crop.x * design.naturalWidth);
    const y = Math.round(crop.y * design.naturalHeight);
    const width = Math.max(
      1,
      Math.min(
        design.naturalWidth - x,
        Math.round(crop.width * design.naturalWidth),
      ),
    );
    const height = Math.max(
      1,
      Math.min(
        design.naturalHeight - y,
        Math.round(crop.height * design.naturalHeight),
      ),
    );
    return { x, y, width, height };
  }, [crop, design.naturalHeight, design.naturalWidth]);

  const previewCm = useMemo(() => {
    const scaleX = cropPx.width / Math.max(1, design.naturalWidth);
    const scaleY = cropPx.height / Math.max(1, design.naturalHeight);
    return {
      widthCm: roundTwo(Math.max(0.5, design.widthCm * scaleX)),
      heightCm: roundTwo(Math.max(0.5, design.heightCm * scaleY)),
    };
  }, [
    cropPx.height,
    cropPx.width,
    design.heightCm,
    design.naturalHeight,
    design.naturalWidth,
    design.widthCm,
  ]);

  // Close on Escape key.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isApplying && !isAutoTrimming) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isApplying, isAutoTrimming, onClose]);

  const applyAspectPreset = useCallback(
    (presetId: AspectPreset['id']) => {
      setAspectPreset(presetId);
      if (presetId === 'free') return;

      const imgRatio = design.naturalWidth / Math.max(1, design.naturalHeight);
      const desiredRatio =
        presetId === 'original'
          ? imgRatio
          : presetId === '1:1'
            ? 1
            : presetId === '4:3'
              ? 4 / 3
              : 16 / 9;

      // Normalized ratio = desiredRatio / imgRatio
      const normRatio = desiredRatio / imgRatio;

      let nextW = crop.width;
      let nextH = nextW / normRatio;

      if (nextH > 1) {
        nextH = 1;
        nextW = nextH * normRatio;
      }
      if (nextW > 1) {
        nextW = 1;
        nextH = nextW / normRatio;
      }

      const cx = crop.x + crop.width / 2;
      const cy = crop.y + crop.height / 2;
      const nextX = clamp(cx - nextW / 2, 0, 1 - nextW);
      const nextY = clamp(cy - nextH / 2, 0, 1 - nextH);

      setCrop({ x: nextX, y: nextY, width: nextW, height: nextH });
    },
    [crop, design.naturalHeight, design.naturalWidth],
  );

  const startDrag = useCallback(
    (handle: DragHandle) => (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();

      const stage = stageRef.current;
      if (!stage) return;

      const rect = stage.getBoundingClientRect();
      dragRef.current = {
        handle,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startRect: { ...crop },
        containerWidth: rect.width,
        containerHeight: rect.height,
      };

      const onPointerMove = (moveEvent: PointerEvent) => {
        const drag = dragRef.current;
        if (!drag || drag.containerWidth <= 0 || drag.containerHeight <= 0) {
          return;
        }

        const dx = (moveEvent.clientX - drag.startClientX) / drag.containerWidth;
        const dy = (moveEvent.clientY - drag.startClientY) / drag.containerHeight;
        const s = drag.startRect;

        if (drag.handle === 'move') {
          setCrop({
            x: clamp(s.x + dx, 0, 1 - s.width),
            y: clamp(s.y + dy, 0, 1 - s.height),
            width: s.width,
            height: s.height,
          });
          return;
        }

        let left = s.x;
        let right = s.x + s.width;
        let top = s.y;
        let bottom = s.y + s.height;

        if (drag.handle.includes('w')) {
          left = clamp(s.x + dx, 0, right - MIN_NORM_SIZE);
        }
        if (drag.handle.includes('e')) {
          right = clamp(s.x + s.width + dx, left + MIN_NORM_SIZE, 1);
        }
        if (drag.handle.includes('n')) {
          top = clamp(s.y + dy, 0, bottom - MIN_NORM_SIZE);
        }
        if (drag.handle.includes('s')) {
          bottom = clamp(s.y + s.height + dy, top + MIN_NORM_SIZE, 1);
        }

        let nextW = right - left;
        let nextH = bottom - top;

        // Enforce locked aspect ratio if selected.
        if (targetAspectRatio !== null && design.naturalHeight > 0) {
          const imgRatio = design.naturalWidth / design.naturalHeight;
          const normRatio = targetAspectRatio / imgRatio;

          if (drag.handle === 'n' || drag.handle === 's') {
            nextW = nextH * normRatio;
            if (left + nextW > 1) {
              nextW = 1 - left;
              nextH = nextW / normRatio;
            }
            right = left + nextW;
          } else {
            nextH = nextW / normRatio;
            if (top + nextH > 1) {
              nextH = 1 - top;
              nextW = nextH * normRatio;
            }
            bottom = top + nextH;
          }

          if (drag.handle.includes('w')) {
            left = clamp(right - nextW, 0, right - MIN_NORM_SIZE);
          }
          if (drag.handle.includes('n')) {
            top = clamp(bottom - nextH, 0, bottom - MIN_NORM_SIZE);
          }
        }

        setCrop({
          x: left,
          y: top,
          width: Math.max(MIN_NORM_SIZE, right - left),
          height: Math.max(MIN_NORM_SIZE, bottom - top),
        });
      };

      const onPointerUp = () => {
        dragRef.current = null;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [crop, design.naturalHeight, design.naturalWidth, targetAspectRatio],
  );

  const handleAutoTrimPreview = useCallback(async () => {
    setIsAutoTrimming(true);
    setError(null);

    try {
      const response = await fetch(design.src);
      if (!response.ok) {
        throw new Error('No se pudo leer la imagen para detectar bordes.');
      }
      const blob = await response.blob();
      const trimmed = await autoTrim(blob);

      setAspectPreset('free');
      setCrop({
        x: trimmed.cropBounds.x / Math.max(1, trimmed.originalWidth),
        y: trimmed.cropBounds.y / Math.max(1, trimmed.originalHeight),
        width: trimmed.cropBounds.width / Math.max(1, trimmed.originalWidth),
        height: trimmed.cropBounds.height / Math.max(1, trimmed.originalHeight),
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo auto-recortar la transparencia.',
      );
    } finally {
      setIsAutoTrimming(false);
    }
  }, [design.src]);

  const handleApplyCrop = useCallback(async () => {
    setIsApplying(true);
    setError(null);

    try {
      const img = await loadHtmlImage(design.src);
      const canvas = document.createElement('canvas');
      canvas.width = cropPx.width;
      canvas.height = cropPx.height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('No se pudo inicializar el canvas de recorte.');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        img,
        cropPx.x,
        cropPx.y,
        cropPx.width,
        cropPx.height,
        0,
        0,
        cropPx.width,
        cropPx.height,
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error('No se pudo generar el PNG recortado.'));
        }, 'image/png');
      });

      canvas.width = 0;
      canvas.height = 0;

      const originalSrc = design.originalSrc ?? design.src;
      const nextSrc = URL.createObjectURL(blob);

      // Revoke old non-original blob URL to avoid memory leaks.
      if (design.src !== originalSrc && design.src.startsWith('blob:')) {
        URL.revokeObjectURL(design.src);
      }

      const nextEffectiveDpi = computeEffectiveDpi(
        cropPx.width,
        cropPx.height,
        previewCm.widthCm,
        previewCm.heightCm,
      );

      updateDesign(design.id, {
        src: nextSrc,
        originalSrc,
        naturalWidth: cropPx.width,
        naturalHeight: cropPx.height,
        widthCm: previewCm.widthCm,
        heightCm: previewCm.heightCm,
        effectiveDpi: nextEffectiveDpi,
      });

      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error inesperado al aplicar el recorte.',
      );
    } finally {
      setIsApplying(false);
    }
  }, [
    cropPx.height,
    cropPx.width,
    cropPx.x,
    cropPx.y,
    design.id,
    design.originalSrc,
    design.src,
    onClose,
    previewCm.heightCm,
    previewCm.widthCm,
    updateDesign,
  ]);

  const handleStyle =
    'absolute h-3.5 w-3.5 rounded-full border-2 border-sky-400 bg-slate-950 shadow';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recortar imagen"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Crop className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Recortar imagen
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {design.name} · {design.naturalWidth} × {design.naturalHeight} px
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isApplying}
            aria-label="Cerrar recorte"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Aspect ratio & quick actions bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/40">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            {ASPECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyAspectPreset(preset.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  aspectPreset === preset.id
                    ? 'bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isAutoTrimming || isApplying}
              onClick={() => void handleAutoTrimPreview()}
              className="flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-200"
            >
              {isAutoTrimming ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>Auto-ajustar bordes</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAspectPreset('free');
                setCrop(FULL_RECT);
              }}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restablecer</span>
            </button>
          </div>
        </div>

        {/* Interactive Crop Canvas */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-950 p-6">
          <div
            ref={stageRef}
            className="relative inline-block max-h-[55vh] max-w-full select-none"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #1e293b 25%, transparent 25%), linear-gradient(-45deg, #1e293b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1e293b 75%), linear-gradient(-45deg, transparent 75%, #1e293b 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
            }}
          >
            <img
              src={design.src}
              alt={design.name}
              draggable={false}
              className="block max-h-[55vh] max-w-full object-contain pointer-events-none"
            />

            {/* Darkened outer overlays */}
            <div
              className="pointer-events-none absolute top-0 left-0 right-0 bg-slate-950/65"
              style={{ height: `${crop.y * 100}%` }}
            />
            <div
              className="pointer-events-none absolute bottom-0 left-0 right-0 bg-slate-950/65"
              style={{ height: `${Math.max(0, 1 - crop.y - crop.height) * 100}%` }}
            />
            <div
              className="pointer-events-none absolute left-0 bg-slate-950/65"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${crop.x * 100}%`,
              }}
            />
            <div
              className="pointer-events-none absolute right-0 bg-slate-950/65"
              style={{
                top: `${crop.y * 100}%`,
                height: `${crop.height * 100}%`,
                width: `${Math.max(0, 1 - crop.x - crop.width) * 100}%`,
              }}
            />

            {/* Active Crop Box */}
            <div
              onPointerDown={startDrag('move')}
              className="absolute cursor-move border-2 border-sky-400 shadow-[0_0_0_1px_rgba(15,23,42,0.8)]"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
            >
              {/* Rule of thirds guide */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-r border-b border-white/20" />
                <div className="border-b border-white/20" />
                <div className="border-r border-white/20" />
                <div className="border-r border-white/20" />
                <div />
              </div>

              {/* Corner handles */}
              <div
                onPointerDown={startDrag('nw')}
                className={`${handleStyle} -top-2 -left-2 cursor-nwse-resize`}
              />
              <div
                onPointerDown={startDrag('ne')}
                className={`${handleStyle} -top-2 -right-2 cursor-nesw-resize`}
              />
              <div
                onPointerDown={startDrag('sw')}
                className={`${handleStyle} -bottom-2 -left-2 cursor-nesw-resize`}
              />
              <div
                onPointerDown={startDrag('se')}
                className={`${handleStyle} -right-2 -bottom-2 cursor-nwse-resize`}
              />

              {/* Edge handles */}
              <div
                onPointerDown={startDrag('n')}
                className={`${handleStyle} -top-2 left-1/2 -translate-x-1/2 cursor-ns-resize`}
              />
              <div
                onPointerDown={startDrag('s')}
                className={`${handleStyle} -bottom-2 left-1/2 -translate-x-1/2 cursor-ns-resize`}
              />
              <div
                onPointerDown={startDrag('w')}
                className={`${handleStyle} top-1/2 -left-2 -translate-y-1/2 cursor-ew-resize`}
              />
              <div
                onPointerDown={startDrag('e')}
                className={`${handleStyle} top-1/2 -right-2 -translate-y-1/2 cursor-ew-resize`}
              />
            </div>
          </div>
        </div>

        {/* Error notice */}
        {error && (
          <div className="border-t border-red-500/30 bg-red-950/40 px-5 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-white px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
            Resultado:{' '}
            <span className="text-zinc-900 dark:text-zinc-100">
              {cropPx.width} × {cropPx.height} px
            </span>
            <span className="mx-1.5">·</span>
            <span className="text-sky-600 dark:text-sky-300">
              {previewCm.widthCm} × {previewCm.heightCm} cm
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isApplying}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleApplyCrop()}
              disabled={isApplying}
              className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {isApplying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Aplicando...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Aplicar recorte</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ImageCropModal;
