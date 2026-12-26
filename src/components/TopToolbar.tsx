import {
  Calculator,
  Crown,
  Download,
  FileText,
  FlipHorizontal2,
  FolderOpen,
  LayoutGrid,
  Loader2,
  Moon,
  Redo2,
  Ruler,
  Save,
  Scissors,
  Shield,
  Sparkles,
  Sun,
  Tag,
  Undo2,
  User,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAutoNesting } from '../hooks/useAutoNesting';
import { useTheme } from '../hooks/useTheme';
import { isSuperAdminEmail } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { useSheetStore, type PrintModality } from '../store/useSheetStore';
import {
  calculateSheetUtilization,
  calculateUsedHeightCm,
  type NestingMode,
  type NestingResult,
} from '../utils/nesting';

interface SheetPreset {
  id: string;
  label: string;
  widthCm?: number;
  heightCm?: number;
}

const DTF_PRESETS: SheetPreset[] = [
  { id: 'dtf-58x50', label: 'DTF 58 × 50 cm (Medio metro)', widthCm: 58, heightCm: 50 },
  { id: 'dtf-58x100', label: 'DTF 58 × 100 cm (1 metro)', widthCm: 58, heightCm: 100 },
  { id: 'dtf-58x200', label: 'DTF 58 × 200 cm (2 metros)', widthCm: 58, heightCm: 200 },
  { id: 'custom', label: 'Personalizado' },
];

const SUBLIMATION_PRESETS: SheetPreset[] = [
  { id: 'sub-a4', label: 'Hoja A4 (21 × 29.7 cm)', widthCm: 21, heightCm: 29.7 },
  { id: 'sub-a3', label: 'Hoja A3 (29.7 × 42 cm)', widthCm: 29.7, heightCm: 42 },
  { id: 'sub-a3plus', label: 'Hoja A3+ (32.9 × 48.3 cm)', widthCm: 32.9, heightCm: 48.3 },
  { id: 'sub-roll60', label: 'Rollo 60 × 100 cm', widthCm: 60, heightCm: 100 },
  { id: 'sub-roll110', label: 'Rollo 110 × 100 cm', widthCm: 110, heightCm: 100 },
  { id: 'custom', label: 'Personalizado' },
];

const UV_PRESETS: SheetPreset[] = [
  { id: 'uv-29x39', label: 'UV 29 × 39 cm (Principal)', widthCm: 29, heightCm: 39 },
  { id: 'uv-30x50', label: 'UV 30 × 50 cm (Medio metro)', widthCm: 30, heightCm: 50 },
  { id: 'uv-30x100', label: 'UV 30 × 100 cm (Rollo 30)', widthCm: 30, heightCm: 100 },
  { id: 'uv-60x100', label: 'UV 60 × 100 cm (Rollo 60)', widthCm: 60, heightCm: 100 },
  { id: 'uv-a3', label: 'Hoja A3 UV (29.7 × 42 cm)', widthCm: 29.7, heightCm: 42 },
  { id: 'custom', label: 'Personalizado' },
];

const BG_OPTIONS = [
  { value: 'transparent', label: 'Transparente' },
  { value: '#ffffff', label: 'Blanco' },
  { value: '#000000', label: 'Negro' },
] as const;

const NESTING_MODES: Array<{
  id: NestingMode;
  label: string;
  title: string;
}> = [
  {
    id: 'true-shape',
    label: 'Silueta',
    title:
      'Máximo ahorro: encaja piezas según su transparencia real y rotaciones de 0°/90°/180°/270°',
  },
  {
    id: 'fast-rect',
    label: 'Cajas',
    title:
      'Rápido (rectángulos): ideal para cortes rectos con guillotina o acomodo instantáneo',
  },
];

export interface TopToolbarProps {
  onNestingComplete?: (result: NestingResult) => void;
  onNestingError?: (message: string) => void;
  onExport?: () => void;
  onPrintWorkOrder?: () => void;
  onOpenQuote?: () => void;
  onSaveProject?: () => void;
  onOpenProjectFile?: (file: File) => void;
  onOpenAccount?: () => void;
  onOpenSuperAdmin?: () => void;
  isExporting?: boolean;
}

function detectPresetId(
  presets: SheetPreset[],
  widthCm: number,
  heightCm: number,
): string {
  const match = presets.find(
    (preset) =>
      preset.widthCm !== undefined &&
      preset.heightCm !== undefined &&
      Math.abs(preset.widthCm - widthCm) < 0.01 &&
      Math.abs(preset.heightCm - heightCm) < 0.01,
  );
  return match ? match.id : 'custom';
}

export function TopToolbar({
  onNestingComplete,
  onNestingError,
  onExport,
  onPrintWorkOrder,
  onOpenQuote,
  onSaveProject,
  onOpenProjectFile,
  onOpenAccount,
  onOpenSuperAdmin,
  isExporting = false,
}: TopToolbarProps) {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const updateSheetConfig = useSheetStore((state) => state.updateSheetConfig);
  const canUndo = useSheetStore((state) => state.past.length > 0);
  const canRedo = useSheetStore((state) => state.future.length > 0);
  const undo = useSheetStore((state) => state.undo);
  const redo = useSheetStore((state) => state.redo);
  const user = useAuthStore((state) => state.user);

  const { isDark, toggleTheme } = useTheme();
  const { mode, setMode, isNesting, progress, runAutoNest } = useAutoNesting();
  const [forceCustomMode, setForceCustomMode] = useState(false);
  const [widthDraft, setWidthDraft] = useState<string | null>(null);
  const [heightDraft, setHeightDraft] = useState<string | null>(null);
  const [marginDraft, setMarginDraft] = useState<string | null>(null);
  const [maxLenDraft, setMaxLenDraft] = useState<string | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);

  const modality: PrintModality = sheetConfig.modality ?? 'dtf';
  const activePresets =
    modality === 'sublimation'
      ? SUBLIMATION_PRESETS
      : modality === 'uv'
        ? UV_PRESETS
        : DTF_PRESETS;

  const activePresetId = forceCustomMode
    ? 'custom'
    : detectPresetId(activePresets, sheetConfig.widthCm, sheetConfig.heightCm);

  const utilizationPercent = useMemo(
    () => calculateSheetUtilization(sheetConfig, designs),
    [sheetConfig, designs],
  );

  const usedHeightCm = useMemo(
    () => calculateUsedHeightCm(designs),
    [designs],
  );

  const recommendedHeightCm =
    usedHeightCm > 0
      ? Math.max(5, Math.ceil((usedHeightCm + sheetConfig.marginCm) * 2) / 2)
      : sheetConfig.heightCm;

  const canTrimSheetHeight =
    designs.length > 0 &&
    usedHeightCm > 0 &&
    sheetConfig.heightCm - recommendedHeightCm >= 1;

  const handleModalityChange = (nextModality: PrintModality) => {
    if (nextModality === modality) return;
    setForceCustomMode(false);
    if (nextModality === 'dtf') {
      updateSheetConfig({
        modality: 'dtf',
        widthCm: 58,
        heightCm: 100,
        mirrorExport: false,
      });
    } else if (nextModality === 'sublimation') {
      updateSheetConfig({
        modality: 'sublimation',
        widthCm: 29.7,
        heightCm: 42,
        mirrorExport: true,
      });
    } else {
      updateSheetConfig({
        modality: 'uv',
        widthCm: 29,
        heightCm: 39,
        mirrorExport: false,
      });
    }
  };

  const handlePresetChange = (presetId: string) => {
    if (presetId === 'custom') {
      setForceCustomMode(true);
      return;
    }

    setForceCustomMode(false);
    const preset = activePresets.find((item) => item.id === presetId);
    if (preset && preset.widthCm && preset.heightCm) {
      updateSheetConfig({
        widthCm: preset.widthCm,
        heightCm: preset.heightCm,
      });
    }
  };

  const handleAutoNest = async () => {
    try {
      const result = await runAutoNest();
      if (result) {
        onNestingComplete?.(result);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudo completar el auto-acomodo.';
      onNestingError?.(message);
    }
  };

  const handleTrimHeight = () => {
    if (!canTrimSheetHeight) return;
    setForceCustomMode(true);
    updateSheetConfig({ heightCm: recommendedHeightCm });
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200 bg-white/95 px-4 py-2 text-zinc-900 backdrop-blur transition-colors dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100">
      {/* Brand + Modality Pills + Sheet Presets */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 pr-1">
          <img
            src="/logo-imprifit.png"
            alt="Logo ImpriFit"
            className="animate-logo-float h-10 w-10 object-contain"
          />
          <div>
            <h1 className="text-sm font-bold leading-none tracking-tight text-zinc-900 dark:text-white">
              ImpriFit
            </h1>
            <p className="mt-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
              100% Offline · 300 DPI
            </p>
          </div>
        </div>

        <div className="h-6 w-px bg-zinc-200 dark:bg-zinc-800" />

        {/* Modality selector pills: DTF | Sublimación */}
        <div
          className="flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
          role="group"
          aria-label="Modalidad de impresión"
        >
          <button
            type="button"
            onClick={() => handleModalityChange('dtf')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
              modality === 'dtf'
                ? 'bg-sky-500 text-white shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            DTF
          </button>
          <button
            type="button"
            onClick={() => handleModalityChange('sublimation')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
              modality === 'sublimation'
                ? 'bg-fuchsia-600 text-white shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            Sublimación
          </button>
          <button
            type="button"
            onClick={() => handleModalityChange('uv')}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
              modality === 'uv'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            UV
          </button>
        </div>

        {/* Preset selector */}
        <label className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <select
            aria-label="Tamaño de pliego"
            value={activePresetId}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-900 outline-none transition focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            {activePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        {/* Custom sheet size inputs */}
        {activePresetId === 'custom' && (
          <div className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950">
            <input
              type="text"
              inputMode="decimal"
              aria-label="Ancho del pliego en cm"
              value={widthDraft ?? String(sheetConfig.widthCm)}
              onFocus={(e) => {
                setWidthDraft(String(sheetConfig.widthCm));
                e.currentTarget.select();
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setWidthDraft(raw);
                const parsed = Number(raw.replace(',', '.'));
                if (
                  raw.trim() !== '' &&
                  Number.isFinite(parsed) &&
                  parsed >= 1 &&
                  parsed <= 300
                ) {
                  updateSheetConfig({ widthCm: Math.round(parsed * 100) / 100 });
                }
              }}
              onBlur={() => {
                if (widthDraft !== null) {
                  const parsed = Number(widthDraft.replace(',', '.'));
                  if (Number.isFinite(parsed) && parsed > 0) {
                    const clamped = Math.min(300, Math.max(1, Math.round(parsed * 100) / 100));
                    updateSheetConfig({ widthCm: clamped });
                  }
                }
                setWidthDraft(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setWidthDraft(null);
                  e.currentTarget.blur();
                }
              }}
              className="w-14 bg-transparent text-right font-mono text-xs text-zinc-900 outline-none dark:text-zinc-100"
            />
            <span className="text-zinc-400">×</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Alto del pliego en cm"
              value={heightDraft ?? String(sheetConfig.heightCm)}
              onFocus={(e) => {
                setHeightDraft(String(sheetConfig.heightCm));
                e.currentTarget.select();
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setHeightDraft(raw);
                const parsed = Number(raw.replace(',', '.'));
                if (
                  raw.trim() !== '' &&
                  Number.isFinite(parsed) &&
                  parsed >= 1 &&
                  parsed <= 1000
                ) {
                  updateSheetConfig({ heightCm: Math.round(parsed * 100) / 100 });
                }
              }}
              onBlur={() => {
                if (heightDraft !== null) {
                  const parsed = Number(heightDraft.replace(',', '.'));
                  if (Number.isFinite(parsed) && parsed > 0) {
                    const clamped = Math.min(1000, Math.max(1, Math.round(parsed * 100) / 100));
                    updateSheetConfig({ heightCm: clamped });
                  }
                }
                setHeightDraft(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setHeightDraft(null);
                  e.currentTarget.blur();
                }
              }}
              className="w-14 bg-transparent text-right font-mono text-xs text-zinc-900 outline-none dark:text-zinc-100"
            />
            <span className="text-[11px] text-zinc-500">cm</span>
          </div>
        )}

        {/* Mirror export switch (highlighted & active by default in Sublimación) */}
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(sheetConfig.mirrorExport)}
          onClick={() =>
            updateSheetConfig({ mirrorExport: !sheetConfig.mirrorExport })
          }
          title="Voltear horizontalmente el PNG final al exportar (Modo Espejo para sublimación)"
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
            sheetConfig.mirrorExport
              ? 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
              : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <FlipHorizontal2 className="h-3.5 w-3.5" />
          <span>Espejo</span>
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              sheetConfig.mirrorExport
                ? 'bg-fuchsia-500'
                : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          />
        </button>

        {/* Margin selector */}
        <label className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
          <Ruler className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden sm:inline">Margen</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Margen entre piezas en cm"
            value={marginDraft ?? String(sheetConfig.marginCm)}
            onFocus={(e) => {
              setMarginDraft(String(sheetConfig.marginCm));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setMarginDraft(raw);
              const parsed = Number(raw.replace(',', '.'));
              if (
                raw.trim() !== '' &&
                Number.isFinite(parsed) &&
                parsed >= 0 &&
                parsed <= 10
              ) {
                const rounded = Math.round(parsed * 100) / 100;
                updateSheetConfig({ marginCm: rounded, spacingCm: rounded });
              }
            }}
            onBlur={() => {
              if (marginDraft !== null) {
                const parsed = Number(marginDraft.replace(',', '.'));
                if (Number.isFinite(parsed)) {
                  const clamped = Math.min(10, Math.max(0, Math.round(parsed * 100) / 100));
                  updateSheetConfig({ marginCm: clamped, spacingCm: clamped });
                }
              }
              setMarginDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') {
                setMarginDraft(null);
                e.currentTarget.blur();
              }
            }}
            className="w-11 bg-transparent text-right font-mono text-xs text-zinc-900 outline-none dark:text-zinc-100"
          />
          <span className="text-[11px] text-zinc-500">cm</span>
        </label>

        {/* Max sheet length for auto-splitting into multiple sheets (0 = continuous) */}
        <label
          title="Largo máximo por pliego para auto-división (0 = rollo continuo sin dividir)"
          className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 lg:flex dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
        >
          <span>Máx/pliego</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Largo máximo por pliego en cm (0 para continuo)"
            value={maxLenDraft ?? String(sheetConfig.maxSheetLengthCm ?? 100)}
            onFocus={(e) => {
              setMaxLenDraft(String(sheetConfig.maxSheetLengthCm ?? 100));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setMaxLenDraft(raw);
              const parsed = Number(raw.replace(',', '.'));
              if (
                raw.trim() !== '' &&
                Number.isFinite(parsed) &&
                parsed >= 0 &&
                parsed <= 1000
              ) {
                updateSheetConfig({ maxSheetLengthCm: Math.round(parsed * 100) / 100 });
              }
            }}
            onBlur={() => {
              if (maxLenDraft !== null) {
                const parsed = Number(maxLenDraft.replace(',', '.'));
                if (Number.isFinite(parsed)) {
                  const clamped = Math.min(1000, Math.max(0, Math.round(parsed * 100) / 100));
                  updateSheetConfig({ maxSheetLengthCm: clamped });
                }
              }
              setMaxLenDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              else if (e.key === 'Escape') {
                setMaxLenDraft(null);
                e.currentTarget.blur();
              }
            }}
            className="w-12 bg-transparent text-right font-mono text-xs text-zinc-900 outline-none dark:text-zinc-100"
          />
          <span className="text-[11px] text-zinc-500">
            {(sheetConfig.maxSheetLengthCm ?? 100) === 0 ? 'cont.' : 'cm'}
          </span>
        </label>

        {/* Cut guides & order labels switch */}
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(sheetConfig.printCutGuidesAndLabels)}
          onClick={() =>
            updateSheetConfig({
              printCutGuidesAndLabels: !sheetConfig.printCutGuidesAndLabels,
            })
          }
          title="Imprimir etiquetas de pedido (3 mm) y guías sutiles de corte en el margen muerto"
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
            sheetConfig.printCutGuidesAndLabels
              ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
              : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <Tag className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Etiquetas y guías</span>
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              sheetConfig.printCutGuidesAndLabels
                ? 'bg-sky-500'
                : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          />
        </button>

        {/* Background preview switcher */}
        <div
          className="hidden items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 2xl:flex dark:border-zinc-800 dark:bg-zinc-950"
          role="group"
          aria-label="Fondo de vista previa"
        >
          {BG_OPTIONS.map((option) => {
            const active = sheetConfig.backgroundColor === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() =>
                  updateSheetConfig({ backgroundColor: option.value })
                }
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Global Undo / Redo */}
        <div
          className="flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
          role="group"
          aria-label="Deshacer y rehacer"
        >
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Deshacer (Ctrl+Z)"
            aria-label="Deshacer"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-700 transition hover:bg-zinc-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Rehacer (Ctrl+Y o Ctrl+Shift+Z)"
            aria-label="Rehacer"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-700 transition hover:bg-zinc-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Utilization indicator */}
        <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Uso</div>
          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300 dark:bg-emerald-400"
              style={{ width: `${Math.min(100, utilizationPercent)}%` }}
            />
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {utilizationPercent.toFixed(1)}%
          </span>
        </div>

        {/* Used roll height + quick trim */}
        {canTrimSheetHeight && (
          <button
            type="button"
            onClick={handleTrimHeight}
            title={`Recortar alto del pliego a ${recommendedHeightCm} cm para ahorrar rollo`}
            className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-200"
          >
            <Scissors className="h-3 w-3" />
            <span>{recommendedHeightCm} cm</span>
          </button>
        )}

        {/* Nesting mode selector */}
        <div
          className="flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
          role="group"
          aria-label="Modo de auto-acomodo"
        >
          {NESTING_MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.title}
                onClick={() => setMode(item.id)}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? item.id === 'true-shape'
                      ? 'bg-sky-500/15 text-sky-700 shadow-sm ring-1 ring-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {item.id === 'true-shape' ? (
                  <Sparkles className="h-3 w-3" />
                ) : (
                  <LayoutGrid className="h-3 w-3" />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Auto-Nest button */}
        <button
          type="button"
          onClick={() => void handleAutoNest()}
          disabled={designs.length === 0 || isNesting}
          className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40 dark:text-sky-200"
        >
          {isNesting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{progress}%</span>
            </>
          ) : (
            <>
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Auto-Acomodar</span>
            </>
          )}
        </button>

        {/* Hidden .pliego file input */}
        <input
          ref={projectFileInputRef}
          type="file"
          accept=".pliego,.zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onOpenProjectFile?.(file);
            e.target.value = '';
          }}
        />

        {/* Save / Open .pliego portable project buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onSaveProject}
            disabled={designs.length === 0}
            title="Guardar proyecto portable (.pliego)"
            className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Guardar .pliego</span>
          </button>

          <button
            type="button"
            onClick={() => projectFileInputRef.current?.click()}
            title="Abrir proyecto portable (.pliego)"
            className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Abrir .pliego</span>
          </button>
        </div>

        {/* Quote this job button */}
        <button
          type="button"
          onClick={onOpenQuote}
          disabled={designs.length === 0}
          title="Cotizar este trabajo con margen de ganancia y enviar por WhatsApp"
          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-300"
        >
          <Calculator className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Cotizar</span>
        </button>

        {/* Work Order PDF button */}
        <button
          type="button"
          onClick={onPrintWorkOrder}
          disabled={designs.length === 0}
          title="Imprimir o guardar Hoja de trabajo (PDF) con miniatura, medidas y pedidos"
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <FileText className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Hoja PDF</span>
        </button>

        {/* Export PNG 300 DPI */}
        <button
          type="button"
          onClick={onExport}
          disabled={designs.length === 0 || isExporting}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
        >
          {isExporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span>
            {isExporting
              ? 'Exportando...'
              : sheetConfig.mirrorExport
                ? 'Exportar Espejo'
                : 'Exportar 300 DPI'}
          </span>
        </button>

        {/* Light / Dark Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          title={isDark ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
          aria-label={isDark ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-amber-300 dark:hover:bg-zinc-700"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Super Admin shortcut */}
        {isSuperAdminEmail(user?.email) && onOpenSuperAdmin && (
          <button
            type="button"
            onClick={onOpenSuperAdmin}
            title="Panel Super Usuario (Licencias Firebase)"
            className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:text-amber-200"
          >
            <Shield className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
        )}

        {/* Account / Plan button */}
        <button
          type="button"
          onClick={onOpenAccount}
          title="Cuenta, plan y licencia"
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:bg-zinc-700 dark:hover:text-white"
        >
          {user && user.plan !== 'free' ? (
            <Crown className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
          ) : (
            <User className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
          )}
          <span className="hidden sm:inline">
            {user?.plan === 'lifetime'
              ? 'De por vida'
              : user?.plan === 'monthly'
                ? 'Pro'
                : 'Cuenta'}
          </span>
        </button>
      </div>
    </header>
  );
}

export default TopToolbar;
