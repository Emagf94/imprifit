import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AiProcessingOverlay } from './components/AiProcessingOverlay';
import { AuthGateModal } from './components/AuthGateModal';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { ExportModal } from './components/ExportModal';
import { LandingPage } from './components/LandingPage';
import { LeftSidebar } from './components/LeftSidebar';
import { MaskBrushModal } from './components/MaskBrushModal';
import { ProfitabilityBar } from './components/ProfitabilityBar';
import { PropertiesPanel } from './components/PropertiesPanel';
import { ProvidersModal } from './components/ProvidersModal';
import { QuoteModal } from './components/QuoteModal';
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
  type ExportProgressUpdate,
  type ExportSheetResult,
  type MultiSheetExportMode,
} from './utils/exporter';
import type { NestingResult } from './utils/nesting';
import {
  exportProjectArchive,
  importProjectArchive,
} from './utils/projectArchive';
import { printWorkOrderPdf } from './utils/workOrderPrint';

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

  const brushRefineDesignId = useSheetStore(
    (state) => state.brushRefineDesignId,
  );
  const setBrushRefineDesignId = useSheetStore(
    (state) => state.setBrushRefineDesignId,
  );
  const brushRefineDesign = useSheetStore(
    (state) =>
      state.designs.find((item) => item.id === state.brushRefineDesignId) ??
      null,
  );

  const [alert, setAlert] = useState<WorkspaceAlert | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressUpdate>({
    percent: 0,
    stageText: 'Preparando diseños...',
  });
  const [exportResult, setExportResult] = useState<ExportSheetResult | null>(
    null,
  );
  const [exportError, setExportError] = useState<string | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isSuperAdminOpen, setIsSuperAdminOpen] = useState(false);
  const [isProvidersOpen, setIsProvidersOpen] = useState(false);
  const [isQuoteOpen, setIsQuoteOpen] = useState(false);
  const [isFillPanelOpen, setIsFillPanelOpen] = useState(false);
  const [pwaAllowed, setPwaAllowed] = useState<boolean>(isStandalonePwa);

  // Subscribe to Firebase Auth & sync user license profile.
  useEffect(() => {
    const unsubscribe = initAuthListener();
    return unsubscribe;
  }, [initAuthListener]);

  // Global Undo (Ctrl+Z / Cmd+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z) shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (brushRefineDesignId) return; // MaskBrushModal handles its own local Undo/Redo
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;

      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          useSheetStore.getState().redo();
        } else {
          useSheetStore.getState().undo();
        }
      } else if (key === 'y') {
        event.preventDefault();
        useSheetStore.getState().redo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [brushRefineDesignId]);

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

  const handleExportPng = useCallback(
    async (multiMode: MultiSheetExportMode = 'zip') => {
      const { sheetConfig, designs } = useSheetStore.getState();
      if (designs.length === 0) return;

      if (!canExportToday()) {
        setAlert({
          type: 'warning',
          message:
            'Alcanzaste el límite de 2 exportaciones diarias del plan gratuito. Activa Pro Mensual ($15.000 COP) o Licencia de por vida ($75.000 COP).',
        });
        setIsAccountModalOpen(true);
        return;
      }

      const targetHeightCm =
        sheetConfig.maxSheetLengthCm > 0
          ? sheetConfig.maxSheetLengthCm
          : sheetConfig.heightCm;
      const validation = validateExportDimensions(
        sheetConfig.widthCm,
        targetHeightCm,
      );
      if (!validation.valid) {
        const msg =
          validation.warningMessage ??
          'El tamaño del pliego excede el límite seguro del navegador.';
        setExportError(msg);
        setAlert({
          type: 'warning',
          message: msg,
        });
        return;
      }

      if (exportResult?.downloadUrl) {
        URL.revokeObjectURL(exportResult.downloadUrl);
      }
      setIsExporting(true);
      setExportResult(null);
      setExportError(null);
      setExportProgress({
        percent: 0,
        stageText: `Preparando diseños 0/${designs.length}...`,
      });
      setAlert(null);

      try {
        const result = await exportSheetToPng300Dpi(
          sheetConfig,
          designs,
          setExportProgress,
          multiMode,
        );
        recordExport();
        setExportResult(result);
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'No se pudo exportar el pliego.';
        setExportError(msg);
        setAlert({
          type: 'error',
          message: msg,
        });
      } finally {
        setIsExporting(false);
      }
    },
    [canExportToday, exportResult?.downloadUrl, recordExport],
  );

  const handlePrintWorkOrder = useCallback(() => {
    const { sheetConfig, designs, providers, selectedProviderId } =
      useSheetStore.getState();
    const activeProvider = providers.find((p) => p.id === selectedProviderId);
    void printWorkOrderPdf(sheetConfig, designs, activeProvider);
  }, []);

  const handleSaveProject = useCallback(async () => {
    try {
      const filename = await exportProjectArchive();
      setAlert({
        type: 'success',
        message: `Proyecto guardado en ${filename} (con todas las imágenes).`,
      });
    } catch (error) {
      setAlert({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'No se pudo guardar el archivo .pliego.',
      });
    }
  }, []);

  const handleOpenProjectFile = useCallback(async (file: File) => {
    try {
      const res = await importProjectArchive(file);
      setAlert({
        type: 'success',
        message: `Proyecto cargado: ${res.designCount} diseños en ${res.sheetCount} ${res.sheetCount === 1 ? 'pliego' : 'pliegos'}.`,
      });
    } catch (error) {
      setAlert({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'No se pudo abrir el archivo .pliego.',
      });
    }
  }, []);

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
        onPrintWorkOrder={handlePrintWorkOrder}
        onOpenQuote={() => setIsQuoteOpen(true)}
        onSaveProject={() => void handleSaveProject()}
        onOpenProjectFile={(file) => void handleOpenProjectFile(file)}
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

      {/* High-resolution export progress, error & success modal */}
      <ExportModal
        isExporting={isExporting}
        progress={exportProgress}
        result={exportResult}
        error={exportError}
        onClose={() => {
          if (exportResult?.downloadUrl) {
            URL.revokeObjectURL(exportResult.downloadUrl);
          }
          setExportResult(null);
          setExportError(null);
        }}
        onRetry={() => void handleExportPng()}
        onPrintWorkOrder={handlePrintWorkOrder}
        onExportWithMode={(mode) => void handleExportPng(mode)}
      />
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

      {/* Commercial Quote & Profit Margin Modal */}
      {isQuoteOpen && <QuoteModal onClose={() => setIsQuoteOpen(false)} />}

      {/* Circular Brush Cutout Refinement Modal (Erase & Restore) */}
      {brushRefineDesignId && brushRefineDesign && (
        <MaskBrushModal
          design={brushRefineDesign}
          onClose={() => setBrushRefineDesignId(null)}
        />
      )}
    </div>
  );
}

export default App;
