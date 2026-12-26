import {
  CopyPlus,
  Crop,
  Loader2,
  Lock,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import { useSheetStore } from '../store/useSheetStore';
import { calculateEffectiveDpi, getDpiQualityLevel } from '../utils/units';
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
  const updateDesign = useSheetStore((state) => state.updateDesign);
  const addDesign = useSheetStore((state) => state.addDesign);
  const removeDesign = useSheetStore((state) => state.removeDesign);

  const { removeBackgroundForDesign } = useBgRemoval();
  const [copyCount, setCopyCount] = useState(5);
  const [isCropOpen, setIsCropOpen] = useState(false);

  const selectedDesign = useMemo(
    () => designs.find((item) => item.id === selectedId) ?? null,
    [designs, selectedId],
  );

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
    const nextWidth = Number(rawValue);
    if (!Number.isFinite(nextWidth) || nextWidth < 0.5) return;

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
    const nextHeight = Number(rawValue);
    if (!Number.isFinite(nextHeight) || nextHeight < 0.5) return;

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

  const dpiQuality = getDpiQualityLevel(selectedDesign.effectiveDpi);

  const dpiTrafficLight =
    dpiQuality === 'optimal'
      ? {
          dotClass: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]',
          badgeClass:
            'border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
          label: 'Óptima (≥ 250 DPI)',
        }
      : dpiQuality === 'acceptable'
        ? {
            dotClass: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]',
            badgeClass:
              'border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
            label: 'Aceptable (150–249 DPI)',
          }
        : {
            dotClass: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
            badgeClass:
              'border-red-500/30 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200',
            label: 'Baja resolución (< 150 DPI)',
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
        {/* Resolution Traffic Light */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Calidad de impresión
          </h3>
          <div
            className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${dpiTrafficLight.badgeClass}`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${dpiTrafficLight.dotClass}`}
              />
              <div>
                <p className="text-xs font-semibold leading-tight">
                  {selectedDesign.effectiveDpi} DPI
                </p>
                <p className="mt-0.5 text-[10px] opacity-85">
                  {dpiTrafficLight.label}
                </p>
              </div>
            </div>
            <span className="font-mono text-[10px] opacity-75">
              {selectedDesign.naturalWidth}×{selectedDesign.naturalHeight}px
            </span>
          </div>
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
                type="number"
                min={0.5}
                max={300}
                step={0.1}
                value={selectedDesign.widthCm}
                onChange={(e) => handleWidthChange(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none transition focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Alto (cm)
              </span>
              <input
                type="number"
                min={0.5}
                max={500}
                step={0.1}
                value={selectedDesign.heightCm}
                onChange={(e) => handleHeightChange(e.target.value)}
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
            <p className="text-center text-[10px] text-emerald-400">
              Fondo recortado y bordes transparentes ajustados.
            </p>
          )}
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
