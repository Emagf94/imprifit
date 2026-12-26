import {
  Contrast,
  CopyPlus,
  Crop,
  Download,
  Eye,
  Loader2,
  Lock,
  Paintbrush,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  SunMedium,
  Trash2,
  Undo2,
  Unlock,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import {
  DEFAULT_DESIGN_FILTERS,
  useSheetStore,
} from '../store/useSheetStore';
import {
  analyzeSemiTransparency,
  applyAlphaThreshold,
  applyKnockoutBlack,
  applyStickerOutline,
  createSemiTransparencyPreviewUrl,
  exportCutContourSvg,
  type AlphaCheckReport,
} from '../utils/dtfPreflight';
import { upscaleImageLocal } from '../utils/localUpscaler';
import { calculateEffectiveDpi } from '../utils/units';
import { BgModelSelector } from './BgModelSelector';
import { ImageCropModal } from './ImageCropModal';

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

export function PropertiesPanel() {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const selectedId = useSheetStore((state) => state.selectedId);
  const alphaCheckPreview = useSheetStore((state) => state.alphaCheckPreview);
  const setAlphaCheckPreview = useSheetStore(
    (state) => state.setAlphaCheckPreview,
  );
  const setBrushRefineDesignId = useSheetStore(
    (state) => state.setBrushRefineDesignId,
  );
  const updateDesign = useSheetStore((state) => state.updateDesign);
  const addDesign = useSheetStore((state) => state.addDesign);
  const removeDesign = useSheetStore((state) => state.removeDesign);

  const { removeBackgroundForDesign } = useBgRemoval();
  const [copyCount, setCopyCount] = useState(5);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [widthDraft, setWidthDraft] = useState<string | null>(null);
  const [heightDraft, setHeightDraft] = useState<string | null>(null);

  // Pre-flight DTF & Stickers states
  const [alphaReport, setAlphaReport] = useState<AlphaCheckReport | null>(null);
  const [alphaThreshold, setAlphaThreshold] = useState(128);
  const [knockoutSensitivity, setKnockoutSensitivity] = useState(45);
  const [applyHalftone, setApplyHalftone] = useState(true);
  const [stickerBorderMm, setStickerBorderMm] = useState(3);
  const [stickerBorderColor, setStickerBorderColor] = useState('#ffffff');
  const [preflightBusy, setPreflightBusy] = useState<string | null>(null);
  const [preflightNote, setPreflightNote] = useState<string | null>(null);
  const [isUpscaling, setIsUpscaling] = useState(false);
  const [upscaleProgress, setUpscaleProgress] = useState(0);

  const selectedDesign = useMemo(
    () => designs.find((item) => item.id === selectedId) ?? null,
    [designs, selectedId],
  );

  // Clear alpha check preview whenever selection changes to another design
  useEffect(() => {
    if (
      alphaCheckPreview &&
      alphaCheckPreview.designId !== selectedDesign?.id
    ) {
      setAlphaCheckPreview(null);
    }
  }, [alphaCheckPreview, selectedDesign?.id, setAlphaCheckPreview]);

  // Analyze semi-transparent pixels whenever selected design image changes
  useEffect(() => {
    if (!selectedDesign?.src) return;
    let active = true;
    void analyzeSemiTransparency(selectedDesign.src)
      .then((report) => {
        if (active) setAlphaReport(report);
      })
      .catch(() => {
        if (active) setAlphaReport(null);
      });
    return () => {
      active = false;
    };
  }, [selectedDesign?.id, selectedDesign?.src]);

  if (!selectedDesign) {
    return (
      <aside className="flex w-72 shrink-0 flex-col border-l border-zinc-200 bg-white p-5 text-zinc-500 transition-colors dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-400">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800/80 dark:text-zinc-500">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
              Sin selección
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
              Selecciona un diseño en el lienzo o en la lista lateral para
              ajustar sus medidas, rotación, copias o recorte IA.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  const aspectRatio =
    selectedDesign.naturalHeight > 0
      ? selectedDesign.naturalWidth / selectedDesign.naturalHeight
      : selectedDesign.widthCm / Math.max(0.1, selectedDesign.heightCm);

  const handleWidthChange = (rawValue: string) => {
    const nextWidth = Number(rawValue.replace(',', '.'));
    if (!Number.isFinite(nextWidth) || nextWidth < 0.5 || nextWidth > 300) return;

    const widthCm = roundTwo(nextWidth);
    const heightCm = selectedDesign.keepAspectRatio
      ? roundTwo(Math.max(0.5, widthCm / aspectRatio))
      : selectedDesign.heightCm;

    updateDesign(selectedDesign.id, {
      widthCm,
      heightCm,
      effectiveDpi: computeEffectiveDpi(
        selectedDesign.naturalWidth,
        selectedDesign.naturalHeight,
        widthCm,
        heightCm,
      ),
    });
  };

  const handleHeightChange = (rawValue: string) => {
    const nextHeight = Number(rawValue.replace(',', '.'));
    if (!Number.isFinite(nextHeight) || nextHeight < 0.5 || nextHeight > 500) return;

    const heightCm = roundTwo(nextHeight);
    const widthCm = selectedDesign.keepAspectRatio
      ? roundTwo(Math.max(0.5, heightCm * aspectRatio))
      : selectedDesign.widthCm;

    updateDesign(selectedDesign.id, {
      widthCm,
      heightCm,
      effectiveDpi: computeEffectiveDpi(
        selectedDesign.naturalWidth,
        selectedDesign.naturalHeight,
        widthCm,
        heightCm,
      ),
    });
  };

  const handleRotateBy = (delta: number) => {
    const normalized = (((selectedDesign.rotation + delta) % 360) + 360) % 360;
    updateDesign(selectedDesign.id, { rotation: normalized });
  };

  const handleBulkDuplicate = () => {
    const count = Math.max(1, Math.min(100, Math.floor(copyCount)));
    const stepX = selectedDesign.widthCm + Math.max(sheetConfig.spacingCm, 0.5);
    const stepY =
      selectedDesign.heightCm + Math.max(sheetConfig.spacingCm, 0.5);
    const maxX = Math.max(0, sheetConfig.widthCm - selectedDesign.widthCm);
    const maxY = Math.max(0, sheetConfig.heightCm - selectedDesign.heightCm);

    let cursorX = selectedDesign.xCm;
    let cursorY = selectedDesign.yCm;

    for (let i = 1; i <= count; i++) {
      cursorX += stepX;
      if (cursorX > maxX) {
        cursorX = Math.min(sheetConfig.marginCm, maxX);
        cursorY = Math.min(cursorY + stepY, maxY);
      }

      addDesign({
        name: `${selectedDesign.name} (${i})`,
        assetId: selectedDesign.assetId,
        src: selectedDesign.src,
        originalSrc: selectedDesign.originalSrc,
        naturalWidth: selectedDesign.naturalWidth,
        naturalHeight: selectedDesign.naturalHeight,
        xCm: roundTwo(cursorX),
        yCm: roundTwo(cursorY),
        widthCm: selectedDesign.widthCm,
        heightCm: selectedDesign.heightCm,
        rotation: selectedDesign.rotation,
        effectiveDpi: selectedDesign.effectiveDpi,
        keepAspectRatio: selectedDesign.keepAspectRatio,
        bgRemoved: selectedDesign.bgRemoved,
        isProcessingBg: false,
      });
    }
  };

  const activeFilters = selectedDesign.filters ?? DEFAULT_DESIGN_FILTERS;
  const hasCustomFilters =
    activeFilters.brightness !== 100 ||
    activeFilters.contrast !== 100 ||
    activeFilters.saturation !== 100;

  const handleUpscale2x = async () => {
    setIsUpscaling(true);
    setUpscaleProgress(0);
    setPreflightNote(null);

    try {
      const result = await upscaleImageLocal(selectedDesign.src, (pct) => {
        setUpscaleProgress(pct);
      });
      const originalSrc = selectedDesign.originalSrc ?? selectedDesign.src;

      if (
        selectedDesign.src !== originalSrc &&
        selectedDesign.src.startsWith('blob:')
      ) {
        URL.revokeObjectURL(selectedDesign.src);
      }

      updateDesign(selectedDesign.id, {
        src: result.url,
        originalSrc,
        naturalWidth: result.width,
        naturalHeight: result.height,
        effectiveDpi: computeEffectiveDpi(
          result.width,
          result.height,
          selectedDesign.widthCm,
          selectedDesign.heightCm,
        ),
      });

      setPreflightNote(
        `Imagen mejorada 2x con IA (${result.width} × ${result.height} px).`,
      );
    } catch (err) {
      setPreflightNote(
        err instanceof Error
          ? err.message
          : 'No se pudo mejorar la nitidez con IA.',
      );
    } finally {
      setIsUpscaling(false);
      setUpscaleProgress(0);
    }
  };

  return (
    <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-zinc-200 bg-white text-zinc-900 transition-colors dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100">
      {/* Selected Design Header */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Propiedades
          </p>
          <h2 className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
            {selectedDesign.name}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => removeDesign(selectedDesign.id)}
          title="Eliminar diseño"
          aria-label="Eliminar diseño seleccionado"
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-500 dark:hover:text-red-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 p-4">
        {/* Local AI 2x Super-Resolution Upscaler */}
        <section className="space-y-2">
          <button
            type="button"
            disabled={isUpscaling || Boolean(selectedDesign.isProcessingBg)}
            onClick={() => void handleUpscale2x()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-fuchsia-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUpscaling ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Mejorando nitidez... {upscaleProgress}%</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>Mejorar nitidez con IA (2x)</span>
              </>
            )}
          </button>

          {isUpscaling && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-fuchsia-500 transition-all duration-200"
                style={{ width: `${Math.max(4, upscaleProgress)}%` }}
              />
            </div>
          )}
        </section>

        {/* Quick Color & Contrast Adjustments */}
        <section className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              <SunMedium className="h-3.5 w-3.5 text-amber-500" />
              <span>Color y Contraste</span>
            </h3>
            {hasCustomFilters && (
              <button
                type="button"
                onClick={() =>
                  updateDesign(selectedDesign.id, {
                    filters: { ...DEFAULT_DESIGN_FILTERS },
                  })
                }
                className="text-[10px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
              >
                Restablecer
              </button>
            )}
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
              <span>Brillo</span>
              <span className="font-mono font-semibold">
                {activeFilters.brightness}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              value={activeFilters.brightness}
              onChange={(e) =>
                updateDesign(selectedDesign.id, {
                  filters: {
                    ...activeFilters,
                    brightness: Number(e.target.value),
                  },
                })
              }
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
              <span>Contraste</span>
              <span className="font-mono font-semibold">
                {activeFilters.contrast}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={150}
              value={activeFilters.contrast}
              onChange={(e) =>
                updateDesign(selectedDesign.id, {
                  filters: {
                    ...activeFilters,
                    contrast: Number(e.target.value),
                  },
                })
              }
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
              <span>Saturación</span>
              <span className="font-mono font-semibold">
                {activeFilters.saturation}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={activeFilters.saturation}
              onChange={(e) =>
                updateDesign(selectedDesign.id, {
                  filters: {
                    ...activeFilters,
                    saturation: Number(e.target.value),
                  },
                })
              }
              className="w-full accent-sky-500"
            />
          </label>
        </section>

        {/* Exact Dimensions (cm) + Aspect Ratio Lock */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Medidas exactas (cm)
            </h3>
            <button
              type="button"
              onClick={() =>
                updateDesign(selectedDesign.id, {
                  keepAspectRatio: !selectedDesign.keepAspectRatio,
                })
              }
              title={
                selectedDesign.keepAspectRatio
                  ? 'Proporción bloqueada'
                  : 'Proporción libre'
              }
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                selectedDesign.keepAspectRatio
                  ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {selectedDesign.keepAspectRatio ? (
                <Lock className="h-3 w-3" />
              ) : (
                <Unlock className="h-3 w-3" />
              )}
              <span>
                {selectedDesign.keepAspectRatio ? 'Bloqueado' : 'Libre'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Ancho (cm)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={widthDraft ?? String(selectedDesign.widthCm)}
                onFocus={(e) => {
                  setWidthDraft(String(selectedDesign.widthCm));
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  setWidthDraft(raw);
                  if (raw.trim() !== '') handleWidthChange(raw);
                }}
                onBlur={() => {
                  if (widthDraft !== null && widthDraft.trim() !== '') {
                    handleWidthChange(widthDraft);
                  }
                  setWidthDraft(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  else if (e.key === 'Escape') {
                    setWidthDraft(null);
                    e.currentTarget.blur();
                  }
                }}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none transition focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Alto (cm)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={heightDraft ?? String(selectedDesign.heightCm)}
                onFocus={(e) => {
                  setHeightDraft(String(selectedDesign.heightCm));
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  setHeightDraft(raw);
                  if (raw.trim() !== '') handleHeightChange(raw);
                }}
                onBlur={() => {
                  if (heightDraft !== null && heightDraft.trim() !== '') {
                    handleHeightChange(heightDraft);
                  }
                  setHeightDraft(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  else if (e.key === 'Escape') {
                    setHeightDraft(null);
                    e.currentTarget.blur();
                  }
                }}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none transition focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
          </div>
        </section>

        {/* Quick 90° Rotation */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Rotación rápida
            </h3>
            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              {selectedDesign.rotation}°
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handleRotateBy(-90)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700/80 dark:bg-zinc-950/70 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>-90°</span>
            </button>

            <button
              type="button"
              onClick={() => handleRotateBy(90)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700/80 dark:bg-zinc-950/70 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>+90°</span>
            </button>

            <button
              type="button"
              onClick={() => updateDesign(selectedDesign.id, { rotation: 0 })}
              className="rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700/80 dark:bg-zinc-950/70 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
            >
              0°
            </button>
          </div>
        </section>

        {/* Bulk Duplicate */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Duplicar en cantidad
          </h3>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={100}
              aria-label="Cantidad de copias"
              value={copyCount}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (Number.isFinite(value)) {
                  setCopyCount(Math.max(1, Math.min(100, Math.floor(value))));
                }
              }}
              className="w-16 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-center font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={handleBulkDuplicate}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              <span>
                Crear {copyCount} {copyCount === 1 ? 'copia' : 'copias'}
              </span>
            </button>
          </div>
        </section>

        {/* Image Crop & AI Background Removal */}
        <section className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Edición de imagen
          </h3>

          <button
            type="button"
            onClick={() => setIsCropOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/25 dark:text-sky-200"
          >
            <Crop className="h-4 w-4" />
            <span>Recortar imagen</span>
          </button>

          <button
            type="button"
            disabled={Boolean(selectedDesign.isProcessingBg)}
            onClick={() => removeBackgroundForDesign(selectedDesign.id)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {selectedDesign.isProcessingBg ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Recortando fondo...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>
                  {selectedDesign.bgRemoved
                    ? 'Volver a quitar fondo con IA'
                    : 'Quitar fondo con IA'}
                </span>
              </>
            )}
          </button>

          {/* BiRefNet-lite / Full selector & hardware notice */}
          <BgModelSelector compact />

          <button
            type="button"
            disabled={Boolean(selectedDesign.isProcessingBg)}
            onClick={() => setBrushRefineDesignId(selectedDesign.id)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-50 dark:text-violet-200"
          >
            <Paintbrush className="h-4 w-4" />
            <span>Ajustar con pincel (Borrar / Restaurar)</span>
          </button>

          {selectedDesign.originalSrc &&
            selectedDesign.originalSrc !== selectedDesign.src && (
              <button
                type="button"
                onClick={() => {
                  const originalSrc = selectedDesign.originalSrc!;
                  const img = new window.Image();
                  img.onload = () => {
                    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
                    const nextWidthCm = selectedDesign.widthCm;
                    const nextHeightCm = roundTwo(Math.max(0.5, nextWidthCm / aspect));
                    updateDesign(selectedDesign.id, {
                      src: originalSrc,
                      trimOffset: undefined,
                      naturalWidth: img.naturalWidth,
                      naturalHeight: img.naturalHeight,
                      widthCm: nextWidthCm,
                      heightCm: nextHeightCm,
                      effectiveDpi: computeEffectiveDpi(
                        img.naturalWidth,
                        img.naturalHeight,
                        nextWidthCm,
                        nextHeightCm,
                      ),
                      bgRemoved: false,
                    });
                  };
                  img.src = originalSrc;
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Restaurar original</span>
              </button>
            )}

          {selectedDesign.bgRemoved && (
            <p className="text-center text-[10px] text-emerald-600 dark:text-emerald-400">
              Fondo recortado y bordes transparentes ajustados.
            </p>
          )}
        </section>

        {/* Pre-flight Técnico DTF & Stickers */}
        <section className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Pre-flight DTF & Stickers
            </h3>
            {preflightBusy && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
            )}
          </div>

          {preflightNote && (
            <p className="rounded-lg border border-sky-500/30 bg-sky-50 px-2.5 py-1.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-200">
              {preflightNote}
            </p>
          )}

          {/* 1. Alpha Check (Semi-transparency detector & cleaner) */}
          <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                <ShieldAlert className="h-3.5 w-3.5 text-[#ff0055]" />
                Semitransparencias
              </span>
              {alphaReport && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    alphaReport.hasIssue
                      ? 'bg-[#ff0055]/15 text-[#ff0055]'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {alphaReport.hasIssue
                    ? `${alphaReport.semiTransparentCount.toLocaleString()} px`
                    : 'Limpio ✓'}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={preflightBusy !== null}
              onClick={async () => {
                if (alphaCheckPreview?.designId === selectedDesign.id) {
                  setAlphaCheckPreview(null);
                  return;
                }
                setPreflightBusy('alpha-preview');
                setPreflightNote(null);
                try {
                  const url = await createSemiTransparencyPreviewUrl(
                    selectedDesign.src,
                  );
                  setAlphaCheckPreview({ designId: selectedDesign.id, url });
                } finally {
                  setPreflightBusy(null);
                }
              }}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                alphaCheckPreview?.designId === selectedDesign.id
                  ? 'border-[#ff0055] bg-[#ff0055]/15 text-[#ff0055]'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>
                {alphaCheckPreview?.designId === selectedDesign.id
                  ? 'Ocultar mapa rojo (#ff0055)'
                  : 'Revisar semitransparencias'}
              </span>
            </button>

            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                <span>Umbral Alfa (Alpha Threshold)</span>
                <span className="font-mono font-semibold">{alphaThreshold}</span>
              </div>
              <input
                type="range"
                min={10}
                max={245}
                value={alphaThreshold}
                onChange={(e) => setAlphaThreshold(Number(e.target.value))}
                className="w-full accent-[#ff0055]"
              />
            </label>

            <button
              type="button"
              disabled={preflightBusy !== null}
              onClick={async () => {
                setPreflightBusy('alpha-clean');
                setPreflightNote(null);
                try {
                  const res = await applyAlphaThreshold(
                    selectedDesign.src,
                    alphaThreshold,
                  );
                  const nextSrc = URL.createObjectURL(res.blob);
                  const originalSrc =
                    selectedDesign.originalSrc ?? selectedDesign.src;
                  const scaleW =
                    res.width / Math.max(1, selectedDesign.naturalWidth);
                  const scaleH =
                    res.height / Math.max(1, selectedDesign.naturalHeight);
                  const widthCm = roundTwo(
                    Math.max(0.5, selectedDesign.widthCm * scaleW),
                  );
                  const heightCm = roundTwo(
                    Math.max(0.5, selectedDesign.heightCm * scaleH),
                  );
                  setAlphaCheckPreview(null);
                  updateDesign(selectedDesign.id, {
                    src: nextSrc,
                    originalSrc,
                    naturalWidth: res.width,
                    naturalHeight: res.height,
                    widthCm,
                    heightCm,
                    effectiveDpi: computeEffectiveDpi(
                      res.width,
                      res.height,
                      widthCm,
                      heightCm,
                    ),
                  });
                  setPreflightNote('Bordes semitransparentes limpiados (0 / 255).');
                } finally {
                  setPreflightBusy(null);
                }
              }}
              className="w-full rounded-lg bg-[#ff0055] py-1.5 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              Limpiar bordes (Alpha Threshold)
            </button>
          </div>

          {/* 2. Knockout Black + Halftone */}
          <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
              <Contrast className="h-3.5 w-3.5 text-sky-500" />
              <span>Knockout Black (Prendas oscuras)</span>
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                <span>Sensibilidad al negro</span>
                <span className="font-mono font-semibold">
                  {knockoutSensitivity}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={120}
                value={knockoutSensitivity}
                onChange={(e) => setKnockoutSensitivity(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-zinc-700 dark:text-zinc-300">
              <span>Aplicar Halftone (trama de puntos)</span>
              <input
                type="checkbox"
                checked={applyHalftone}
                onChange={(e) => setApplyHalftone(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
            </label>

            <button
              type="button"
              disabled={preflightBusy !== null}
              onClick={async () => {
                setPreflightBusy('knockout');
                setPreflightNote(null);
                try {
                  const res = await applyKnockoutBlack(
                    selectedDesign.src,
                    knockoutSensitivity,
                    applyHalftone,
                  );
                  const nextSrc = URL.createObjectURL(res.blob);
                  const originalSrc =
                    selectedDesign.originalSrc ?? selectedDesign.src;
                  const scaleW =
                    res.width / Math.max(1, selectedDesign.naturalWidth);
                  const scaleH =
                    res.height / Math.max(1, selectedDesign.naturalHeight);
                  const widthCm = roundTwo(
                    Math.max(0.5, selectedDesign.widthCm * scaleW),
                  );
                  const heightCm = roundTwo(
                    Math.max(0.5, selectedDesign.heightCm * scaleH),
                  );
                  setAlphaCheckPreview(null);
                  updateDesign(selectedDesign.id, {
                    src: nextSrc,
                    originalSrc,
                    naturalWidth: res.width,
                    naturalHeight: res.height,
                    widthCm,
                    heightCm,
                    effectiveDpi: computeEffectiveDpi(
                      res.width,
                      res.height,
                      widthCm,
                      heightCm,
                    ),
                  });
                  setPreflightNote(
                    applyHalftone
                      ? 'Negro eliminado con trama Halftone respirable.'
                      : 'Color negro convertido a transparencia real.',
                  );
                } finally {
                  setPreflightBusy(null);
                }
              }}
              className="w-full rounded-lg bg-zinc-900 py-1.5 text-[11px] font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              Aplicar Knockout Black
            </button>
          </div>

          {/* 3. Sticker Die-Cut Border + SVG Cut Contour */}
          <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                <Sticker className="h-3.5 w-3.5 text-emerald-500" />
                Borde de Sticker (Die-Cut)
              </span>
              <input
                type="color"
                aria-label="Color del borde de sticker"
                value={stickerBorderColor}
                onChange={(e) => setStickerBorderColor(e.target.value)}
                className="h-5 w-7 cursor-pointer rounded border border-zinc-300 bg-transparent dark:border-zinc-700"
              />
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                <span>Grosor de borde</span>
                <span className="font-mono font-semibold">
                  {stickerBorderMm} mm
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={0.5}
                value={stickerBorderMm}
                onChange={(e) => setStickerBorderMm(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>

            <button
              type="button"
              disabled={preflightBusy !== null || stickerBorderMm <= 0}
              onClick={async () => {
                setPreflightBusy('sticker-border');
                setPreflightNote(null);
                try {
                  const res = await applyStickerOutline(
                    selectedDesign.src,
                    selectedDesign.widthCm,
                    selectedDesign.heightCm,
                    stickerBorderMm,
                    stickerBorderColor,
                  );
                  const nextSrc = URL.createObjectURL(res.blob);
                  const originalSrc =
                    selectedDesign.originalSrc ?? selectedDesign.src;
                  const widthCm = res.newWidthCm ?? selectedDesign.widthCm;
                  const heightCm = res.newHeightCm ?? selectedDesign.heightCm;
                  setAlphaCheckPreview(null);
                  updateDesign(selectedDesign.id, {
                    src: nextSrc,
                    originalSrc,
                    naturalWidth: res.width,
                    naturalHeight: res.height,
                    widthCm,
                    heightCm,
                    effectiveDpi: computeEffectiveDpi(
                      res.width,
                      res.height,
                      widthCm,
                      heightCm,
                    ),
                  });
                  setPreflightNote(
                    `Contorno de sticker (${stickerBorderMm} mm) aplicado.`,
                  );
                } finally {
                  setPreflightBusy(null);
                }
              }}
              className="w-full rounded-lg bg-emerald-600 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              Aplicar borde ({stickerBorderMm} mm)
            </button>

            <button
              type="button"
              disabled={preflightBusy !== null}
              onClick={async () => {
                setPreflightBusy('cut-svg');
                setPreflightNote(null);
                try {
                  await exportCutContourSvg(
                    selectedDesign.src,
                    selectedDesign.widthCm,
                    selectedDesign.heightCm,
                    stickerBorderMm,
                    selectedDesign.name,
                  );
                  setPreflightNote('Trazado vectorial de corte (.SVG) descargado.');
                } finally {
                  setPreflightBusy(null);
                }
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white py-1.5 text-[11px] font-semibold text-zinc-800 transition hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Descargar trazado de corte (.SVG)</span>
            </button>
          </div>
        </section>
      </div>

      {isCropOpen && (
        <ImageCropModal
          design={selectedDesign}
          onClose={() => setIsCropOpen(false)}
        />
      )}
    </aside>
  );
}

export default PropertiesPanel;
