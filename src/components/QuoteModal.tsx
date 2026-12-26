import {
  Calculator,
  Check,
  Copy,
  MessageCircle,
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
} from '../utils/nesting';

export interface QuoteModalProps {
  onClose: () => void;
}

type PricingStrategy = 'margin' | 'fixed-meter' | 'fixed-unit';

function formatMoney(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')} COP`;
}

export function QuoteModal({ onClose }: QuoteModalProps) {
  const sheetConfig = useSheetStore((state) => state.sheetConfig);
  const designs = useSheetStore((state) => state.designs);
  const providers = useSheetStore((state) => state.providers);
  const selectedProviderId = useSheetStore((state) => state.selectedProviderId);

  const [strategy, setStrategy] = useState<PricingStrategy>('margin');
  const [marginPercent, setMarginPercent] = useState(50);
  const [fixedPricePerMeter, setFixedPricePerMeter] = useState(55000);
  const [fixedPricePerUnit, setFixedPricePerUnit] = useState(4500);
  const [extraCost, setExtraCost] = useState(0);
  const [extraLabel, setExtraLabel] = useState('Diseño / Estampado');
  const [clientName, setClientName] = useState('');
  const [validity, setValidity] = useState('7 días');
  const [copied, setCopied] = useState(false);

  const activeProvider = useMemo(
    () =>
      providers.find((p) => p.id === selectedProviderId) ?? providers[0],
    [providers, selectedProviderId],
  );

  const groupedDesigns = useMemo(() => {
    const map = new Map<string, { primary: DesignItem; count: number }>();
    for (const item of designs) {
      const gid = getDesignGroupId(item);
      const existing = map.get(gid);
      if (existing) existing.count++;
      else map.set(gid, { primary: item, count: 1 });
    }
    return Array.from(map.values());
  }, [designs]);

  const quote = useMemo(() => {
    const usedHeightCm = calculateUsedHeightCm(designs);
    const minMeters = activeProvider?.minBillableMeters ?? 1.0;
    const billableMeters =
      designs.length > 0
        ? computeBillableMeters(usedHeightCm, minMeters)
        : minMeters;
    const baseSheetCost =
      designs.length > 0
        ? billableMeters * (activeProvider?.pricePerMeter ?? 35000)
        : 0;

    const safeExtra = Math.max(0, Number.isFinite(extraCost) ? extraCost : 0);
    const totalProductionCost = baseSheetCost + safeExtra;
    const totalCopies = designs.length;

    let saleTotal = 0;
    if (strategy === 'margin') {
      saleTotal = totalProductionCost * (1 + Math.max(0, marginPercent) / 100);
    } else if (strategy === 'fixed-meter') {
      saleTotal =
        billableMeters * Math.max(0, fixedPricePerMeter) + safeExtra;
    } else {
      saleTotal = totalCopies * Math.max(0, fixedPricePerUnit) + safeExtra;
    }

    const netProfit = saleTotal - totalProductionCost;
    const unitSalePrice = totalCopies > 0 ? saleTotal / totalCopies : 0;

    return {
      billableMeters,
      totalCopies,
      totalProductionCost,
      netProfit,
      saleTotal,
      unitSalePrice,
    };
  }, [
    activeProvider?.minBillableMeters,
    activeProvider?.pricePerMeter,
    designs,
    extraCost,
    fixedPricePerMeter,
    fixedPricePerUnit,
    marginPercent,
    strategy,
  ]);

  const whatsappMessage = useMemo(() => {
    const modality =
      sheetConfig.modality === 'sublimation'
        ? 'Sublimación'
        : sheetConfig.modality === 'uv'
          ? 'DTF UV'
          : 'DTF';
    const greeting = clientName.trim()
      ? `¡Hola ${clientName.trim()}! 👋`
      : '¡Hola! 👋';

    const lines = [
      `${greeting} Aquí tienes la cotización de tu trabajo en *${modality}* (300 DPI):`,
      '',
      `📏 *Pliego:* ${sheetConfig.widthCm} cm de ancho · ${quote.billableMeters.toFixed(2).replace('.', ',')} m`,
      `📦 *Total de piezas:* ${quote.totalCopies} copias`,
    ];

    if (groupedDesigns.length > 0) {
      lines.push('', '🎨 *Detalle de diseños:*');
      for (const { primary, count } of groupedDesigns) {
        const tag = primary.orderTag ? ` [${primary.orderTag}]` : '';
        lines.push(
          `• ${primary.name}${tag} — ${primary.widthCm}×${primary.heightCm} cm × ${count} u.`,
        );
      }
    }

    if (extraCost > 0) {
      lines.push(
        '',
        `➕ *Adicional (${extraLabel.trim() || 'Extra'}):* ${formatMoney(extraCost)}`,
      );
    }

    lines.push(
      '',
      `💰 *Total:* ${formatMoney(quote.saleTotal)}`,
      `🏷️ *Precio por unidad:* ${formatMoney(quote.unitSalePrice)}`,
      `⏳ *Validez:* ${validity.trim() || '7 días'}`,
      '',
      '¡Quedo atento para confirmar y pasar a producción! 🚀',
    );

    return lines.join('\n');
  }, [
    clientName,
    extraCost,
    extraLabel,
    groupedDesigns,
    quote.billableMeters,
    quote.saleTotal,
    quote.totalCopies,
    quote.unitSalePrice,
    sheetConfig.modality,
    sheetConfig.widthCm,
    validity,
  ]);

  const handleCopyQuote = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cotizador de trabajo ImpriFit"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Cotizar este trabajo
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Proveedor base: {activeProvider?.name ?? 'Estándar'} ·{' '}
                {quote.totalCopies} copias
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
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Pricing strategy tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            {[
              { id: 'margin', label: 'Margen (%)' },
              { id: 'fixed-meter', label: 'Precio / metro' },
              { id: 'fixed-unit', label: 'Precio / unidad' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStrategy(tab.id as PricingStrategy)}
                className={`rounded-lg py-1.5 font-semibold transition ${
                  strategy === tab.id
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Controls grid */}
          <div className="grid gap-3 sm:grid-cols-2">
            {strategy === 'margin' && (
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Margen de ganancia (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step={5}
                  value={marginPercent}
                  onChange={(e) => setMarginPercent(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </label>
            )}

            {strategy === 'fixed-meter' && (
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Precio de venta por metro (COP $)
                </span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={fixedPricePerMeter}
                  onChange={(e) =>
                    setFixedPricePerMeter(Number(e.target.value) || 0)
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </label>
            )}

            {strategy === 'fixed-unit' && (
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Precio de venta por unidad (COP $)
                </span>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={fixedPricePerUnit}
                  onChange={(e) =>
                    setFixedPricePerUnit(Number(e.target.value) || 0)
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </label>
            )}

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Costo adicional (COP $) — opcional
              </span>
              <input
                type="number"
                min={0}
                step={1000}
                value={extraCost}
                onChange={(e) => setExtraCost(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Nombre del cliente
              </span>
              <input
                type="text"
                placeholder="Ej. Juan Pérez"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Validez de la cotización
              </span>
              <input
                type="text"
                placeholder="Ej. 7 días"
                value={validity}
                onChange={(e) => setValidity(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </label>

            {extraCost > 0 && (
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Concepto del adicional
                </span>
                <input
                  type="text"
                  placeholder="Diseño, envío o estampado"
                  value={extraLabel}
                  onChange={(e) => setExtraLabel(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </label>
            )}
          </div>

          {/* Financial Breakdown Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-[10px] font-semibold uppercase text-zinc-500">
                Costo producción
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {formatMoney(quote.totalProductionCost)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 dark:bg-emerald-950/30">
              <p className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                Ganancia neta
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {formatMoney(quote.netProfit)}
              </p>
            </div>

            <div className="rounded-xl border border-sky-500/30 bg-sky-50 p-3 dark:bg-sky-950/30">
              <p className="text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">
                Precio venta total
              </p>
              <p className="mt-1 font-mono text-sm font-extrabold text-sky-700 dark:text-sky-200">
                {formatMoney(quote.saleTotal)}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-[10px] font-semibold uppercase text-zinc-500">
                Venta / unidad
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {formatMoney(quote.unitSalePrice)}
              </p>
            </div>
          </div>

          {/* WhatsApp message preview */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Vista previa del mensaje
            </p>
            <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-sans text-xs leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {whatsappMessage}
            </pre>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 bg-zinc-50 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          <button
            type="button"
            onClick={() => void handleCopyQuote()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-500" />
                <span>¡Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Copiar cotización para WhatsApp</span>
              </>
            )}
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-4 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Enviar por WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export default QuoteModal;
