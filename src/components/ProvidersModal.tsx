import {
  Building2,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  useSheetStore,
  type PrintProvider,
} from '../store/useSheetStore';
import {
  calculateUsedHeightCm,
  computeBillableMeters,
} from '../utils/nesting';

export interface ProvidersModalProps {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return `$${value.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ProvidersModal({ onClose }: ProvidersModalProps) {
  const providers = useSheetStore((state) => state.providers);
  const selectedProviderId = useSheetStore((state) => state.selectedProviderId);
  const designs = useSheetStore((state) => state.designs);
  const selectProvider = useSheetStore((state) => state.selectProvider);
  const addProvider = useSheetStore((state) => state.addProvider);
  const updateProvider = useSheetStore((state) => state.updateProvider);
  const removeProvider = useSheetStore((state) => state.removeProvider);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [widthCm, setWidthCm] = useState('58');
  const [pricePerMeter, setPricePerMeter] = useState('12');
  const [minBillableMeters, setMinBillableMeters] = useState('1');

  const usedHeightCm = useMemo(
    () => calculateUsedHeightCm(designs),
    [designs],
  );

  const comparisons = useMemo(() => {
    const list = providers.map((provider) => {
      const billableMeters = computeBillableMeters(
        usedHeightCm,
        provider.minBillableMeters,
      );
      const totalCost = billableMeters * provider.pricePerMeter;
      const costPerCopy = designs.length > 0 ? totalCost / designs.length : 0;
      return {
        provider,
        billableMeters,
        totalCost,
        costPerCopy,
      };
    });

    const minCost = list.reduce(
      (min, item) => Math.min(min, item.totalCost),
      Infinity,
    );

    return list.map((item) => ({
      ...item,
      isCheapest: item.totalCost === minCost && list.length > 1,
    }));
  }, [designs.length, providers, usedHeightCm]);

  const startEdit = (provider: PrintProvider) => {
    setEditingId(provider.id);
    setName(provider.name);
    setWidthCm(String(provider.widthCm));
    setPricePerMeter(String(provider.pricePerMeter));
    setMinBillableMeters(String(provider.minBillableMeters));
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setWidthCm('58');
    setPricePerMeter('12');
    setMinBillableMeters('1');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    const w = Number(widthCm);
    const p = Number(pricePerMeter);
    const m = Number(minBillableMeters);

    if (!cleanName || !Number.isFinite(w) || w < 10 || !Number.isFinite(p) || p < 0 || !Number.isFinite(m) || m <= 0) {
      return;
    }

    if (editingId) {
      updateProvider(editingId, {
        name: cleanName,
        widthCm: w,
        pricePerMeter: p,
        minBillableMeters: m,
      });
    } else {
      addProvider({
        name: cleanName,
        widthCm: w,
        pricePerMeter: p,
        minBillableMeters: m,
      });
    }
    resetForm();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Comparar y administrar proveedores"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Comparar proveedores de impresión
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Largo actual del pliego: {(usedHeightCm / 100).toFixed(2).replace('.', ',')} m · {designs.length} copias
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Provider Comparison List */}
          <div className="space-y-2.5">
            {comparisons.map(
              ({ provider, billableMeters, totalCost, costPerCopy, isCheapest }) => {
                const isSelected = provider.id === selectedProviderId;
                return (
                  <div
                    key={provider.id}
                    onClick={() => selectProvider(provider.id)}
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-500/10'
                        : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">
                          {provider.name}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                            <Check className="h-2.5 w-2.5" />
                            Activo
                          </span>
                        )}
                        {isCheapest && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Más económico
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Ancho {provider.widthCm} cm · {formatMoney(provider.pricePerMeter)}/m · Mín. {provider.minBillableMeters} m (te cobran {billableMeters} m)
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-sm font-extrabold text-zinc-900 dark:text-white">
                          {formatMoney(totalCost)}
                        </p>
                        {designs.length > 0 && (
                          <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                            {formatMoney(costPerCopy)} / copia
                          </p>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => startEdit(provider)}
                          title="Editar proveedor"
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {providers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeProvider(provider.id)}
                            title="Eliminar proveedor"
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              },
            )}
          </div>

          {/* Add / Edit Provider Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/70"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                {editingId ? 'Editar proveedor' : 'Agregar nuevo proveedor'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] text-zinc-500 hover:underline"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Nombre del proveedor
                </span>
                <input
                  type="text"
                  required
                  placeholder="Ej. Taller DTF Centro"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Ancho de rollo (cm)
                </span>
                <input
                  type="number"
                  min={10}
                  max={300}
                  step={0.5}
                  required
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Precio por metro ($)
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  required
                  value={pricePerMeter}
                  onChange={(e) => setPricePerMeter(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Cobro mínimo (metros)
                </span>
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.1}
                  required
                  value={minBillableMeters}
                  onChange={(e) => setMinBillableMeters(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </label>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {editingId ? 'Guardar cambios' : 'Agregar proveedor'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default ProvidersModal;
