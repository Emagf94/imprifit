import {
  Check,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  Loader2,
  Maximize2,
  Paintbrush,
  Redo2,
  RotateCcw,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  useSheetStore,
  type DesignItem,
  type DesignTrimOffset,
} from '../store/useSheetStore';
import { autoTrim } from '../utils/autoTrim';
import { calculateEffectiveDpi } from '../utils/units';

type BrushTool = 'erase' | 'restore' | 'pan';
type PreviewBgId = 'checker' | 'dark' | 'white' | 'contrast';

interface BrushPoint {
  x: number;
  y: number;
}

interface SessionMeta {
  workWidth: number;
  workHeight: number;
  usesOriginalCanvas: boolean;
  pxPerCmX: number;
  pxPerCmY: number;
  hasTrueOriginal: boolean;
}

const MAX_HISTORY = 20;

const PREVIEW_BACKGROUNDS: {
  id: PreviewBgId;
  label: string;
  swatchClass: string;
}[] = [
  {
    id: 'checker',
    label: 'Transparente',
    swatchClass:
      'bg-[conic-gradient(#cbd5e1_90deg,#f8fafc_90deg_180deg,#cbd5e1_180deg_270deg,#f8fafc_270deg)] bg-[length:8px_8px]',
  },
  { id: 'dark', label: 'Fondo oscuro', swatchClass: 'bg-zinc-900' },
  { id: 'white', label: 'Fondo blanco', swatchClass: 'bg-white' },
  {
    id: 'contrast',
    label: 'Contraste magenta (revisar halos)',
    swatchClass: 'bg-[#ff0055]',
  },
];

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

export interface MaskBrushModalProps {
  design: DesignItem;
  onClose: () => void;
}

export function MaskBrushModal({ design, onClose }: MaskBrushModalProps) {
  const updateDesign = useSheetStore((state) => state.updateDesign);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const initialSnapshotRef = useRef<ImageData | null>(null);
  const dabCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const historyRef = useRef<ImageData[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<BrushPoint | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tool, setTool] = useState<BrushTool>('erase');
  const [spacePressed, setSpacePressed] = useState(false);
  const [brushSize, setBrushSize] = useState(32);
  const [maxBrushSize, setMaxBrushSize] = useState(200);
  const [softEdge, setSoftEdge] = useState(false);
  const [showOriginalGuide, setShowOriginalGuide] = useState(false);
  const [previewBg, setPreviewBg] = useState<PreviewBgId>('checker');
  const [autoTrimOnSave, setAutoTrimOnSave] = useState(true);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [cursorOverlay, setCursorOverlay] = useState<{
    x: number;
    y: number;
    diameterPx: number;
    visible: boolean;
  }>({ x: 0, y: 0, diameterPx: 32, visible: false });

  const activeTool: BrushTool = spacePressed ? 'pan' : tool;

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(
      historyIndexRef.current >= 0 &&
        historyIndexRef.current < historyRef.current.length - 1,
    );
  }, []);

  const pushHistorySnapshot = useCallback(() => {
    const canvas = workCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || canvas.width === 0 || canvas.height === 0) return;

    const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const nextStack = historyRef.current.slice(0, historyIndexRef.current + 1);
    nextStack.push(snap);
    if (nextStack.length > MAX_HISTORY) {
      nextStack.shift();
    }
    historyRef.current = nextStack;
    historyIndexRef.current = nextStack.length - 1;
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    const canvas = workCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    historyIndexRef.current -= 1;
    const snap = historyRef.current[historyIndexRef.current];
    if (snap) {
      ctx.putImageData(snap, 0, 0);
    }
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    const canvas = workCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    historyIndexRef.current += 1;
    const snap = historyRef.current[historyIndexRef.current];
    if (snap) {
      ctx.putImageData(snap, 0, 0);
    }
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleResetEdits = useCallback(() => {
    const canvas = workCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    const initial = initialSnapshotRef.current;
    if (!canvas || !ctx || !initial) return;

    ctx.putImageData(initial, 0, 0);
    pushHistorySnapshot();
  }, [pushHistorySnapshot]);

  // Initialize working canvas & offscreen original canvas
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const currentImg = await loadHtmlImage(design.src);
        let originalImg: HTMLImageElement | null = null;
        if (design.originalSrc && design.originalSrc !== design.src) {
          try {
            originalImg = await loadHtmlImage(design.originalSrc);
          } catch {
            originalImg = null;
          }
        }
        if (cancelled) return;

        let workW = currentImg.naturalWidth;
        let workH = currentImg.naturalHeight;
        let drawX = 0;
        let drawY = 0;
        let usesOriginalCanvas = false;

        if (
          originalImg &&
          design.trimOffset &&
          originalImg.naturalWidth === design.trimOffset.originalWidth &&
          originalImg.naturalHeight === design.trimOffset.originalHeight
        ) {
          workW = originalImg.naturalWidth;
          workH = originalImg.naturalHeight;
          drawX = design.trimOffset.x;
          drawY = design.trimOffset.y;
          usesOriginalCanvas = true;
        } else if (
          originalImg &&
          originalImg.naturalWidth === currentImg.naturalWidth &&
          originalImg.naturalHeight === currentImg.naturalHeight
        ) {
          workW = originalImg.naturalWidth;
          workH = originalImg.naturalHeight;
          usesOriginalCanvas = true;
        }

        // Prepare offscreen original canvas (for Restaurar brush)
        const origCanvas = document.createElement('canvas');
        origCanvas.width = workW;
        origCanvas.height = workH;
        const origCtx = origCanvas.getContext('2d');
        if (origCtx) {
          if (usesOriginalCanvas && originalImg) {
            origCtx.drawImage(originalImg, 0, 0);
          } else {
            origCtx.drawImage(currentImg, 0, 0);
          }
        }
        originalCanvasRef.current = origCanvas;

        // Prepare visible working canvas
        const workCanvas = workCanvasRef.current;
        if (workCanvas) {
          workCanvas.width = workW;
          workCanvas.height = workH;
          const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.clearRect(0, 0, workW, workH);
            ctx.drawImage(currentImg, drawX, drawY);
            const snap = ctx.getImageData(0, 0, workW, workH);
            initialSnapshotRef.current = snap;
            historyRef.current = [snap];
            historyIndexRef.current = 0;
            syncHistoryFlags();
          }
        }

        const longest = Math.max(workW, workH);
        const computedMax = Math.max(160, Math.min(480, Math.round(longest * 0.2)));
        const defaultBrush = clamp(Math.round(longest * 0.04), 12, Math.min(80, computedMax));
        setMaxBrushSize(computedMax);
        setBrushSize(defaultBrush);

        const pxPerCmX =
          currentImg.naturalWidth / Math.max(0.1, design.widthCm);
        const pxPerCmY =
          currentImg.naturalHeight / Math.max(0.1, design.heightCm);

        setMeta({
          workWidth: workW,
          workHeight: workH,
          usesOriginalCanvas,
          pxPerCmX,
          pxPerCmY,
          hasTrueOriginal: usesOriginalCanvas && Boolean(originalImg),
        });
        setIsLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar la imagen para retocar.',
          );
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    design.heightCm,
    design.originalSrc,
    design.src,
    design.trimOffset,
    design.widthCm,
    syncHistoryFlags,
  ]);

  // Keyboard shortcuts: Escape, E (erase), R (restore), H (pan), [ / ] (size), Space (temp pan), Ctrl+Z/Y
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        onClose();
        return;
      }

      if (event.code === 'Space' && !event.repeat) {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }

      if (mod) return;

      const lower = event.key.toLowerCase();
      if (lower === 'e') {
        setTool('erase');
      } else if (lower === 'r') {
        setTool('restore');
        setShowOriginalGuide(true);
      } else if (lower === 'h') {
        setTool('pan');
      } else if (event.key === '[') {
        setBrushSize((prev) => clamp(Math.round(prev * 0.82), 4, maxBrushSize));
      } else if (event.key === ']') {
        setBrushSize((prev) =>
          clamp(Math.max(prev + 4, Math.round(prev * 1.22)), 4, maxBrushSize),
        );
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleRedo, handleUndo, isSaving, maxBrushSize, onClose]);

  const stampBrushDab = useCallback(
    (px: number, py: number, mode: 'erase' | 'restore') => {
      const workCanvas = workCanvasRef.current;
      const origCanvas = originalCanvasRef.current;
      const ctx = workCanvas?.getContext('2d', { willReadFrequently: true });
      if (!workCanvas || !ctx) return;

      const radius = Math.max(1.5, brushSize / 2);

      if (mode === 'erase') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        if (softEdge) {
          const grad = ctx.createRadialGradient(
            px,
            py,
            radius * 0.35,
            px,
            py,
            radius,
          );
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = '#000000';
        }
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      // Restore mode: copy exact pixels from originalCanvas inside circular brush
      if (!origCanvas) return;

      const sx = Math.max(0, Math.floor(px - radius - 1));
      const sy = Math.max(0, Math.floor(py - radius - 1));
      const ex = Math.min(workCanvas.width, Math.ceil(px + radius + 1));
      const ey = Math.min(workCanvas.height, Math.ceil(py + radius + 1));
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw <= 0 || sh <= 0) return;

      if (!softEdge) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(origCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
        ctx.restore();
        return;
      }

      // Soft circular restore using reusable scratch dab canvas
      let dabCanvas = dabCanvasRef.current;
      if (!dabCanvas) {
        dabCanvas = document.createElement('canvas');
        dabCanvasRef.current = dabCanvas;
      }
      if (dabCanvas.width < sw || dabCanvas.height < sh) {
        dabCanvas.width = Math.max(sw, dabCanvas.width);
        dabCanvas.height = Math.max(sh, dabCanvas.height);
      }
      const dCtx = dabCanvas.getContext('2d');
      if (!dCtx) return;

      dCtx.clearRect(0, 0, sw, sh);
      dCtx.globalCompositeOperation = 'source-over';
      dCtx.drawImage(origCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

      dCtx.globalCompositeOperation = 'destination-in';
      const localX = px - sx;
      const localY = py - sy;
      const grad = dCtx.createRadialGradient(
        localX,
        localY,
        radius * 0.35,
        localX,
        localY,
        radius,
      );
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      dCtx.fillStyle = grad;
      dCtx.beginPath();
      dCtx.arc(localX, localY, radius, 0, Math.PI * 2);
      dCtx.fill();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(dabCanvas, 0, 0, sw, sh, sx, sy, sw, sh);
      ctx.restore();
    },
    [brushSize, softEdge],
  );

  const paintSegment = useCallback(
    (from: BrushPoint, to: BrushPoint, mode: 'erase' | 'restore') => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);
      const step = Math.max(1, (brushSize / 2) * (softEdge ? 0.18 : 0.25));

      if (dist <= step) {
        stampBrushDab(to.x, to.y, mode);
        return;
      }

      const steps = Math.ceil(dist / step);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        stampBrushDab(from.x + dx * t, from.y + dy * t, mode);
      }
    },
    [brushSize, softEdge, stampBrushDab],
  );

  const clientToCanvasPoint = useCallback(
    (clientX: number, clientY: number): BrushPoint | null => {
      const canvas = workCanvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height,
      };
    },
    [],
  );

  const updateCursorOverlay = useCallback(
    (clientX: number, clientY: number, visible: boolean) => {
      const viewport = viewportRef.current;
      const canvas = workCanvasRef.current;
      if (!viewport || !canvas || canvas.width === 0) return;

      const vpRect = viewport.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const scale = canvasRect.width / canvas.width;

      setCursorOverlay({
        x: clientX - vpRect.left,
        y: clientY - vpRect.top,
        diameterPx: Math.max(6, brushSize * scale),
        visible,
      });
    },
    [brushSize],
  );

  const handleViewportPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (isLoading || isSaving) return;

      // Middle click or Pan mode starts panning
      if (event.button === 1 || activeTool === 'pan') {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        panDragRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          origPanX: pan.x,
          origPanY: pan.y,
        };
        return;
      }

      if (event.button !== 0) return;

      const pt = clientToCanvasPoint(event.clientX, event.clientY);
      if (!pt) return;

      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      isDrawingRef.current = true;
      lastPointRef.current = pt;

      const mode = activeTool === 'restore' ? 'restore' : 'erase';
      stampBrushDab(pt.x, pt.y, mode);
    },
    [
      activeTool,
      clientToCanvasPoint,
      isLoading,
      isSaving,
      pan.x,
      pan.y,
      stampBrushDab,
    ],
  );

  const handleViewportPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      updateCursorOverlay(
        event.clientX,
        event.clientY,
        activeTool !== 'pan' && !isLoading,
      );

      if (panDragRef.current) {
        const dx = event.clientX - panDragRef.current.startX;
        const dy = event.clientY - panDragRef.current.startY;
        setPan({
          x: panDragRef.current.origPanX + dx,
          y: panDragRef.current.origPanY + dy,
        });
        return;
      }

      if (!isDrawingRef.current) return;
      const pt = clientToCanvasPoint(event.clientX, event.clientY);
      if (!pt) return;

      const prev = lastPointRef.current ?? pt;
      const mode = activeTool === 'restore' ? 'restore' : 'erase';
      paintSegment(prev, pt, mode);
      lastPointRef.current = pt;
    },
    [
      activeTool,
      clientToCanvasPoint,
      isLoading,
      paintSegment,
      updateCursorOverlay,
    ],
  );

  const finishStrokeOrPan = useCallback(() => {
    if (panDragRef.current) {
      panDragRef.current = null;
    }
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      lastPointRef.current = null;
      pushHistorySnapshot();
    }
  }, [pushHistorySnapshot]);

  const handleViewportWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      setZoom((prev) => clamp(Number((prev * factor).toFixed(3)), 0.4, 8));
    },
    [],
  );

  const handleApplyChanges = useCallback(async () => {
    const workCanvas = workCanvasRef.current;
    if (!workCanvas || !meta) return;

    setIsSaving(true);
    setError(null);

    try {
      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        workCanvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error('No se pudo generar el PNG ajustado.'));
        }, 'image/png');
      });

      let finalBlob = rawBlob;
      let finalWidth = workCanvas.width;
      let finalHeight = workCanvas.height;
      let nextTrimOffset: DesignTrimOffset | undefined = meta.usesOriginalCanvas
        ? {
            x: 0,
            y: 0,
            originalWidth: meta.workWidth,
            originalHeight: meta.workHeight,
          }
        : undefined;

      if (autoTrimOnSave) {
        const trimmed = await autoTrim(rawBlob);
        finalBlob = trimmed.blob;
        finalWidth = trimmed.width;
        finalHeight = trimmed.height;
        if (meta.usesOriginalCanvas) {
          nextTrimOffset = {
            x: trimmed.cropBounds.x,
            y: trimmed.cropBounds.y,
            originalWidth: meta.workWidth,
            originalHeight: meta.workHeight,
          };
        }
      }

      const nextSrc = URL.createObjectURL(finalBlob);
      const originalSrc = design.originalSrc ?? design.src;

      if (design.src !== originalSrc && design.src.startsWith('blob:')) {
        URL.revokeObjectURL(design.src);
      }

      const nextWidthCm = roundTwo(
        Math.max(0.5, finalWidth / Math.max(1, meta.pxPerCmX)),
      );
      const nextHeightCm = roundTwo(
        Math.max(0.5, finalHeight / Math.max(1, meta.pxPerCmY)),
      );

      updateDesign(design.id, {
        src: nextSrc,
        originalSrc,
        trimOffset: nextTrimOffset,
        naturalWidth: finalWidth,
        naturalHeight: finalHeight,
        widthCm: nextWidthCm,
        heightCm: nextHeightCm,
        effectiveDpi: computeEffectiveDpi(
          finalWidth,
          finalHeight,
          nextWidthCm,
          nextHeightCm,
        ),
        bgRemoved: true,
      });

      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los ajustes del pincel.',
      );
    } finally {
      setIsSaving(false);
    }
  }, [
    autoTrimOnSave,
    design.id,
    design.originalSrc,
    design.src,
    meta,
    onClose,
    updateDesign,
  ]);

  const brushPresets = [
    { label: 'XS', size: clamp(Math.round(maxBrushSize * 0.06), 6, 20) },
    { label: 'S', size: clamp(Math.round(maxBrushSize * 0.14), 14, 42) },
    { label: 'M', size: clamp(Math.round(maxBrushSize * 0.3), 28, 90) },
    { label: 'L', size: clamp(Math.round(maxBrushSize * 0.55), 54, maxBrushSize) },
  ];

  const bgStyle: React.CSSProperties =
    previewBg === 'checker'
      ? {
          backgroundImage:
            'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
          backgroundSize: '18px 18px',
          backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px',
          backgroundColor: '#f8fafc',
        }
      : previewBg === 'dark'
        ? { backgroundColor: '#18181b' }
        : previewBg === 'white'
          ? { backgroundColor: '#ffffff' }
          : { backgroundColor: '#ff0055' };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustar recorte con pincel"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-5"
    >
      <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <Paintbrush className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Ajustar recorte con pincel
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {design.name} · Borra sobrantes o restaura partes del original
                con pincel circular
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar editor de pincel"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          {/* Erase / Restore / Pan Tool Selector */}
          <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTool('erase')}
              title="Borrar sobrantes (E)"
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTool === 'erase'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Borrar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTool('restore');
                if (meta?.hasTrueOriginal) {
                  setShowOriginalGuide(true);
                }
              }}
              title="Restaurar del original con el mismo pincel (R)"
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTool === 'restore'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Paintbrush className="h-3.5 w-3.5" />
              <span>Restaurar</span>
            </button>

            <button
              type="button"
              onClick={() => setTool('pan')}
              title="Mover lienzo (H o mantener Espacio)"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                activeTool === 'pan'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mover</span>
            </button>
          </div>

          {/* Circular Brush Size Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Pincel
              </span>
              <input
                type="range"
                min={4}
                max={maxBrushSize}
                value={brushSize}
                aria-label="Tamaño del pincel circular"
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-24 accent-violet-500 sm:w-28"
              />
              <span className="w-11 text-right font-mono text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                {brushSize} px
              </span>
              <div className="flex items-center gap-1 border-l border-zinc-200 pl-2 dark:border-zinc-700">
                {brushPresets.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setBrushSize(preset.size)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                      Math.abs(brushSize - preset.size) <= 2
                        ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300'
                        : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hard / Soft circular edge toggle */}
            <button
              type="button"
              onClick={() => setSoftEdge((prev) => !prev)}
              title="Borde duro (recomendado para DTF) o borde suave"
              className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                softEdge
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              {softEdge ? 'Borde suave' : 'Borde duro'}
            </button>
          </div>

          {/* Undo / Redo / Reset */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Deshacer (Ctrl+Z)"
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Rehacer (Ctrl+Y)"
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetEdits}
              disabled={!canUndo}
              title="Restablecer retoques"
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Interactive Canvas Viewport */}
        <div
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={finishStrokeOrPan}
          onPointerCancel={finishStrokeOrPan}
          onPointerLeave={() => {
            setCursorOverlay((prev) => ({ ...prev, visible: false }));
          }}
          onWheel={handleViewportWheel}
          className={`relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-200/80 select-none dark:bg-zinc-950 ${
            activeTool === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-none'
          }`}
          style={{ touchAction: 'none' }}
        >
          {isLoading && (
            <div className="flex items-center gap-2 rounded-xl bg-zinc-900/90 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>Preparando lienzo de retoque...</span>
            </div>
          )}

          {/* Transformed artwork container */}
          <div
            className="relative flex items-center justify-center transition-opacity"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              opacity: isLoading ? 0 : 1,
            }}
          >
            <div
              className="relative overflow-hidden rounded-lg shadow-2xl ring-1 ring-black/20 dark:ring-white/15"
              style={bgStyle}
            >
              {/* Semi-transparent ghost of original image so user sees what can be restored */}
              {showOriginalGuide && meta?.hasTrueOriginal && design.originalSrc && (
                <img
                  src={design.originalSrc}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-30"
                />
              )}

              <canvas
                ref={workCanvasRef}
                className="relative block max-h-[60vh] max-w-[78vw] object-contain"
              />
            </div>
          </div>

          {/* Live Circular Brush Cursor Ring */}
          {cursorOverlay.visible && activeTool !== 'pan' && (
            <div
              className="pointer-events-none absolute top-0 left-0 z-20 rounded-full"
              style={{
                width: `${cursorOverlay.diameterPx}px`,
                height: `${cursorOverlay.diameterPx}px`,
                transform: `translate(${cursorOverlay.x - cursorOverlay.diameterPx / 2}px, ${cursorOverlay.y - cursorOverlay.diameterPx / 2}px)`,
                border:
                  activeTool === 'erase'
                    ? '2px solid #f43f5e'
                    : '2px solid #10b981',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.85), inset 0 0 0 1px rgba(0,0,0,0.45)',
                backgroundColor:
                  activeTool === 'erase'
                    ? 'rgba(244, 63, 94, 0.14)'
                    : 'rgba(16, 185, 129, 0.14)',
              }}
            >
              <div
                className="absolute top-1/2 left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  backgroundColor:
                    activeTool === 'erase' ? '#f43f5e' : '#10b981',
                }}
              />
            </div>
          )}

          {/* Floating Bottom-Left Controls: Background Swatches & Guide Toggle */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/90 bg-white/95 px-3 py-1.5 shadow-lg backdrop-blur dark:border-zinc-700/80 dark:bg-zinc-900/95"
          >
            <div className="flex items-center gap-1.5">
              {PREVIEW_BACKGROUNDS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  title={bg.label}
                  aria-label={bg.label}
                  onClick={() => setPreviewBg(bg.id)}
                  className={`h-5 w-5 rounded-full border transition ${bg.swatchClass} ${
                    previewBg === bg.id
                      ? 'scale-110 border-sky-500 ring-2 ring-sky-500/40'
                      : 'border-zinc-300 dark:border-zinc-600'
                  }`}
                />
              ))}
            </div>

            {meta?.hasTrueOriginal && (
              <>
                <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-700" />
                <button
                  type="button"
                  onClick={() => setShowOriginalGuide((prev) => !prev)}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                    showOriginalGuide
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {showOriginalGuide ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  <span>Guía original</span>
                </button>
              </>
            )}
          </div>

          {/* Floating Bottom-Right Controls: Zoom */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-xl border border-zinc-200/90 bg-white/95 px-2 py-1 shadow-lg backdrop-blur dark:border-zinc-700/80 dark:bg-zinc-900/95"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => clamp(Number((z / 1.25).toFixed(3)), 0.4, 8))}
              title="Alejar"
              className="rounded p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center font-mono text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => clamp(Number((z * 1.25).toFixed(3)), 0.4, 8))}
              title="Acercar"
              className="rounded p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Ajustar vista"
              className="rounded p-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div className="border-t border-red-500/30 bg-red-50 px-5 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-200">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-white px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500 dark:text-zinc-400">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={autoTrimOnSave}
                onChange={(e) => setAutoTrimOnSave(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-violet-500"
              />
              <span>Auto-ajustar bordes transparentes al guardar</span>
            </label>
            <span className="hidden md:inline">
              Atajos: <kbd className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] dark:bg-zinc-800">E</kbd> Borrar ·{' '}
              <kbd className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] dark:bg-zinc-800">R</kbd> Restaurar ·{' '}
              <kbd className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] dark:bg-zinc-800">[</kbd>{' '}
              <kbd className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] dark:bg-zinc-800">]</kbd> Tamaño ·{' '}
              <kbd className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] dark:bg-zinc-800">Espacio</kbd> Mover
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleApplyChanges()}
              disabled={isLoading || isSaving}
              className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-500 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Aplicar ajustes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MaskBrushModal;
