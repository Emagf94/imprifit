import {
  Crown,
  Download,
  LayoutGrid,
  Loader2,
  Ruler,
  Scissors,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAutoNesting } from '../hooks/useAutoNesting';
import { isSuperAdminEmail } from '../lib/firebase';
import { useAuthStore } from '../store/useAuthStore';
import { useSheetStore } from '../store/useSheetStore';
import {
  calculateSheetUtilization,
  calculateUsedHeightCm,
  type NestingMode,
  type NestingResult,
} from '../utils/nesting';

interface SheetPreset {
  id: 'dtf' | 'a3' | 'a4' | 'custom';
  label: string;
  widthCm?: number;
  heightCm?: number;
}

const SHEET_PRESETS: SheetPreset[] = [
  { id: 'dtf', label: 'DTF 58 × 100 cm', widthCm: 58, heightCm: 100 },
  { id: 'a3', label: 'A3 29.7 × 42 cm', widthCm: 29.7, heightCm: 42 },
  { id: 'a4', label: 'A4 21 × 29.7 cm', widthCm: 21, heightCm: 29.7 },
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
  onOpenAccount?: () => void;
  onOpenSuperAdmin?: () => void;
  isExporting?: boolean;
}

function detectPresetId(widthCm: number, heightCm: number): SheetPreset['id'] {
  const match = SHEET_PRESETS.find(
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
  onOpenAccount,
  onOpenSuperAdmin,
  isExporting = false,
}: TopToolbarProps) {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const updateSheetConfig = useSheetStore((state) => state.updateSheetConfig);
  const user = useAuthStore((state) => state.user);

  const { mode, setMode, isNesting, progress, runAutoNest } = useAutoNesting();
  const [forceCustomMode, setForceCustomMode] = useState(false);

  const activePresetId: SheetPreset['id'] = forceCustomMode
    ? 'custom'
    : detectPresetId(sheetConfig.widthCm, sheetConfig.heightCm);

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

  const handlePresetChange = (presetId: SheetPreset['id']) => {
    if (presetId === 'custom') {
      setForceCustomMode(true);
      return;
    }

    setForceCustomMode(false);
    const preset = SHEET_PRESETS.find((item) => item.id === presetId);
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
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-2.5 text-slate-100 backdrop-blur">
      {/* Brand + Sheet Presets */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5 pr-2">
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-slate-950 p-1 ring-1 ring-slate-700/80">
            <img
              src="/logo-imprifit.png"
              alt="Logo ImpriFit"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-none tracking-tight text-white">
              ImpriFit
            </h1>
            <p className="mt-0.5 text-[10px] font-medium text-slate-400">
              100% Offline · 300 DPI
            </p>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800" />

        {/* Preset selector */}
        <label className="flex items-center gap-2 text-xs text-slate-400">
          <span className="hidden sm:inline">Pliego</span>
          <select
            value={activePresetId}
            onChange={(e) =>
              handlePresetChange(e.target.value as SheetPreset['id'])
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none transition focus:border-sky-500"
          >
            {SHEET_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        {/* Custom sheet size inputs */}
        {activePresetId === 'custom' && (
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 py-1 text-xs">
            <input
              type="number"
              min={5}
              max={300}
              step={0.5}
              aria-label="Ancho del pliego en cm"
              value={sheetConfig.widthCm}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (Number.isFinite(value) && value >= 5) {
                  updateSheetConfig({ widthCm: value });
                }
              }}
              className="w-14 bg-transparent text-right font-mono text-xs text-slate-100 outline-none"
            />
            <span className="text-slate-500">×</span>
            <input
              type="number"
              min={5}
              max={500}
              step={0.5}
              aria-label="Alto del pliego en cm"
              value={sheetConfig.heightCm}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (Number.isFinite(value) && value >= 5) {
                  updateSheetConfig({ heightCm: value });
                }
              }}
              className="w-14 bg-transparent text-right font-mono text-xs text-slate-100 outline-none"
            />
            <span className="text-[11px] text-slate-500">cm</span>
          </div>
        )}

        {/* Margin selector */}
        <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-400">
          <Ruler className="h-3.5 w-3.5 text-slate-500" />
          <span>Margen</span>
          <input
            type="number"
            min={0}
            max={10}
            step={0.1}
            aria-label="Margen entre piezas en cm"
            value={sheetConfig.marginCm}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (Number.isFinite(value) && value >= 0) {
                updateSheetConfig({ marginCm: value, spacingCm: value });
              }
            }}
            className="w-12 bg-transparent text-right font-mono text-xs text-slate-100 outline-none"
          />
          <span className="text-[11px] text-slate-500">cm</span>
        </label>

        {/* Background preview switcher */}
        <div
          className="hidden items-center rounded-lg border border-slate-800 bg-slate-950/70 p-0.5 xl:flex"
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
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right actions: Utilization, Used Length, Nesting Mode, Auto-Nest, Export */}
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Utilization indicator */}
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5">
          <div className="text-[11px] text-slate-400">Uso</div>
          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${Math.min(100, utilizationPercent)}%` }}
            />
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-300">
            {utilizationPercent.toFixed(1)}%
          </span>
        </div>

        {/* Used roll height + quick trim */}
        {canTrimSheetHeight && (
          <button
            type="button"
            onClick={handleTrimHeight}
            title={`Recortar alto del pliego a ${recommendedHeightCm} cm para ahorrar rollo`}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/20"
          >
            <Scissors className="h-3 w-3" />
            <span>Ajustar a {recommendedHeightCm} cm</span>
          </button>
        )}

        {/* Nesting mode selector (both modes available for the user to choose) */}
        <div
          className="flex items-center rounded-lg border border-slate-800 bg-slate-950/70 p-0.5"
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
                      ? 'bg-sky-500/20 text-sky-200 shadow-sm ring-1 ring-sky-500/40'
                      : 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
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
          className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isNesting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Optimizando {progress}%</span>
            </>
          ) : (
            <>
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Auto-Acomodar</span>
            </>
          )}
        </button>

        {/* Export PNG 300 DPI */}
        <button
          type="button"
          onClick={onExport}
          disabled={designs.length === 0 || isExporting}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isExporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span>{isExporting ? 'Exportando...' : 'Exportar PNG 300 DPI'}</span>
        </button>

        {/* Super Admin shortcut (only visible to emagf94@gmail.com) */}
        {isSuperAdminEmail(user?.email) && onOpenSuperAdmin && (
          <button
            type="button"
            onClick={onOpenSuperAdmin}
            title="Panel Super Usuario (Licencias Firebase)"
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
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
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
        >
          {user && user.plan !== 'free' ? (
            <Crown className="h-3.5 w-3.5 text-amber-400" />
          ) : (
            <User className="h-3.5 w-3.5 text-slate-400" />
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
