import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AiProcessingOverlay } from './components/AiProcessingOverlay';
import { AuthGateModal } from './components/AuthGateModal';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { LandingPage } from './components/LandingPage';
import { LeftSidebar } from './components/LeftSidebar';
import { ProfitabilityBar } from './components/ProfitabilityBar';
import { PropertiesPanel } from './components/PropertiesPanel';
import { ProvidersModal } from './components/ProvidersModal';
import { SuperAdminModal } from './components/SuperAdminModal';
import { TopToolbar } from './components/TopToolbar';
import {
  hydrateProjectFromIndexedDb,
  startProjectAutoSave,
} from './db/dexieDb';
import { useAuthStore } from './store/useAuthStore';
import { useSheetStore } from './store/useSheetStore';
import { requestPersistentStorage } from './utils/aiModelManager';
import {
  exportSheetToPng300Dpi,
  validateExportDimensions,
} from './utils/exporter';
import type { NestingResult } from './utils/nesting';

interface WorkspaceAlert {
  type: 'warning' | 'success' | 'error';
  message: string;
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return true;
  const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
  const iosStandalone =
    'standalone' in window.navigator &&
    Boolean((window.navigator as { standalone?: boolean }).standalone);
  return Boolean(standaloneQuery?.matches || iosStandalone);
}

export function App() {
  const user = useAuthStore((state) => state.user);
  const authReady = useAuthStore((state) => state.authReady);
  const initAuthListener = useAuthStore((state) => state.initAuthListener);
  const canExportToday = useAuthStore((state) => state.canExportToday);
  const recordExport = useAuthStore((state) => state.recordExport);

  const [alert, setAlert] = useState<WorkspaceAlert | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isSuperAdminOpen, setIsSuperAdminOpen] = useState(false);
  const [isProvidersOpen, setIsProvidersOpen] = useState(false);
  const [isFillPanelOpen, setIsFillPanelOpen] = useState(false);
  const [pwaAllowed, setPwaAllowed] = useState<boolean>(isStandalonePwa);

  // Subscribe to Firebase Auth & sync user license profile.
  useEffect(() => {
    const unsubscribe = initAuthListener();
    return unsubscribe;
  }, [initAuthListener]);

  // Request persistent storage & hydrate persisted offline project from IndexedDB.
  useEffect(() => {
    void requestPersistentStorage();

    let cancelled = false;
    let stopAutoSave: (() => void) | null = null;

    void hydrateProjectFromIndexedDb()
      .catch(() => {
        if (!cancelled) {
          setAlert({
            type: 'warning',
            message:
              'No se pudo restaurar el proyecto guardado en IndexedDB. Se inició un pliego limpio.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          stopAutoSave = startProjectAutoSave();
        }
      });

    return () => {
      cancelled = true;
      stopAutoSave?.();
    };
  }, []);

  const handleNestingComplete = useCallback((result: NestingResult) => {
    const modeLabel =
      result.mode === 'true-shape' ? 'Silueta real' : 'Rápido (cajas)';
    const heightInfo =
      result.usedHeightCm > 0 ? ` · Largo usado: ${result.usedHeightCm} cm` : '';

    if (result.unfittedCount > 0) {
      setAlert({
        type: 'warning',
        message: `[${modeLabel}] ${result.unfittedCount} ${
          result.unfittedCount === 1
            ? 'diseño no cupo'
            : 'diseños no cupieron'
        } en el pliego actual.${heightInfo} Aumenta el tamaño del pliego o reduce las medidas.`,
      });
    } else if (result.placements.length > 0) {
      setAlert({
        type: 'success',
        message: `Auto-acomodo (${modeLabel}) completado: ${result.utilizationPercent.toFixed(1)}% de uso${heightInfo}.`,
      });
    }
  }, []);

  const handleNestingError = useCallback((message: string) => {
    setAlert({
      type: 'error',
      message,
    });
  }, []);

  const handleExportPng = useCallback(async () => {
    const { sheetConfig, designs } = useSheetStore.getState();
    if (designs.length === 0) return;

    if (!canExportToday()) {
      setAlert({
        type: 'warning',
        message:
          'Alcanzaste el límite de 2 exportaciones diarias del plan gratuito. Activa Pro Mensual ($4.99) o Licencia de por vida ($29).',
      });
      setIsAccountModalOpen(true);
      return;
    }

    const validation = validateExportDimensions(
      sheetConfig.widthCm,
      sheetConfig.heightCm,
    );
    if (!validation.valid) {
      setAlert({
        type: 'warning',
        message:
          validation.warningMessage ??
          'El tamaño del pliego excede el límite seguro del navegador.',
      });
      return;
    }

    setIsExporting(true);
    setExportProgress(0);
    setAlert(null);

    try {
      const result = await exportSheetToPng300Dpi(
        sheetConfig,
        designs,
        setExportProgress,
      );
      recordExport();

      const sizeMb = (result.sizeBytes / (1024 * 1024)).toFixed(2);
      setAlert({
        type: 'success',
        message: `Exportado ${result.filename} (${result.widthPx} × ${result.heightPx} px · ${sizeMb} MB).`,
      });
    } catch (error) {
      setAlert({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'No se pudo exportar el pliego.',
      });
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  }, [canExportToday, recordExport]);

  // Gate 1: Show ImpriFit marketing Landing Page with PWA download CTA until installed.
  if (!pwaAllowed) {
    return (
      <LandingPage
        onInstalled={() => setPwaAllowed(true)}
        onBypassDev={() => setPwaAllowed(true)}
      />
    );
  }

  // Gate 2: Wait for Firebase Auth initialization before showing app or login.
  if (!authReady) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-slate-950 text-slate-200">
        <img
          src="/logo-imprifit.png"
          alt="ImpriFit"
          className="animate-logo-float h-24 w-24 object-contain"
        />
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
          <span>Verificando sesión en ImpriFit...</span>
        </div>
      </div>
    );
  }

  // Gate 3: Mandatory user authentication — workspace is never rendered without a user.
  if (!user) {
    return <AuthGateModal allowClose={false} />;
  }

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-zinc-50 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
      <TopToolbar
        onNestingComplete={handleNestingComplete}
        onNestingError={handleNestingError}
        onExport={() => void handleExportPng()}
        onOpenAccount={() => setIsAccountModalOpen(true)}
        onOpenSuperAdmin={() => setIsSuperAdminOpen(true)}
        isExporting={isExporting}
      />

      {alert && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 border-b px-4 py-2 text-xs ${
            alert.type === 'warning'
              ? 'border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
              : alert.type === 'error'
                ? 'border-red-500/30 bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                : 'border-emerald-500/30 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {alert.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  alert.type === 'error' ? 'text-red-400' : 'text-amber-400'
                }`}
              />
            )}
            <span>{alert.message}</span>
          </div>

          <button
            type="button"
            onClick={() => setAlert(null)}
            aria-label="Cerrar notificación"
            className="rounded p-0.5 opacity-80 transition hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftSidebar />
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <ProfitabilityBar
            onOpenProviders={() => setIsProvidersOpen(true)}
            isFillPanelOpen={isFillPanelOpen}
            setIsFillPanelOpen={setIsFillPanelOpen}
          />
          <div className="relative min-h-0 flex-1">
            <CanvasWorkspace
              onRequestFillMeter={() => setIsFillPanelOpen(true)}
            />
            <AiProcessingOverlay />
          </div>
        </main>
        <PropertiesPanel />
      </div>

      {/* High-resolution export loading overlay */}
      {isExporting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Generando PNG 300 DPI"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 backdrop-blur-sm"
        >
          <div className="w-80 space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 text-center shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Generando PNG a 300 DPI...
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Renderizando diseños en máxima resolución local.
              </p>
            </div>
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-200 dark:bg-emerald-400"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
              <p className="font-mono text-[11px] text-emerald-600 dark:text-emerald-300">
                {exportProgress}%
              </p>
            </div>
          </div>
        </div>
      )}
      {/* Account & Plan Modal when opened from toolbar */}
      {isAccountModalOpen && (
        <AuthGateModal
          allowClose
          onClose={() => setIsAccountModalOpen(false)}
          onOpenSuperAdmin={() => setIsSuperAdminOpen(true)}
        />
      )}

      {/* Super Admin Licensing Panel (emagf94@gmail.com only) */}
      {isSuperAdminOpen && (
        <SuperAdminModal onClose={() => setIsSuperAdminOpen(false)} />
      )}

      {/* Print Providers Comparison & Manager Modal */}
      {isProvidersOpen && (
        <ProvidersModal onClose={() => setIsProvidersOpen(false)} />
      )}
    </div>
  );
}

export default App;
