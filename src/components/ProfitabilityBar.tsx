import {
  Building2,
  ChevronDown,
  Grid2x2Plus,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getDesignGroupId,
  useSheetStore,
  type DesignItem,
} from '../store/useSheetStore';
import {
  calculateUsedHeightCm,
  computeBillableMeters,
  fillRemainingMeter,
} from '../utils/nesting';

export interface ProfitabilityBarProps {
  onOpenProviders: () => void;
  isFillPanelOpen: boolean;
  setIsFillPanelOpen: (open: boolean) => void;
}

function formatNumberEs(value: number, decimals = 2): string {
  return value.toLocaleString('es-CO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCop(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')}`;
}

export function ProfitabilityBar({
  onOpenProviders,
  isFillPanelOpen,
  setIsFillPanelOpen,
}: ProfitabilityBarProps) {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const providers = useSheetStore((state) => state.providers);
  const selectedProviderId = useSheetStore((state) => state.selectedProviderId);
  const setDesigns = useSheetStore((state) => state.setDesigns);
  const updateSheetConfig = useSheetStore((state) => state.updateSheetConfig);

  const [targetMeters, setTargetMeters] = useState<0.5 | 1.0>(1.0);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [lastAddedFeedback, setLastAddedFeedback] = useState<string | null>(
    null,
  );

  const activeProvider = useMemo(
    () =>
      providers.find((p) => p.id === selectedProviderId) ?? providers[0],
    [providers, selectedProviderId],
  );

  const uniqueGroups = useMemo(() => {
    const map = new Map<string, DesignItem>();
    for (const item of designs) {
      const gid = getDesignGroupId(item);
      if (!map.has(gid)) map.set(gid, item);
    }
    return Array.from(map.entries()).map(([groupId, item]) => ({
      groupId,
      item,
    }));
  }, [designs]);

  // Default to all available design groups if none manually toggled yet.
  const effectiveSelectedIds = useMemo(() => {
    const valid = new Set(uniqueGroups.map((g) => g.groupId));
    const filtered = selectedGroupIds.filter((id) => valid.has(id));
    if (filtered.length > 0) return filtered;
    return uniqueGroups.map((g) => g.groupId);
  }, [selectedGroupIds, uniqueGroups]);

  const metrics = useMemo(() => {
    const usedHeightCm = calculateUsedHeightCm(designs);
    const usedMeters = usedHeightCm / 100;
    const minMeters = activeProvider?.minBillableMeters ?? 1.0;
    const billableMeters =
      designs.length > 0
        ? computeBillableMeters(usedHeightCm, minMeters)
        : minMeters;

    const paidAreaCm2 = sheetConfig.widthCm * (billableMeters * 100);
    const designsAreaCm2 = designs.reduce(
      (sum, d) => sum + Math.max(0, d.widthCm * d.heightCm),
      0,
    );
    const utilizationPercent =
      paidAreaCm2 > 0
        ? Math.min(100, (designsAreaCm2 / paidAreaCm2) * 100)
        : 0;

    const pricePerMeter = activeProvider?.pricePerMeter ?? 35000;
    const totalCost = designs.length > 0 ? billableMeters * pricePerMeter : 0;
    const costPerCopy = designs.length > 0 ? totalCost / designs.length : 0;

    return {
      usedMeters,
      billableMeters,
      utilizationPercent,
      totalCopies: designs.length,
      totalCost,
      costPerCopy,
    };
  }, [activeProvider, designs, sheetConfig.widthCm]);

  const toggleGroupSelection = (groupId: string) => {
    setSelectedGroupIds((prev) => {
      const base =
        prev.length === 0 ? uniqueGroups.map((g) => g.groupId) : prev;
      return base.includes(groupId)
        ? base.filter((id) => id !== groupId)
        : [...base, groupId];
    });
  };

  const handleCompleteMeter = () => {
    if (uniqueGroups.length === 0 || effectiveSelectedIds.length === 0) return;

    const result = fillRemainingMeter(
      sheetConfig,
      designs,
      targetMeters,
      effectiveSelectedIds,
    );

    if (result.addedCount > 0) {
      if (sheetConfig.heightCm < targetMeters * 100) {
        updateSheetConfig({ heightCm: targetMeters * 100 });
      }
      setDesigns(result.designs);
      setLastAddedFeedback(
        `+${result.addedCount} ${
          result.addedCount === 1 ? 'copia sumada' : 'copias sumadas'
        } hasta ${formatNumberEs(targetMeters)} m`,
      );
    } else {
      setLastAddedFeedback(
        `No caben más copias dentro de ${formatNumberEs(targetMeters)} m.`,
      );
    }
  };

  return (
    <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50/95 px-4 py-2 text-zinc-900 backdrop-blur transition-colors dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-100">
      {/* KPI Metrics Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        {/* LARGO */}
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Largo
          </p>
          <p className="font-mono text-xs font-extrabold text-zinc-900 dark:text-white">
            {formatNumberEs(metrics.usedMeters)} m
          </p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            Te cobran {formatNumberEs(metrics.billableMeters, metrics.billableMeters % 1 === 0 ? 0 : 2)} m
          </p>
        </div>

        <div className="hidden h-7 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

        {/* HOJA */}
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Hoja
          </p>
          <p className="font-mono text-xs font-extrabold text-zinc-900 dark:text-white">
            {sheetConfig.widthCm} cm
          </p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            de ancho
          </p>
        </div>

        <div className="hidden h-7 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

        {/* APROVECHAMIENTO */}
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Aprovechamiento
          </p>
          <p
            className={`font-mono text-xs font-extrabold ${
              metrics.utilizationPercent >= 65
                ? 'text-emerald-600 dark:text-emerald-400'
                : metrics.utilizationPercent >= 35
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatNumberEs(metrics.utilizationPercent, 1)}%
          </p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            del área pagada
          </p>
        </div>

        <div className="hidden h-7 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

        {/* COPIAS */}
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Copias
          </p>
          <p className="font-mono text-xs font-extrabold text-zinc-900 dark:text-white">
            {metrics.totalCopies}
          </p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            en pliego
          </p>
        </div>

        <div className="hidden h-7 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

        {/* COSTO & COSTO POR COPIA */}
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Costo estimado
          </p>
          <p className="font-mono text-xs font-extrabold text-sky-700 dark:text-sky-300">
            {formatCop(metrics.totalCost)}
          </p>
          <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
            {formatCop(metrics.costPerCopy)} / copia
          </p>
        </div>
      </div>

      {/* Action Buttons: Completar el metro & Comparar proveedores */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenProviders}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          <Building2 className="h-3.5 w-3.5 text-sky-500" />
          <span>Comparar proveedores</span>
        </button>

        <div className="relative">
          <button
            type="button"
            disabled={uniqueGroups.length === 0}
            onClick={() => {
              setLastAddedFeedback(null);
              setIsFillPanelOpen(!isFillPanelOpen);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40 dark:text-amber-200"
          >
            <Grid2x2Plus className="h-3.5 w-3.5" />
            <span>Completar el metro</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                isFillPanelOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Dropdown Panel: Completar el metro */}
          {isFillPanelOpen && (
            <div className="absolute right-0 mt-2 w-80 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                  Completar espacio pagado
                </h3>
                <button
                  type="button"
                  onClick={() => setIsFillPanelOpen(false)}
                  className="rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Target buttons: 0.50m vs 1.00m */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTargetMeters(0.5)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                    targetMeters === 0.5
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400'
                  }`}
                >
                  Medio metro (0,50 m)
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMeters(1.0)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                    targetMeters === 1.0
                      ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400'
                  }`}
                >
                  Metro (1,00 m)
                </button>
              </div>

              {/* Design checkboxes */}
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Diseños para rellenar
                </p>
                {uniqueGroups.map(({ groupId, item }) => {
                  const checked = effectiveSelectedIds.includes(groupId);
                  return (
                    <label
                      key={groupId}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGroupSelection(groupId)}
                        className="h-3.5 w-3.5 accent-amber-500"
                      />
                      <img
                        src={item.src}
                        alt={item.name}
                        className="h-6 w-6 rounded object-contain"
                      />
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-800 dark:text-zinc-200">
                        {item.name}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {item.widthCm}×{item.heightCm}
                      </span>
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleCompleteMeter}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
              >
                <Grid2x2Plus className="h-3.5 w-3.5" />
                <span>
                  Completar hasta {formatNumberEs(targetMeters)} m
                </span>
              </button>

              {lastAddedFeedback && (
                <p className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-center text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {lastAddedFeedback}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProfitabilityBar;
