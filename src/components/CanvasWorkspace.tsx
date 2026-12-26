import type Konva from 'konva';
import {
  Grid2x2Plus,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image as KonvaImage,
  Label,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
  Transformer,
} from 'react-konva';
import { useTheme } from '../hooks/useTheme';
import { useSheetStore, type DesignItem } from '../store/useSheetStore';
import {
  calculateUsedHeightCm,
  getDesignBoundingBoxCm,
} from '../utils/nesting';
import {
  calculateEffectiveDpi,
  cmToScreenPx,
  screenPxToCm,
} from '../utils/units';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
const ZOOM_STEP_FACTOR = 1.2;
const WHEEL_ZOOM_FACTOR = 1.08;
const FIT_PADDING_PX = 48;
const MIN_DESIGN_PX = 5;

const PREVIEW_BG_SWATCHES = [
  { value: 'transparent', label: 'Cuadrícula transparente' },
  { value: '#ffffff', label: 'Fondo blanco' },
  { value: '#3f3f46', label: 'Fondo gris oscuro' },
  { value: '#09090b', label: 'Fondo negro' },
] as const;

interface ViewportState {
  scale: number;
  x: number;
  y: number;
}

interface ContainerSize {
  width: number;
  height: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    target.isContentEditable
  );
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function createCheckerboardPatternCanvas(tileSize = 16): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = tileSize * 2;
  canvas.height = tileSize * 2;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, tileSize, tileSize);
    ctx.fillRect(tileSize, tileSize, tileSize, tileSize);
  }

  return canvas;
}

function computeDesignEffectiveDpi(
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

interface DesignImageNodeProps {
  design: DesignItem;
  previewOverrideSrc?: string | null;
  isPanMode: boolean;
  onSelect: (id: string) => void;
  onCommitGeometry: (
    id: string,
    geometry: {
      xCm: number;
      yCm: number;
      widthCm: number;
      heightCm: number;
      rotation: number;
      effectiveDpi: number;
    },
  ) => void;
  registerNode: (id: string, node: Konva.Image | null) => void;
}

function DesignImageNode({
  design,
  previewOverrideSrc,
  isPanMode,
  onSelect,
  onCommitGeometry,
  registerNode,
}: DesignImageNodeProps) {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const imageRef = useRef<Konva.Image | null>(null);
  const effectiveSrc = previewOverrideSrc || design.src;

  useEffect(() => {
    let active = true;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (active) setImageEl(img);
    };
    img.onerror = () => {
      if (active) setImageEl(null);
    };
    img.src = effectiveSrc;

    return () => {
      active = false;
    };
  }, [effectiveSrc]);

  const brightness = design.filters?.brightness ?? 100;
  const contrast = design.filters?.contrast ?? 100;
  const saturation = design.filters?.saturation ?? 100;

  // Render live Canvas2D brightness/contrast/saturation filter when non-default.
  const filteredDrawable = useMemo<CanvasImageSource | undefined>(() => {
    if (!imageEl) return undefined;
    if (
      previewOverrideSrc ||
      (brightness === 100 && contrast === 100 && saturation === 100)
    ) {
      return imageEl;
    }

    const maxPreview = 1200;
    const scale = Math.min(
      1,
      maxPreview / Math.max(1, imageEl.naturalWidth, imageEl.naturalHeight),
    );
    const cw = Math.max(1, Math.round(imageEl.naturalWidth * scale));
    const ch = Math.max(1, Math.round(imageEl.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return imageEl;

    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    ctx.drawImage(imageEl, 0, 0, cw, ch);
    return canvas;
  }, [brightness, contrast, imageEl, previewOverrideSrc, saturation]);

  useEffect(() => {
    registerNode(design.id, imageRef.current);
    return () => {
      registerNode(design.id, null);
    };
  }, [design.id, registerNode, filteredDrawable]);

  const xPx = cmToScreenPx(design.xCm);
  const yPx = cmToScreenPx(design.yCm);
  const widthPx = cmToScreenPx(design.widthCm);
  const heightPx = cmToScreenPx(design.heightCm);

  const commitNode = (node: Konva.Image) => {
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();

    const nextWidthPx = Math.max(MIN_DESIGN_PX, node.width() * scaleX);
    const nextHeightPx = Math.max(MIN_DESIGN_PX, node.height() * scaleY);

    node.scaleX(1);
    node.scaleY(1);
    node.width(nextWidthPx);
    node.height(nextHeightPx);

    const xCm = roundToTwoDecimals(screenPxToCm(node.x()));
    const yCm = roundToTwoDecimals(screenPxToCm(node.y()));
    const widthCm = roundToTwoDecimals(screenPxToCm(nextWidthPx));
    const heightCm = roundToTwoDecimals(screenPxToCm(nextHeightPx));
    const rotation = Math.round(node.rotation() * 10) / 10;
    const effectiveDpi = computeDesignEffectiveDpi(
      design.naturalWidth,
      design.naturalHeight,
      widthCm,
      heightCm,
    );

    onCommitGeometry(design.id, {
      xCm,
      yCm,
      widthCm,
      heightCm,
      rotation,
      effectiveDpi,
    });
  };

  return (
    <KonvaImage
      ref={imageRef}
      image={filteredDrawable}
      x={xPx}
      y={yPx}
      width={widthPx}
      height={heightPx}
      rotation={design.rotation}
      opacity={design.isProcessingBg ? 0.55 : 1}
      draggable={!isPanMode}
      onClick={(e) => {
        if (isPanMode) return;
        e.cancelBubble = true;
        onSelect(design.id);
      }}
      onTap={(e) => {
        if (isPanMode) return;
        e.cancelBubble = true;
        onSelect(design.id);
      }}
      onDragStart={(e) => {
        if (isPanMode) {
          e.target.stopDrag();
          return;
        }
        onSelect(design.id);
      }}
      onDragEnd={(e) => {
        commitNode(e.target as Konva.Image);
      }}
      onTransformEnd={(e) => {
        commitNode(e.target as Konva.Image);
      }}
    />
  );
}

export interface CanvasWorkspaceProps {
  onRequestFillMeter?: () => void;
}

export function CanvasWorkspace({ onRequestFillMeter }: CanvasWorkspaceProps) {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const selectedId = useSheetStore((state) => state.selectedId);
  const activeSheetIndex = useSheetStore((state) => state.activeSheetIndex);
  const setActiveSheetIndex = useSheetStore(
    (state) => state.setActiveSheetIndex,
  );
  const providers = useSheetStore((state) => state.providers);
  const selectedProviderId = useSheetStore((state) => state.selectedProviderId);
  const alphaCheckPreview = useSheetStore((state) => state.alphaCheckPreview);
  const selectDesign = useSheetStore((state) => state.selectDesign);
  const updateDesign = useSheetStore((state) => state.updateDesign);
  const updateSheetConfig = useSheetStore((state) => state.updateSheetConfig);
  const removeDesign = useSheetStore((state) => state.removeDesign);
  const duplicateDesign = useSheetStore((state) => state.duplicateDesign);
  const { isDark } = useTheme();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeMapRef = useRef<Map<string, Konva.Image>>(new Map());

  const [containerSize, setContainerSize] = useState<ContainerSize>({
    width: 0,
    height: 0,
  });
  const [viewport, setViewport] = useState<ViewportState>({
    scale: 1,
    x: 0,
    y: 0,
  });
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const panStartRef = useRef<{ x: number; y: number } | null>(null);
  const hasAutoFittedRef = useRef(false);

  // Compute per-sheet tab summaries for Multi-Pliego navigation
  const sheetTabs = useMemo(() => {
    let maxIdx = 0;
    for (const item of designs) {
      const idx = item.sheetIndex ?? 0;
      if (idx > maxIdx) maxIdx = idx;
    }

    const tabs: Array<{ index: number; count: number; lengthM: number }> = [];
    for (let i = 0; i <= maxIdx; i++) {
      const items = designs.filter((d) => (d.sheetIndex ?? 0) === i);
      const usedCm = calculateUsedHeightCm(items);
      tabs.push({
        index: i,
        count: items.length,
        lengthM: usedCm / 100,
      });
    }
    return tabs;
  }, [designs]);

  const safeActiveSheetIndex = Math.min(
    activeSheetIndex,
    Math.max(0, sheetTabs.length - 1),
  );

  const visibleDesigns = useMemo(
    () =>
      designs.filter((d) => (d.sheetIndex ?? 0) === safeActiveSheetIndex),
    [designs, safeActiveSheetIndex],
  );

  const sheetWidthPx = cmToScreenPx(sheetConfig.widthCm);
  const effectiveSheetHeightCm =
    sheetConfig.maxSheetLengthCm > 0
      ? sheetConfig.maxSheetLengthCm
      : sheetConfig.heightCm;
  const sheetHeightPx = cmToScreenPx(effectiveSheetHeightCm);
  const marginPx = cmToScreenPx(sheetConfig.marginCm);

  const checkerboardCanvas = useMemo(
    () => createCheckerboardPatternCanvas(16),
    [],
  );

  const selectedDesign = useMemo(
    () => designs.find((item) => item.id === selectedId) ?? null,
    [designs, selectedId],
  );

  const activeProvider = useMemo(
    () =>
      providers.find((p) => p.id === selectedProviderId) ?? providers[0],
    [providers, selectedProviderId],
  );

  const emptyPaidZone = useMemo(() => {
    if (visibleDesigns.length === 0) return null;
    const minBillableCm = (activeProvider?.minBillableMeters ?? 1) * 100;
    const usedHeightCm = calculateUsedHeightCm(visibleDesigns);
    const emptyCm = Math.round(minBillableCm - usedHeightCm);
    if (emptyCm < 2) return null;

    const startYPx = cmToScreenPx(usedHeightCm);
    const endYPx = Math.min(sheetHeightPx, cmToScreenPx(minBillableCm));
    const zoneHeightPx = endYPx - startYPx;
    if (zoneHeightPx < 20) return null;

    return {
      emptyCm,
      startYPx,
      zoneHeightPx,
    };
  }, [activeProvider?.minBillableMeters, visibleDesigns, sheetHeightPx]);

  const isPanMode = isSpacePressed || isPanning;

  const fitToScreen = useCallback(() => {
    if (
      containerSize.width <= 0 ||
      containerSize.height <= 0 ||
      sheetWidthPx <= 0 ||
      sheetHeightPx <= 0
    ) {
      return;
    }

    const availableWidth = Math.max(100, containerSize.width - FIT_PADDING_PX * 2);
    const availableHeight = Math.max(
      100,
      containerSize.height - FIT_PADDING_PX * 2,
    );

    const nextScale = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min(availableWidth / sheetWidthPx, availableHeight / sheetHeightPx),
      ),
    );

    const x = (containerSize.width - sheetWidthPx * nextScale) / 2;
    const y = (containerSize.height - sheetHeightPx * nextScale) / 2;

    setViewport({ scale: nextScale, x, y });
  }, [containerSize.height, containerSize.width, sheetHeightPx, sheetWidthPx]);

  // Measure workspace container dynamically.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      setContainerSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  // Auto-fit once initial container dimensions are available.
  useEffect(() => {
    if (
      !hasAutoFittedRef.current &&
      containerSize.width > 0 &&
      containerSize.height > 0
    ) {
      hasAutoFittedRef.current = true;
      fitToScreen();
    }
  }, [containerSize.height, containerSize.width, fitToScreen]);

  // Sync Konva Transformer with currently selected node.
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;

    const selectedNode = selectedId
      ? nodeMapRef.current.get(selectedId) ?? null
      : null;

    if (selectedNode) {
      transformer.nodes([selectedNode]);
    } else {
      transformer.nodes([]);
    }
    transformer.getLayer()?.batchDraw();
  }, [selectedId, designs]);

  // Keyboard shortcuts: Space (pan), Delete/Backspace (remove), Ctrl/Cmd+D (duplicate).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;

      if (event.code === 'Space') {
        event.preventDefault();
        setIsSpacePressed(true);
        return;
      }

      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedId !== null
      ) {
        event.preventDefault();
        removeDesign(selectedId);
        return;
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'd' &&
        selectedId !== null
      ) {
        event.preventDefault();
        duplicateDesign(selectedId);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setIsSpacePressed(false);
        setIsPanning(false);
        panStartRef.current = null;
      }
    };

    const handleWindowBlur = () => {
      setIsSpacePressed(false);
      setIsPanning(false);
      panStartRef.current = null;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [duplicateDesign, removeDesign, selectedId]);

  const registerNode = useCallback((id: string, node: Konva.Image | null) => {
    if (node) {
      nodeMapRef.current.set(id, node);
    } else {
      nodeMapRef.current.delete(id);
    }
  }, []);

  const handleCommitGeometry = useCallback(
    (
      id: string,
      geometry: {
        xCm: number;
        yCm: number;
        widthCm: number;
        heightCm: number;
        rotation: number;
        effectiveDpi: number;
      },
    ) => {
      updateDesign(id, geometry);
    },
    [updateDesign],
  );

  const zoomAtPoint = useCallback(
    (nextScaleRaw: number, anchorX: number, anchorY: number) => {
      setViewport((prev) => {
        const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextScaleRaw));
        const worldX = (anchorX - prev.x) / prev.scale;
        const worldY = (anchorY - prev.y) / prev.scale;

        return {
          scale: nextScale,
          x: anchorX - worldX * nextScale,
          y: anchorY - worldY * nextScale,
        };
      });
    },
    [],
  );

  const handleWheel = useCallback(
    (event: Konva.KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;

      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const direction = event.evt.deltaY > 0 ? -1 : 1;
      const factor =
        direction > 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR;

      zoomAtPoint(viewport.scale * factor, pointer.x, pointer.y);
    },
    [viewport.scale, zoomAtPoint],
  );

  const handleZoomByStep = useCallback(
    (direction: 'in' | 'out') => {
      const centerX = containerSize.width / 2;
      const centerY = containerSize.height / 2;
      const factor =
        direction === 'in' ? ZOOM_STEP_FACTOR : 1 / ZOOM_STEP_FACTOR;
      zoomAtPoint(viewport.scale * factor, centerX, centerY);
    },
    [containerSize.height, containerSize.width, viewport.scale, zoomAtPoint],
  );

  const handleStageMouseDown = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent>) => {
      const isMiddleClick = event.evt.button === 1;
      const isSpaceLeftClick = isSpacePressed && event.evt.button === 0;

      if (isMiddleClick || isSpaceLeftClick) {
        event.evt.preventDefault();
        setIsPanning(true);
        panStartRef.current = {
          x: event.evt.clientX,
          y: event.evt.clientY,
        };
        return;
      }

      // Clicking empty stage or sheet background clears current selection.
      const targetName = event.target.name();
      if (event.target === event.target.getStage() || targetName === 'sheet-bg') {
        selectDesign(null);
      }
    },
    [isSpacePressed, selectDesign],
  );

  const handleStageMouseMove = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent>) => {
      if (!isPanning || !panStartRef.current) return;

      const dx = event.evt.clientX - panStartRef.current.x;
      const dy = event.evt.clientY - panStartRef.current.y;

      panStartRef.current = {
        x: event.evt.clientX,
        y: event.evt.clientY,
      };

      setViewport((prev) => ({
        ...prev,
        x: prev.x + dx,
        y: prev.y + dy,
      }));
    },
    [isPanning],
  );

  const handleStageMouseUp = useCallback(() => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }
  }, [isPanning]);

  const rulerTicksX = useMemo(() => {
    const ticks: number[] = [];
    for (let cm = 0; cm <= sheetConfig.widthCm; cm += 10) {
      ticks.push(cm);
    }
    return ticks;
  }, [sheetConfig.widthCm]);

  const rulerTicksY = useMemo(() => {
    const ticks: number[] = [];
    for (let cm = 0; cm <= effectiveSheetHeightCm; cm += 10) {
      ticks.push(cm);
    }
    return ticks;
  }, [effectiveSheetHeightCm]);

  const rulerStroke = isDark ? '#52525b' : '#a1a1aa';
  const rulerTextFill = isDark ? '#a1a1aa' : '#52525b';

  const isTransparentBg = sheetConfig.backgroundColor === 'transparent';

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpacePressed
      ? 'cursor-grab'
      : 'cursor-default';

  const guideColor =
    sheetConfig.backgroundColor === '#09090b' ||
    sheetConfig.backgroundColor === '#3f3f46'
      ? '#e4e4e7'
      : '#52525b';

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-zinc-100 select-none transition-colors dark:bg-zinc-950 ${cursorClass}`}
      onMouseLeave={handleStageMouseUp}
    >
      {/* Multi-Pliego sheet tabs */}
      {sheetTabs.length > 1 && (
        <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-zinc-200 bg-white/95 p-1 shadow-lg backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
          {sheetTabs.map((tab) => {
            const active = tab.index === safeActiveSheetIndex;
            const lengthLabel = tab.lengthM.toFixed(2).replace('.', ',');
            return (
              <button
                key={tab.index}
                type="button"
                onClick={() => setActiveSheetIndex(tab.index)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                Pliego {tab.index + 1} ({lengthLabel} m)
              </button>
            );
          })}
        </div>
      )}

      {containerSize.width > 0 && containerSize.height > 0 && (
        <Stage
          ref={stageRef}
          width={containerSize.width}
          height={containerSize.height}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
          x={viewport.x}
          y={viewport.y}
          onWheel={handleWheel}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
        >
          {/* Sheet background layer */}
          <Layer>
            <Rect
              name="sheet-bg"
              x={0}
              y={0}
              width={sheetWidthPx}
              height={sheetHeightPx}
              fill={isTransparentBg ? undefined : sheetConfig.backgroundColor}
              fillPatternImage={
                isTransparentBg
                  ? (checkerboardCanvas as unknown as HTMLImageElement)
                  : undefined
              }
              fillPatternRepeat="repeat"
              shadowColor="#000000"
              shadowBlur={24 / viewport.scale}
              shadowOpacity={0.35}
              stroke="#475569"
              strokeWidth={1 / viewport.scale}
            />

            {marginPx > 0 && (
              <Rect
                x={marginPx}
                y={marginPx}
                width={Math.max(0, sheetWidthPx - marginPx * 2)}
                height={Math.max(0, sheetHeightPx - marginPx * 2)}
                stroke="#38bdf8"
                strokeOpacity={0.4}
                strokeWidth={1 / viewport.scale}
                dash={[6 / viewport.scale, 6 / viewport.scale]}
                listening={false}
              />
            )}

            <Text
              x={0}
              y={-36 / viewport.scale}
              text={`Pliego (${sheetConfig.modality === 'sublimation' ? 'Sublimación' : sheetConfig.modality === 'uv' ? 'DTF UV' : 'DTF'}): ${sheetConfig.widthCm} × ${sheetConfig.heightCm} cm (${sheetConfig.dpi} DPI)${sheetConfig.mirrorExport ? ' · Espejo' : ''}`}
              fontSize={12 / viewport.scale}
              fill={rulerTextFill}
              listening={false}
            />

            {/* Top horizontal ruler (every 10 cm) */}
            <Line
              points={[0, -4 / viewport.scale, sheetWidthPx, -4 / viewport.scale]}
              stroke={rulerStroke}
              strokeWidth={1 / viewport.scale}
              listening={false}
            />
            {rulerTicksX.map((cm) => {
              const px = cmToScreenPx(cm);
              return (
                <Label
                  key={`rx-${cm}`}
                  x={px}
                  y={-18 / viewport.scale}
                  listening={false}
                >
                  <Text
                    text={`${cm}`}
                    fontSize={9 / viewport.scale}
                    fill={rulerTextFill}
                    offsetX={cm >= 10 ? 5 / viewport.scale : 2.5 / viewport.scale}
                  />
                </Label>
              );
            })}
            {rulerTicksX.map((cm) => {
              const px = cmToScreenPx(cm);
              return (
                <Line
                  key={`rxt-${cm}`}
                  points={[px, -8 / viewport.scale, px, -2 / viewport.scale]}
                  stroke={rulerStroke}
                  strokeWidth={1 / viewport.scale}
                  listening={false}
                />
              );
            })}

            {/* Left vertical ruler (every 10 cm) */}
            <Line
              points={[-4 / viewport.scale, 0, -4 / viewport.scale, sheetHeightPx]}
              stroke={rulerStroke}
              strokeWidth={1 / viewport.scale}
              listening={false}
            />
            {rulerTicksY.map((cm) => {
              const py = cmToScreenPx(cm);
              return (
                <Line
                  key={`ryt-${cm}`}
                  points={[-8 / viewport.scale, py, -2 / viewport.scale, py]}
                  stroke={rulerStroke}
                  strokeWidth={1 / viewport.scale}
                  listening={false}
                />
              );
            })}
            {rulerTicksY.map((cm) => {
              const py = cmToScreenPx(cm);
              return (
                <Text
                  key={`ry-${cm}`}
                  x={-28 / viewport.scale}
                  y={py - 4.5 / viewport.scale}
                  width={18 / viewport.scale}
                  align="right"
                  text={`${cm}`}
                  fontSize={9 / viewport.scale}
                  fill={rulerTextFill}
                  listening={false}
                />
              );
            })}

            {/* Yellow dashed paid-but-empty zone */}
            {emptyPaidZone && (
              <>
                <Rect
                  x={marginPx}
                  y={emptyPaidZone.startYPx}
                  width={Math.max(0, sheetWidthPx - marginPx * 2)}
                  height={emptyPaidZone.zoneHeightPx}
                  fill="rgba(250, 204, 21, 0.14)"
                  stroke="#eab308"
                  strokeWidth={2 / viewport.scale}
                  dash={[8 / viewport.scale, 6 / viewport.scale]}
                  listening={false}
                />
                <Text
                  x={marginPx}
                  y={
                    emptyPaidZone.startYPx +
                    emptyPaidZone.zoneHeightPx / 2 -
                    10 / viewport.scale
                  }
                  width={Math.max(0, sheetWidthPx - marginPx * 2)}
                  align="center"
                  text={`${emptyPaidZone.emptyCm} cm que ya pagás, vacíos`}
                  fontSize={16 / viewport.scale}
                  fontStyle="bold"
                  fill="#ca8a04"
                  listening={false}
                />
              </>
            )}
          </Layer>

          {/* Designs and Transformer layer */}
          <Layer>
            {visibleDesigns.map((design) => (
              <DesignImageNode
                key={design.id}
                design={design}
                previewOverrideSrc={
                  alphaCheckPreview?.designId === design.id
                    ? alphaCheckPreview.url
                    : null
                }
                isPanMode={isPanMode}
                onSelect={selectDesign}
                onCommitGeometry={handleCommitGeometry}
                registerNode={registerNode}
              />
            ))}

            {/* Subtle corner cut guides & 3mm orderTag labels in dead margins */}
            {sheetConfig.printCutGuidesAndLabels &&
              visibleDesigns.map((design) => {
                const box = getDesignBoundingBoxCm(design);
                const pad = 0.12;
                const arm = 0.35;
                const x1 = cmToScreenPx(box.minX - pad);
                const y1 = cmToScreenPx(box.minY - pad);
                const x2 = cmToScreenPx(box.maxX + pad);
                const y2 = cmToScreenPx(box.maxY + pad);
                const armPx = cmToScreenPx(arm);
                const sw = 0.8 / viewport.scale;

                return (
                  <Label key={`guide-${design.id}`} listening={false}>
                    {/* Corner crop marks */}
                    <Line
                      points={[x1, y1 + armPx, x1, y1, x1 + armPx, y1]}
                      stroke={guideColor}
                      strokeWidth={sw}
                      opacity={0.75}
                      listening={false}
                    />
                    <Line
                      points={[x2 - armPx, y1, x2, y1, x2, y1 + armPx]}
                      stroke={guideColor}
                      strokeWidth={sw}
                      opacity={0.75}
                      listening={false}
                    />
                    <Line
                      points={[x1, y2 - armPx, x1, y2, x1 + armPx, y2]}
                      stroke={guideColor}
                      strokeWidth={sw}
                      opacity={0.75}
                      listening={false}
                    />
                    <Line
                      points={[x2 - armPx, y2, x2, y2, x2, y2 - armPx]}
                      stroke={guideColor}
                      strokeWidth={sw}
                      opacity={0.75}
                      listening={false}
                    />
                    {design.orderTag && (
                      <Text
                        x={cmToScreenPx(box.minX)}
                        y={cmToScreenPx(box.maxY + 0.08)}
                        text={`Pedido: ${design.orderTag}`}
                        fontSize={cmToScreenPx(0.3)}
                        fill={guideColor}
                        opacity={0.85}
                        listening={false}
                      />
                    )}
                  </Label>
                );
              })}

            <Transformer
              ref={transformerRef}
              keepRatio={selectedDesign?.keepAspectRatio ?? true}
              rotateEnabled
              borderStroke="#38bdf8"
              anchorStroke="#38bdf8"
              anchorFill="#0f172a"
              anchorSize={8}
              anchorCornerRadius={2}
              boundBoxFunc={(oldBox, newBox) => {
                if (
                  Math.abs(newBox.width) < MIN_DESIGN_PX ||
                  Math.abs(newBox.height) < MIN_DESIGN_PX
                ) {
                  return oldBox;
                }
                return newBox;
              }}
            />
          </Layer>
        </Stage>
      )}

      {/* Quick action pill when paid roll space is empty */}
      {emptyPaidZone && onRequestFillMeter && (
        <div className="absolute bottom-4 left-4 z-10 flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-50/95 px-3.5 py-2 text-xs text-amber-900 shadow-lg backdrop-blur dark:bg-amber-950/90 dark:text-amber-100">
          <span className="font-medium">
            {emptyPaidZone.emptyCm} cm que ya pagás, vacíos
          </span>
          <button
            type="button"
            onClick={onRequestFillMeter}
            className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 transition hover:bg-amber-400"
          >
            <Grid2x2Plus className="h-3.5 w-3.5" />
            <span>Llenar con copias</span>
          </button>
        </div>
      )}

      {/* Floating preview background swatches + zoom & fit controls */}
      <div className="absolute right-4 bottom-4 z-10 flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white/95 p-1.5 text-zinc-700 shadow-lg backdrop-blur dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-200">
        {/* 4 circular preview background swatches (visual only, does not affect PNG transparency) */}
        <div
          className="flex items-center gap-1.5 px-1"
          role="group"
          aria-label="Fondo visual de previsualización"
        >
          {PREVIEW_BG_SWATCHES.map((swatch) => {
            const active = sheetConfig.backgroundColor === swatch.value;
            const isChecker = swatch.value === 'transparent';
            return (
              <button
                key={swatch.value}
                type="button"
                title={`${swatch.label} (solo vista previa)`}
                aria-label={swatch.label}
                onClick={() =>
                  updateSheetConfig({ backgroundColor: swatch.value })
                }
                className={`h-5 w-5 rounded-full border transition ${
                  active
                    ? 'scale-110 border-sky-500 ring-2 ring-sky-500/40'
                    : 'border-zinc-300 hover:scale-105 dark:border-zinc-600'
                }`}
                style={
                  isChecker
                    ? {
                        backgroundImage:
                          'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                        backgroundSize: '8px 8px',
                        backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                        backgroundColor: '#f8fafc',
                      }
                    : { backgroundColor: swatch.value }
                }
              />
            );
          })}
        </div>

        <div className="mx-0.5 h-5 w-px bg-zinc-200 dark:bg-zinc-700" />

        <button
          type="button"
          onClick={() => handleZoomByStep('out')}
          title="Alejar"
          aria-label="Alejar"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <ZoomOut className="h-4 w-4" />
        </button>

        <span className="min-w-[3.5rem] text-center font-mono text-xs text-zinc-700 dark:text-zinc-300">
          {Math.round(viewport.scale * 100)}%
        </span>

        <button
          type="button"
          onClick={() => handleZoomByStep('in')}
          title="Acercar"
          aria-label="Acercar"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <ZoomIn className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-700" />

        <button
          type="button"
          onClick={fitToScreen}
          title="Ajustar a pantalla"
          aria-label="Ajustar a pantalla"
          className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Ajustar</span>
        </button>
      </div>
    </div>
  );
}

export default CanvasWorkspace;
