import {
  AlertCircle,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useRef, useState, type DragEvent } from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import { useSheetStore } from '../store/useSheetStore';
import { PRINT_DPI, printPxToCm } from '../utils/units';

const ACCEPTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function readImageDimensions(
  url: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = url;
  });
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function LeftSidebar() {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const selectedId = useSheetStore((state) => state.selectedId);
  const addDesign = useSheetStore((state) => state.addDesign);
  const selectDesign = useSheetStore((state) => state.selectDesign);
  const removeDesign = useSheetStore((state) => state.removeDesign);

  const {
    isProcessing,
    progress,
    phase,
    queuedDesignIds,
    error,
    removeBackgroundForDesign,
    clearError,
  } = useBgRemoval();

  const [autoRemoveBg, setAutoRemoveBg] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((file) =>
        ACCEPTED_MIME_TYPES.has(file.type),
      );
      if (files.length === 0) return;

      const usableWidthCm = Math.max(
        2,
        sheetConfig.widthCm - sheetConfig.marginCm * 2,
      );
      const usableHeightCm = Math.max(
        2,
        sheetConfig.heightCm - sheetConfig.marginCm * 2,
      );

      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        const objectUrl = URL.createObjectURL(file);

        try {
          const { width: naturalWidth, height: naturalHeight } =
            await readImageDimensions(objectUrl);

          let widthCm = printPxToCm(naturalWidth, PRINT_DPI);
          let heightCm = printPxToCm(naturalHeight, PRINT_DPI);

          // Fit oversized uploads gracefully inside the sheet while preserving aspect ratio.
          const fitScale = Math.min(
            1,
            usableWidthCm / Math.max(0.1, widthCm),
            usableHeightCm / Math.max(0.1, heightCm),
          );

          widthCm = roundTwo(Math.max(1, widthCm * fitScale));
          heightCm = roundTwo(Math.max(1, heightCm * fitScale));

          const baseOffset = sheetConfig.marginCm + index * 1.5;
          const xCm = roundTwo(
            Math.min(
              baseOffset,
              Math.max(0, sheetConfig.widthCm - widthCm),
            ),
          );
          const yCm = roundTwo(
            Math.min(
              baseOffset,
              Math.max(0, sheetConfig.heightCm - heightCm),
            ),
          );

          const cleanName = file.name.replace(/\.[^/.]+$/, '');
          const created = addDesign({
            name: cleanName || 'Diseño',
            src: objectUrl,
            naturalWidth,
            naturalHeight,
            xCm,
            yCm,
            widthCm,
            heightCm,
            rotation: 0,
            keepAspectRatio: true,
            bgRemoved: false,
            isProcessingBg: false,
          });

          if (autoRemoveBg) {
            removeBackgroundForDesign(created.id);
          }
        } catch {
          URL.revokeObjectURL(objectUrl);
        }
      }
    },
    [
      addDesign,
      autoRemoveBg,
      removeBackgroundForDesign,
      sheetConfig.heightCm,
      sheetConfig.marginCm,
      sheetConfig.widthCm,
    ],
  );

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false);
    if (event.dataTransfer.files.length > 0) {
      void processFiles(event.dataTransfer.files);
    }
  };

  const phaseLabel =
    phase === 'downloading'
      ? 'Descargando modelo IA (isnet_fp16)...'
      : 'Procesando recorte y auto-trim...';

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-white text-zinc-900 transition-colors dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100">
      {/* Upload Section */}
      <div className="space-y-3 border-b border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Imágenes
          </h2>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {designs.length}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void processFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* Drag & Drop Zone */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
            isDraggingOver
              ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:border-sky-400 dark:text-sky-200'
              : 'border-zinc-300 bg-zinc-50 text-zinc-600 hover:border-zinc-400 hover:bg-zinc-100/80 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-950'
          }`}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:bg-zinc-800/90 dark:text-sky-400">
            <Upload className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Arrastra tus diseños aquí
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              o haz clic · PNG, JPG, WEBP
            </p>
          </div>
        </div>

        {/* Auto-remove background switch */}
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/70">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-500 dark:text-violet-400" />
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
              Quitar fondo automáticamente al subir
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoRemoveBg}
            onClick={() => setAutoRemoveBg((prev) => !prev)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              autoRemoveBg ? 'bg-violet-500' : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                autoRemoveBg ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </label>

        {/* AI Progress Bar */}
        {isProcessing && (
          <div className="space-y-2 rounded-lg border border-violet-500/30 bg-violet-950/30 p-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-medium text-violet-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
                {phaseLabel}
              </span>
              <span className="font-mono font-semibold text-violet-300">
                {progress}%
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-violet-400 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>

            {queuedDesignIds.length > 0 && (
              <p className="text-[10px] text-slate-400">
                {queuedDesignIds.length} en cola (procesamiento 1 a 1)
              </p>
            )}
          </div>
        )}

        {/* AI Error Banner */}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/40 p-2.5 text-[11px] text-red-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
            <p className="flex-1 leading-snug">{error}</p>
            <button
              type="button"
              onClick={clearError}
              aria-label="Cerrar error"
              className="text-red-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Uploaded Designs List */}
      <div className="flex-1 overflow-y-auto p-3">
        {designs.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-slate-500">
            <ImagePlus className="h-7 w-7 opacity-40" />
            <p className="text-xs">
              Sube uno o varios archivos para comenzar a armar tu pliego.
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {designs.map((item) => {
              const isSelected = item.id === selectedId;
              const isLowDpi = item.effectiveDpi > 0 && item.effectiveDpi < 150;

              return (
                <li
                  key={item.id}
                  onClick={() => selectDesign(item.id)}
                  className={`group flex cursor-pointer items-center gap-2.5 rounded-lg border p-2 transition ${
                    isSelected
                      ? 'border-sky-500/60 bg-sky-500/10'
                      : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800/80 dark:bg-zinc-950/40 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-700/80 dark:bg-zinc-800">
                    <img
                      src={item.src}
                      alt={item.name}
                      className="h-full w-full object-contain"
                    />
                    {item.isProcessingBg && (
                      <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70">
                        <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {item.name}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      <span>
                        {item.widthCm}×{item.heightCm} cm
                      </span>
                      <span>·</span>
                      <span
                        className={
                          isLowDpi
                            ? 'font-semibold text-red-500 dark:text-red-400'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }
                      >
                        {item.effectiveDpi} DPI
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeDesign(item.id);
                    }}
                    title="Eliminar diseño"
                    aria-label={`Eliminar ${item.name}`}
                    className="rounded p-1 text-slate-500 opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}

export default LeftSidebar;
