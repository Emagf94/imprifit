import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ExportProgressUpdate,
  ExportSheetResult,
  MultiSheetExportMode,
} from '../utils/exporter';

export interface ExportModalProps {
  isExporting: boolean;
  progress: ExportProgressUpdate;
  result: ExportSheetResult | null;
  error?: string | null;
  onClose: () => void;
  onRetry?: () => void;
  onPrintWorkOrder: () => void;
  onExportWithMode?: (mode: MultiSheetExportMode) => void;
}

export function ExportModal({
  isExporting,
  progress,
  result,
  error,
  onClose,
  onRetry,
  onPrintWorkOrder,
  onExportWithMode,
}: ExportModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isExporting && !result && !error) return null;

  const handleCopySummary = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.providerSummaryText);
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
      aria-label="Exportación PNG 300 DPI"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {!isExporting && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute top-4 right-4 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {isExporting ? (
          <div className="space-y-4 py-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                Exportando pliego...
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {progress.stageText}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-200 dark:bg-emerald-400"
                  style={{ width: `${Math.max(4, progress.percent)}%` }}
                />
              </div>
              <p className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                {progress.percent}%
              </p>
            </div>
          </div>
        ) : error ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 pr-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                  No se pudo completar la exportación
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-red-700 dark:text-red-300">
                  {error}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reintentar</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          result && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 pr-6">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    ¡Listo para imprimir!
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tu archivo PNG transparente a 300 DPI fue descargado.
                  </p>
                </div>
              </div>

              {/* File metadata */}
              <div className="space-y-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/70">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    Archivo:
                  </span>
                  <span className="truncate font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {result.filename}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">Peso:</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    Resolución:
                  </span>
                  <span className="font-mono text-zinc-700 dark:text-zinc-300">
                    {result.widthPx} × {result.heightPx} px · 300 DPI
                  </span>
                </div>
                {result.sheetCount > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Pliegos generados:
                    </span>
                    <span className="font-mono font-semibold text-sky-600 dark:text-sky-300">
                      {result.sheetCount} pliegos
                    </span>
                  </div>
                )}
                {result.mirrored && (
                  <div className="flex items-center gap-1.5 pt-1 text-[11px] font-semibold text-fuchsia-600 dark:text-fuchsia-300">
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                    <span>Exportado en Modo Espejo (Sublimación)</span>
                  </div>
                )}
              </div>

              {/* Provider summary copy block */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Resumen para enviar al proveedor
                </p>
                <div className="rounded-xl border border-sky-500/30 bg-sky-50/70 p-3 font-mono text-xs leading-relaxed text-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
                  {result.providerSummaryText}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>¡Copiado al portapapeles!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar datos para el proveedor</span>
                    </>
                  )}
                </button>
              </div>

              {/* Multi-sheet alternative download mode */}
              {result.sheetCount > 1 && onExportWithMode && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onExportWithMode('zip')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Descargar .ZIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportWithMode('sequential')}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PNGs individuales</span>
                  </button>
                </div>
              )}

              {/* Direct manual download fallback button (useful on Safari/PWA if auto-download was blocked) */}
              {result.downloadUrl && (
                <a
                  href={result.downloadUrl}
                  download={result.filename}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
                >
                  <Download className="h-4 w-4" />
                  <span>Descargar archivo nuevamente</span>
                </a>
              )}

              {/* Bottom actions */}
              <div className="flex items-center gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={onPrintWorkOrder}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Hoja de trabajo (PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cerrar
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

export default ExportModal;
