import {
  CheckCircle2,
  Download,
  HardDriveDownload,
  Loader2,
  MonitorDown,
  Share,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getAiInstallStatus,
  installAiModelPermanently,
  type AiInstallStatus,
} from '../utils/aiModelManager';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isRunningAsStandalonePwa(): boolean {
  if (typeof window === 'undefined') return true;
  const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
  const iosStandalone =
    'standalone' in window.navigator &&
    Boolean((window.navigator as { standalone?: boolean }).standalone);
  return Boolean(standaloneQuery?.matches || iosStandalone);
}

export interface InstallPwaGateProps {
  onBypassDev?: () => void;
  onInstalled?: () => void;
}

/**
 * Mandatory PWA installation gate shown when the app is opened in a regular
 * browser tab instead of the installed standalone application.
 */
export function InstallPwaGate({
  onBypassDev,
  onInstalled,
}: InstallPwaGateProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' && window.__imprifitInstallPrompt
        ? (window.__imprifitInstallPrompt as BeforeInstallPromptEvent)
        : null,
    );
  const [isInstalled, setIsInstalled] = useState<boolean>(
    isRunningAsStandalonePwa,
  );
  const [isInstallingPwa, setIsInstallingPwa] = useState(false);

  const [aiStatus, setAiStatus] = useState<AiInstallStatus | null>(null);
  const [isInstallingAi, setIsInstallingAi] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiPhaseLabel, setAiPhaseLabel] = useState('');
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    void getAiInstallStatus().then(setAiStatus);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      window.__imprifitInstallPrompt = event;
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      window.__imprifitInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      onInstalled?.();
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt,
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [onInstalled]);

  if (isInstalled) return null;

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    setIsInstallingPwa(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        onInstalled?.();
      }
      setDeferredPrompt(null);
    } finally {
      setIsInstallingPwa(false);
    }
  };

  const handleInstallAi = async () => {
    setIsInstallingAi(true);
    setAiError(null);
    setAiProgress(0);
    try {
      const status = await installAiModelPermanently((percent, label) => {
        setAiProgress(percent);
        setAiPhaseLabel(label);
      });
      setAiStatus(status);
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : 'No se pudo descargar el modelo IA local.',
      );
    } finally {
      setIsInstallingAi(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-4 text-slate-100">
      <div className="w-full max-w-lg space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-950 p-1.5 ring-1 ring-slate-700">
            <img
              src="/logo-imprifit.png"
              alt="Logo ImpriFit"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              Instala ImpriFit en tu equipo
            </h1>
            <p className="text-xs text-slate-400">
              Esta herramienta funciona como aplicación instalada (PWA) con IA y
              almacenamiento 100% local.
            </p>
          </div>
        </div>

        {/* Step 1: Mandatory PWA installation */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <MonitorDown className="h-4 w-4 text-sky-400" />
              <span>1. Instalar aplicación (obligatorio)</span>
            </div>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Pendiente
            </span>
          </div>

          {deferredPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallPwa()}
              disabled={isInstallingPwa}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
            >
              {isInstallingPwa ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Instalar ImpriFit ahora</span>
            </button>
          ) : (
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-[11px] leading-relaxed text-slate-300">
              <p className="font-medium text-slate-100">
                Instalación manual desde tu navegador:
              </p>
              <p>
                • <strong>Chrome / Edge (PC):</strong> haz clic en el ícono de
                instalar en la barra de direcciones (esquina derecha) →{' '}
                <em>Instalar</em>.
              </p>
              <p className="flex items-start gap-1">
                <span>•</span>
                <span>
                  <strong>Safari (iOS/macOS):</strong> pulsa{' '}
                  <Share className="inline h-3 w-3 text-sky-400" /> Compartir →{' '}
                  <em>Agregar a pantalla de inicio</em>.
                </span>
              </p>
            </div>
          )}
        </div>

        {/* Step 2: Permanent Local AI model installation */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <HardDriveDownload className="h-4 w-4 text-violet-400" />
              <span>2. IA local permanente (~90 MB)</span>
            </div>
            {aiStatus?.installed ? (
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Instalada
              </span>
            ) : (
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                Opcional ahora
              </span>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Se descarga una única vez y se guarda de forma permanente en el
            equipo (con almacenamiento persistente) para recortar fondos sin
            internet.
          </p>

          {isInstallingAi ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-violet-200">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {aiPhaseLabel}
                </span>
                <span className="font-mono font-semibold">{aiProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-violet-400 transition-all duration-200"
                  style={{ width: `${aiProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleInstallAi()}
              disabled={aiStatus?.installed}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:cursor-default disabled:border-emerald-500/30 disabled:bg-emerald-500/10 disabled:text-emerald-300"
            >
              {aiStatus?.installed ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Modelo IA guardado permanentemente
                    {aiStatus.usageMb !== null ? ` (${aiStatus.usageMb} MB)` : ''}
                  </span>
                </>
              ) : (
                <>
                  <HardDriveDownload className="h-4 w-4" />
                  <span>Descargar e instalar IA permanentemente</span>
                </>
              )}
            </button>
          )}

          {aiError && (
            <p className="text-[11px] text-red-400">{aiError}</p>
          )}
        </div>

        {/* Dev-only bypass so local developers can test inside localhost */}
        {import.meta.env.DEV && onBypassDev && (
          <div className="border-t border-slate-800 pt-3 text-center">
            <button
              type="button"
              onClick={onBypassDev}
              className="text-[11px] text-slate-500 underline-offset-2 transition hover:text-slate-300 hover:underline"
            >
              Continuar en navegador (solo visible en desarrollo local)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default InstallPwaGate;
