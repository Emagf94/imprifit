import {
  AlertCircle,
  CheckSquare,
  ClipboardPaste,
  Grid2x2Plus,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  Shirt,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import {
  getDesignGroupId,
  useSheetStore,
  type DesignItem,
} from '../store/useSheetStore';
import { autoTrim } from '../utils/autoTrim';
import {
  calculateEffectiveDpi,
  getDpiQualityLevel,
  PRINT_DPI,
  printPxToCm,
} from '../utils/units';
import { NamesNumbersModal } from './NamesNumbersModal';

const ACCEPTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

interface DesignGroupSummary {
  groupId: string;
  primary: DesignItem;
  count: number;
  isSelected: boolean;
  isProcessingAny: boolean;
}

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

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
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

export function LeftSidebar() {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const selectedId = useSheetStore((state) => state.selectedId);
  const addDesign = useSheetStore((state) => state.addDesign);
  const selectDesign = useSheetStore((state) => state.selectDesign);
  const updateGroup = useSheetStore((state) => state.updateGroup);
  const setGroupCopies = useSheetStore((state) => state.setGroupCopies);
  const fillGapWithGroup = useSheetStore((state) => state.fillGapWithGroup);
  const removeGroups = useSheetStore((state) => state.removeGroups);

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
  const [checkedGroupIds, setCheckedGroupIds] = useState<string[]>([]);
  const [batchWidth, setBatchWidth] = useState('10');
  const [batchCopies, setBatchCopies] = useState('4');
  const [batchOrderTag, setBatchOrderTag] = useState('');
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [isNamesModalOpen, setIsNamesModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Group copies by groupId so each uploaded artwork has one clean control card.
  const designGroups = useMemo<DesignGroupSummary[]>(() => {
    const map = new Map<string, DesignItem[]>();
    for (const item of designs) {
      const gid = getDesignGroupId(item);
      const list = map.get(gid);
      if (list) list.push(item);
      else map.set(gid, [item]);
    }

    const result: DesignGroupSummary[] = [];
    for (const [groupId, items] of map.entries()) {
      result.push({
        groupId,
        primary: items[0],
        count: items.length,
        isSelected: items.some((i) => i.id === selectedId),
        isProcessingAny: items.some((i) => Boolean(i.isProcessingBg)),
      });
    }
    return result;
  }, [designs, selectedId]);

  // Keep only checked IDs that still exist in designGroups.
  const activeCheckedIds = useMemo(() => {
    const valid = new Set(designGroups.map((g) => g.groupId));
    return checkedGroupIds.filter((id) => valid.has(id));
  }, [checkedGroupIds, designGroups]);

  const processFiles = useCallback(
    async (fileList: FileList | File[], fromClipboard = false) => {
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

      let addedCount = 0;

      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        let finalBlob: Blob = file;
        let naturalWidth = 0;
        let naturalHeight = 0;

        // For pasted or transparent PNG/WEBP when AI bg removal is OFF, auto-trim empty edges.
        if (!autoRemoveBg && (file.type === 'image/png' || file.type === 'image/webp')) {
          try {
            const trimmed = await autoTrim(file);
            finalBlob = trimmed.blob;
            naturalWidth = trimmed.width;
            naturalHeight = trimmed.height;
          } catch {
            finalBlob = file;
          }
        }

        const objectUrl = URL.createObjectURL(finalBlob);

        try {
          if (naturalWidth <= 0 || naturalHeight <= 0) {
            const dims = await readImageDimensions(objectUrl);
            naturalWidth = dims.width;
            naturalHeight = dims.height;
          }

          let widthCm = printPxToCm(naturalWidth, PRINT_DPI);
          let heightCm = printPxToCm(naturalHeight, PRINT_DPI);

          const fitScale = Math.min(
            1,
            usableWidthCm / Math.max(0.1, widthCm),
            usableHeightCm / Math.max(0.1, heightCm),
          );

          widthCm = roundTwo(Math.max(1, widthCm * fitScale));
          heightCm = roundTwo(Math.max(1, heightCm * fitScale));

          const baseOffset = sheetConfig.marginCm + index * 1.5;
          const xCm = roundTwo(
            Math.min(baseOffset, Math.max(0, sheetConfig.widthCm - widthCm)),
          );
          const yCm = roundTwo(
            Math.min(baseOffset, Math.max(0, sheetConfig.heightCm - heightCm)),
          );

          const rawName = file.name?.replace(/\.[^/.]+$/, '');
          const cleanName =
            rawName && rawName !== 'image'
              ? rawName
              : fromClipboard
                ? `Pegado ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Diseño';

          const created = addDesign({
            name: cleanName,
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

          addedCount++;

          if (autoRemoveBg) {
            removeBackgroundForDesign(created.id);
          }
        } catch {
          URL.revokeObjectURL(objectUrl);
        }
      }

      if (fromClipboard && addedCount > 0) {
        setPasteNotice(
          `${addedCount} ${addedCount === 1 ? 'imagen pegada' : 'imágenes pegadas'} desde el portapapeles`,
        );
        window.setTimeout(() => setPasteNotice(null), 2600);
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

  // Global Ctrl+V / Cmd+V clipboard paste listener.
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedImages.push(file);
        }
      }

      if (pastedImages.length === 0) return;

      event.preventDefault();
      void processFiles(pastedImages, true);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [processFiles]);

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

  const toggleGroupChecked = (groupId: string) => {
    setCheckedGroupIds((prev) =>
      prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId],
    );
  };

  const handleToggleAll = () => {
    if (activeCheckedIds.length === designGroups.length) {
      setCheckedGroupIds([]);
    } else {
      setCheckedGroupIds(designGroups.map((g) => g.groupId));
    }
  };

  // Batch actions
  const handleApplyBatchWidth = () => {
    const nextW = Number(batchWidth);
    if (!Number.isFinite(nextW) || nextW < 0.5) return;
    const widthCm = roundTwo(nextW);

    for (const gid of activeCheckedIds) {
      const group = designGroups.find((g) => g.groupId === gid);
      if (!group) continue;
      const p = group.primary;
      const ratio =
        p.naturalHeight > 0
          ? p.naturalWidth / p.naturalHeight
          : p.widthCm / Math.max(0.1, p.heightCm);
      const heightCm = p.keepAspectRatio
        ? roundTwo(Math.max(0.5, widthCm / ratio))
        : p.heightCm;
      updateGroup(gid, {
        widthCm,
        heightCm,
        effectiveDpi: computeEffectiveDpi(
          p.naturalWidth,
          p.naturalHeight,
          widthCm,
          heightCm,
        ),
      });
    }
  };

  const handleApplyBatchCopies = () => {
    const count = Number(batchCopies);
    if (!Number.isFinite(count) || count < 1) return;
    for (const gid of activeCheckedIds) {
      setGroupCopies(gid, count);
    }
  };

  const handleApplyBatchOrderTag = () => {
    const tag = batchOrderTag.trim();
    for (const gid of activeCheckedIds) {
      updateGroup(gid, { orderTag: tag || undefined });
    }
  };

  const handleRemoveChecked = () => {
    removeGroups(activeCheckedIds);
    setCheckedGroupIds([]);
  };

  const handleCardWidthChange = (group: DesignGroupSummary, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0.5) return;
    const p = group.primary;
    const ratio =
      p.naturalHeight > 0
        ? p.naturalWidth / p.naturalHeight
        : p.widthCm / Math.max(0.1, p.heightCm);
    const widthCm = roundTwo(val);
    const heightCm = p.keepAspectRatio
      ? roundTwo(Math.max(0.5, widthCm / ratio))
      : p.heightCm;
    updateGroup(group.groupId, {
      widthCm,
      heightCm,
      effectiveDpi: computeEffectiveDpi(
        p.naturalWidth,
        p.naturalHeight,
        widthCm,
        heightCm,
      ),
    });
  };

  const handleCardHeightChange = (group: DesignGroupSummary, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0.5) return;
    const p = group.primary;
    const ratio =
      p.naturalHeight > 0
        ? p.naturalWidth / p.naturalHeight
        : p.widthCm / Math.max(0.1, p.heightCm);
    const heightCm = roundTwo(val);
    const widthCm = p.keepAspectRatio
      ? roundTwo(Math.max(0.5, heightCm * ratio))
      : p.widthCm;
    updateGroup(group.groupId, {
      widthCm,
      heightCm,
      effectiveDpi: computeEffectiveDpi(
        p.naturalWidth,
        p.naturalHeight,
        widthCm,
        heightCm,
      ),
    });
  };

  const phaseLabel =
    phase === 'downloading'
      ? 'Descargando modelo IA...'
      : 'Recortando con IA...';

  return (
    <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-200 bg-white text-zinc-900 transition-colors dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100">
      {/* Upload Section */}
      <div className="space-y-2.5 border-b border-zinc-200 p-3.5 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Imágenes y Pedidos
          </h2>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {designGroups.length} · {designs.length} pcs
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

        {/* Drag & Drop + Paste Zone */}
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
          className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-3 py-4 text-center transition ${
            isDraggingOver
              ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:border-sky-400 dark:text-sky-200'
              : 'border-zinc-300 bg-zinc-50 text-zinc-600 hover:border-zinc-400 hover:bg-zinc-100/80 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-950'
          }`}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:bg-zinc-800 dark:text-sky-400">
            <Upload className="h-4 w-4" />
          </div>
          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Arrastra, haz clic o pega (Ctrl+V)
          </p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            PNG, JPG, WEBP · Auto-trim integrado
          </p>
        </div>

        {/* Sports Names & Numbers Batch Generator button */}
        <button
          type="button"
          onClick={() => setIsNamesModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-200"
        >
          <Shirt className="h-4 w-4" />
          <span>Nombres y Números</span>
        </button>

        {/* Clipboard paste toast */}
        {pasteNotice && (
          <div className="flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-200">
            <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
            <span>{pasteNotice}</span>
          </div>
        )}

        {/* Auto-remove background switch */}
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950/70">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-500 dark:text-violet-400" />
            <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
              Quitar fondo IA al subir/pegar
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
          <div className="space-y-1.5 rounded-lg border border-violet-500/30 bg-violet-50 p-2.5 dark:bg-violet-950/30">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-medium text-violet-700 dark:text-violet-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" />
                {phaseLabel}
              </span>
              <span className="font-mono font-semibold text-violet-700 dark:text-violet-300">
                {progress}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-violet-500 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            {queuedDesignIds.length > 0 && (
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                {queuedDesignIds.length} en cola
              </p>
            )}
          </div>
        )}

        {/* AI Error Banner */}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-50 p-2 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
            <p className="flex-1 leading-snug">{error}</p>
            <button
              type="button"
              onClick={clearError}
              aria-label="Cerrar error"
              className="text-red-500 hover:text-red-700 dark:text-red-300 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Batch Actions Panel (shown when 1+ designs are checked) */}
      {activeCheckedIds.length > 0 && (
        <div className="space-y-2 border-b border-sky-500/30 bg-sky-50/90 p-3 dark:bg-sky-950/35">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-800 dark:text-sky-200">
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Acciones en lote ({activeCheckedIds.length})</span>
            </div>
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-[10px] font-semibold text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
            >
              {activeCheckedIds.length === designGroups.length
                ? 'Desmarcar'
                : 'Todos'}
            </button>
          </div>

          {/* Mismo ancho */}
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0.5}
              max={300}
              step={0.5}
              placeholder="Ancho cm"
              aria-label="Mismo ancho en cm"
              value={batchWidth}
              onChange={(e) => setBatchWidth(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-[11px] text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={handleApplyBatchWidth}
              className="shrink-0 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
            >
              Ancho
            </button>
          </div>

          {/* Mismas copias */}
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={200}
              placeholder="Copias"
              aria-label="Mismas copias"
              value={batchCopies}
              onChange={(e) => setBatchCopies(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-[11px] text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={handleApplyBatchCopies}
              className="shrink-0 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
            >
              Copias
            </button>
          </div>

          {/* Mismo pedido */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="Mismo pedido (ej. Juan)"
              aria-label="Mismo pedido"
              value={batchOrderTag}
              onChange={(e) => setBatchOrderTag(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-[11px] text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={handleApplyBatchOrderTag}
              className="shrink-0 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-500"
            >
              Aplicar
            </button>
          </div>

          {/* Quitar los elegidos */}
          <button
            type="button"
            onClick={handleRemoveChecked}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-500/35 bg-red-500/10 py-1.5 text-[11px] font-semibold text-red-600 transition hover:bg-red-500/20 dark:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Quitar los elegidos ({activeCheckedIds.length})</span>
          </button>
        </div>
      )}

      {/* Design Cards List */}
      <div className="flex-1 overflow-y-auto p-3">
        {designGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-zinc-400 dark:text-zinc-500">
            <ImagePlus className="h-7 w-7 opacity-40" />
            <p className="text-xs">
              Sube archivos o pega con <strong>Ctrl+V</strong> para armar tu
              pliego.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {designGroups.map((group) => {
              const item = group.primary;
              const isChecked = activeCheckedIds.includes(group.groupId);
              const maxW = roundOne(printPxToCm(item.naturalWidth, PRINT_DPI));
              const maxH = roundOne(printPxToCm(item.naturalHeight, PRINT_DPI));
              const quality = getDpiQualityLevel(item.effectiveDpi);

              const qualityBadge =
                quality === 'optimal'
                  ? {
                      dot: 'bg-emerald-500',
                      text: 'text-emerald-700 dark:text-emerald-400',
                      label: 'Nítido',
                    }
                  : quality === 'acceptable'
                    ? {
                        dot: 'bg-amber-500',
                        text: 'text-amber-700 dark:text-amber-400',
                        label: 'Aceptable',
                      }
                    : {
                        dot: 'bg-red-500',
                        text: 'text-red-600 dark:text-red-400',
                        label: 'Baja res.',
                      };

              return (
                <li
                  key={group.groupId}
                  onClick={() => selectDesign(item.id)}
                  className={`space-y-2 rounded-xl border p-2.5 transition ${
                    group.isSelected
                      ? 'border-sky-500/70 bg-sky-50/70 dark:bg-sky-500/10'
                      : 'border-zinc-200 bg-zinc-50/80 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/50 dark:hover:border-zinc-700'
                  }`}
                >
                  {/* Top row: checkbox + thumb + name + delete */}
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleGroupChecked(group.groupId)}
                      aria-label={`Seleccionar ${item.name}`}
                      className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer accent-sky-500"
                    />

                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-800">
                      <img
                        src={item.src}
                        alt={item.name}
                        className="h-full w-full object-contain"
                      />
                      {group.isProcessingAny && (
                        <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70">
                          <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.name}
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeGroups([group.groupId]);
                          }}
                          title="Eliminar diseño y copias"
                          aria-label={`Eliminar ${item.name}`}
                          className="rounded p-0.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Crisp max size indicator at 300 DPI */}
                      <div
                        className={`mt-0.5 flex items-center gap-1.5 text-[10px] font-medium ${qualityBadge.text}`}
                      >
                        <span
                          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${qualityBadge.dot}`}
                        />
                        <span className="truncate">
                          {qualityBadge.label} · hasta {maxW} × {maxH} cm
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Compact W / H / Copies stepper row */}
                  <div
                    className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-1.5 py-1 dark:border-zinc-700 dark:bg-zinc-900">
                      <span className="text-[10px] text-zinc-400">An</span>
                      <input
                        type="number"
                        min={0.5}
                        max={300}
                        step={0.5}
                        aria-label="Ancho en cm"
                        value={item.widthCm}
                        onChange={(e) =>
                          handleCardWidthChange(group, e.target.value)
                        }
                        className="w-full bg-transparent text-right font-mono text-[11px] text-zinc-900 outline-none dark:text-zinc-100"
                      />
                    </label>

                    <label className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-1.5 py-1 dark:border-zinc-700 dark:bg-zinc-900">
                      <span className="text-[10px] text-zinc-400">Al</span>
                      <input
                        type="number"
                        min={0.5}
                        max={500}
                        step={0.5}
                        aria-label="Alto en cm"
                        value={item.heightCm}
                        onChange={(e) =>
                          handleCardHeightChange(group, e.target.value)
                        }
                        className="w-full bg-transparent text-right font-mono text-[11px] text-zinc-900 outline-none dark:text-zinc-100"
                      />
                    </label>

                    {/* Copy stepper: - [3] + */}
                    <div className="flex items-center rounded-md border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
                      <button
                        type="button"
                        onClick={() =>
                          setGroupCopies(group.groupId, group.count - 1)
                        }
                        disabled={group.count <= 1}
                        aria-label="Restar copia"
                        className="px-1.5 py-1 text-zinc-500 transition hover:text-zinc-900 disabled:opacity-35 dark:text-zinc-400 dark:hover:text-white"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[1.5rem] text-center font-mono text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                        {group.count}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setGroupCopies(group.groupId, group.count + 1)
                        }
                        aria-label="Sumar copia"
                        className="px-1.5 py-1 text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Order tag + Llenar hueco */}
                  <div
                    className="flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-1 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900">
                      <Tag className="h-3 w-3 shrink-0 text-zinc-400" />
                      <input
                        type="text"
                        placeholder="Pedido (ej. Juan)"
                        aria-label="Etiqueta de pedido"
                        value={item.orderTag ?? ''}
                        onChange={(e) =>
                          updateGroup(group.groupId, {
                            orderTag: e.target.value || undefined,
                          })
                        }
                        className="w-full bg-transparent text-[11px] text-zinc-800 placeholder:text-zinc-400 outline-none dark:text-zinc-200"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        fillGapWithGroup(group.groupId);
                      }}
                      title="Llenar espacio disponible del pliego con copias de este diseño"
                      className="flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <Grid2x2Plus className="h-3 w-3" />
                      <span>Llenar hueco</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {isNamesModalOpen && (
        <NamesNumbersModal onClose={() => setIsNamesModalOpen(false)} />
      )}
    </aside>
  );
}

export default LeftSidebar;
