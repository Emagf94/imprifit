import { AlertTriangle, Cpu, Info, Sparkles, Zap } from 'lucide-react';
import { useBgRemoval } from '../hooks/useBgRemoval';
import {
  BG_REMOVAL_MODELS,
  useSheetStore,
  type BgRemovalModelKey,
} from '../store/useSheetStore';

export interface BgModelSelectorProps {
  /** Compact variant for tight sidebars. */
  compact?: boolean;
}

const MODEL_OPTIONS: BgRemovalModelKey[] = ['lite', 'full'];

export function BgModelSelector({ compact = false }: BgModelSelectorProps) {
  const bgRemovalModel = useSheetStore((state) => state.bgRemovalModel);
  const setBgRemovalModel = useSheetStore((state) => state.setBgRemovalModel);
  const { executionBackend, webGpuSupported, isProcessing } = useBgRemoval();

  const isWebGpu =
    executionBackend === 'webgpu' ||
    (executionBackend === null && webGpuSupported === true);
  const isCpuOnly =
    executionBackend === 'wasm' ||
    (executionBackend === null && webGpuSupported === false);

  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-100">
      {/* Header + WebGPU / CPU hardware badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
          <Sparkles className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />
          <span>Motor de recorte IA</span>
        </span>

        <span
          title={
            isWebGpu
              ? 'Aceleración gráfica WebGPU activa (FP16)'
              : 'Ejecución local por CPU / WebAssembly'
          }
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
            isWebGpu
              ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300'
              : 'bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30 dark:text-sky-300'
          }`}
        >
          {isWebGpu ? (
            <>
              <Zap className="h-2.5 w-2.5" />
              <span>WebGPU</span>
            </>
          ) : (
            <>
              <Cpu className="h-2.5 w-2.5" />
              <span>CPU</span>
            </>
          )}
        </span>
      </div>

      {/* Model Selector Cards */}
      <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Modelo BiRefNet de recorte IA">
        {MODEL_OPTIONS.map((key) => {
          const spec = BG_REMOVAL_MODELS[key];
          const active = bgRemovalModel === key;

          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={isProcessing}
              onClick={() => setBgRemovalModel(key)}
              className={`flex flex-col rounded-lg border text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
              } ${
                active
                  ? 'border-violet-500 bg-violet-500/10 text-zinc-900 ring-1 ring-violet-500/30 dark:bg-violet-500/15 dark:text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold leading-snug">
                  {key === 'lite'
                    ? 'Estándar / Rápido (BiRefNet-lite)'
                    : 'Ultra Detalle (BiRefNet Full)'}
                </span>
                <span className="shrink-0 font-mono text-[9px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {spec.sizeHint}
                </span>
              </div>
              <span className="mt-0.5 text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                {spec.description}
              </span>
            </button>
          );
        })}
      </div>

      {/* Local processing & performance notice */}
      <div className="flex items-start gap-1.5 rounded-lg bg-zinc-100/90 px-2 py-1.5 text-[10px] leading-relaxed text-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500 dark:text-sky-400" />
        <p>
          El recorte se procesa 100% en tu equipo. El tiempo de espera y el
          consumo de memoria pueden aumentar en el modo Ultra Detalle según la
          RAM y tarjeta gráfica de tu dispositivo.
        </p>
      </div>

      {/* Subtle extra warning when CPU-only + BiRefNet Full */}
      {isCpuOnly && bgRemovalModel === 'full' && (
        <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/35 bg-amber-50 px-2 py-1.5 text-[10px] leading-relaxed text-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <p>
            Este dispositivo usa modo <strong>CPU</strong> (sin WebGPU).{' '}
            <strong>BiRefNet Full</strong> puede tardar varios segundos por
            imagen y usar más RAM.
          </p>
        </div>
      )}
    </div>
  );
}

export default BgModelSelector;
