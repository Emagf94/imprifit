import {
  Check,
  CheckCircle2,
  Crop,
  Download,
  HardDriveDownload,
  Layers,
  Loader2,
  MessageCircle,
  MonitorDown,
  Printer,
  Share,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SAAS_PLANS } from '../store/useAuthStore';
import {
  getAiInstallStatus,
  installAiModelPermanently,
  type AiInstallStatus,
} from '../utils/aiModelManager';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface LandingPageProps {
  onInstalled: () => void;
  onBypassDev?: () => void;
}

const CURRENT_YEAR = new Date().getFullYear();

const FEATURES = [
  {
    icon: Sparkles,
    accent: 'text-[#00AEEF] bg-[#00AEEF]/10 ring-[#00AEEF]/25',
    title: 'Recorte de fondo IA 100% local',
    description:
      'Elimina fondos con precisión de estudio directamente en tu PC sin pagar créditos por imagen ni subir archivos a servidores externos.',
  },
  {
    icon: Layers,
    accent: 'text-[#EC008C] bg-[#EC008C]/10 ring-[#EC008C]/25',
    title: 'Auto-acomodo por Silueta Real',
    description:
      'Encaja diseños pequeños en los huecos y curvas de piezas grandes con rotaciones 0°/90°/180°/270° para ahorrar hasta un 35% de rollo DTF.',
  },
  {
    icon: Printer,
    accent: 'text-[#FFF200] bg-[#FFF200]/10 ring-[#FFF200]/25',
    title: 'Exportación real a 300 DPI',
    description:
      'Genera archivos PNG transparentes listos para RIP e impresión, con semáforo automático de calidad DPI en cada diseño.',
  },
  {
    icon: Crop,
    accent: 'text-emerald-400 bg-emerald-400/10 ring-emerald-400/25',
    title: 'Recorte manual y auto-trim',
    description:
      'Recorta áreas exactas o elimina automáticamente los bordes transparentes sobrantes para maximizar cada centímetro del pliego.',
  },
  {
    icon: WifiOff,
    accent: 'text-violet-400 bg-violet-400/10 ring-violet-400/25',
    title: 'Trabaja 100% sin internet',
    description:
      'Tus proyectos, imágenes y el motor de IA quedan instalados permanentemente en tu equipo con guardado automático.',
  },
  {
    icon: Zap,
    accent: 'text-amber-400 bg-amber-400/10 ring-amber-400/25',
    title: 'Presets DTF, A3, A4 y rollo',
    description:
      'Cambia de formato en un clic, define márgenes exactos en cm y recorta automáticamente el largo sobrante del rollo.',
  },
] as const;

export function LandingPage({ onInstalled, onBypassDev }: LandingPageProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' && window.__imprifitInstallPrompt
        ? (window.__imprifitInstallPrompt as BeforeInstallPromptEvent)
        : null,
    );
  const [isInstallingPwa, setIsInstallingPwa] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);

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
      setDeferredPrompt(null);
      onInstalled();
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

  const handleDownloadClick = async () => {
    if (deferredPrompt) {
      setIsInstallingPwa(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          onInstalled();
        }
        setDeferredPrompt(null);
      } finally {
        setIsInstallingPwa(false);
      }
      return;
    }

    setShowManualModal(true);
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
    <div className="min-h-screen w-full overflow-x-hidden bg-[#080d1a] text-slate-100">
      {/* Subtle CMYK ambient background glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-32 h-96 w-96 rounded-full bg-[#00AEEF]/12 blur-3xl" />
        <div className="absolute top-1/3 -right-32 h-96 w-96 rounded-full bg-[#EC008C]/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-[#FFF200]/6 blur-3xl" />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080d1a]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a href="#inicio" className="flex items-center gap-3">
            <img
              src="/logo-imprifit.png"
              alt="ImpriFit"
              className="animate-logo-float h-12 w-12 object-contain"
            />
            <div>
              <span className="block text-lg font-extrabold tracking-tight text-white">
                ImpriFit
              </span>
              <span className="block text-[10px] font-medium text-slate-400">
                Armado inteligente de pliegos
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex">
            <a href="#beneficios" className="transition hover:text-white">
              Beneficios
            </a>
            <a href="#como-funciona" className="transition hover:text-white">
              Cómo funciona
            </a>
            <a href="#precios" className="transition hover:text-white">
              Precios
            </a>
          </nav>

          <button
            type="button"
            onClick={() => void handleDownloadClick()}
            disabled={isInstallingPwa}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#00AEEF] to-sky-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_25px_rgba(0,174,239,0.35)] transition hover:brightness-110 disabled:opacity-60"
          >
            {isInstallingPwa ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>Descargar app</span>
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="inicio"
        className="relative mx-auto max-w-6xl px-4 pt-14 pb-20 sm:px-6 lg:pt-20"
      >
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00AEEF]/30 bg-[#00AEEF]/10 px-3.5 py-1.5 text-xs font-semibold text-sky-200">
              <Sparkles className="h-3.5 w-3.5 text-[#FFF200]" />
              <span>IA 100% local · Sin internet · Sin límites por imagen</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Arma tus pliegos DTF y stickers en segundos y{' '}
              <span className="bg-gradient-to-r from-[#00AEEF] via-[#EC008C] to-[#FFF200] bg-clip-text text-transparent">
                ahorra hasta 35% de material
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              <strong>ImpriFit</strong> es la aplicación de escritorio instalable
              (PWA) diseñada para talleres de estampado, DTF, sublimación y
              stickers. Recorta fondos con inteligencia artificial directamente
              en tu equipo, acomoda por silueta real y exporta en PNG exacto a
              300 DPI.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleDownloadClick()}
                disabled={isInstallingPwa}
                className="flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#00AEEF] via-sky-400 to-cyan-300 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_35px_rgba(0,174,239,0.4)] transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-60"
              >
                {isInstallingPwa ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <MonitorDown className="h-5 w-5" />
                )}
                <span>Descargar ImpriFit gratis</span>
              </button>

              <a
                href="#beneficios"
                className="rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
              >
                Ver beneficios
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Windows, macOS, Android e iOS
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#00AEEF]" />
                Tus diseños nunca salen de tu PC
              </span>
            </div>
          </div>

          {/* Visual Hero Showcase Card */}
          <div className="relative">
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d1428]/90 p-6 shadow-[0_25px_80px_rgba(0,0,0,0.65)] backdrop-blur">
              {/* Mock app topbar */}
              <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/logo-imprifit.png"
                    alt="Logo ImpriFit"
                    className="animate-logo-float h-14 w-14 object-contain"
                  />
                  <div>
                    <p className="text-xs font-bold text-white">
                      Pliego DTF · 58 × 100 cm
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Auto-acomodo por silueta real activo
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-xs font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                  92.4% uso
                </span>
              </div>

              {/* Key metrics grid */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Resolución
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#00AEEF]">
                    300 DPI
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    PNG listo RIP
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Ahorro DTF
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#EC008C]">
                    +35%
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    Silueta real
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    IA Local
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#FFF200]">
                    $0
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    Sin créditos
                  </p>
                </div>
              </div>

              {/* Optional Pre-install local AI card */}
              <div className="mt-5 space-y-2.5 rounded-2xl border border-white/10 bg-slate-950/80 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <HardDriveDownload className="h-4 w-4 text-[#00AEEF]" />
                    <span>Motor IA permanente en tu equipo</span>
                  </div>
                  {aiStatus?.installed && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      Instalado ✓
                    </span>
                  )}
                </div>

                {isInstallingAi ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-sky-200">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {aiPhaseLabel}
                      </span>
                      <span className="font-mono font-bold">{aiProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#00AEEF] via-[#EC008C] to-[#FFF200] transition-all duration-200"
                        style={{ width: `${aiProgress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={aiStatus?.installed}
                    onClick={() => void handleInstallAi()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:cursor-default disabled:border-emerald-500/30 disabled:bg-emerald-500/10 disabled:text-emerald-300"
                  >
                    {aiStatus?.installed ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>IA instalada permanentemente</span>
                      </>
                    ) : (
                      <>
                        <HardDriveDownload className="h-4 w-4 text-[#00AEEF]" />
                        <span>Pre-descargar IA offline (~90 MB)</span>
                      </>
                    )}
                  </button>
                )}

                {aiError && (
                  <p className="text-[11px] text-red-400">{aiError}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits Section */}
      <section
        id="beneficios"
        className="relative border-t border-white/10 bg-[#0b132b]/50 py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#00AEEF]">
              Diseñado para producción real
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              Todo lo que necesitas para armar pliegos perfectos
            </h2>
            <p className="mt-3 text-sm text-slate-400">
              Olvídate de acomodar diseños manualmente en Photoshop o CorelDRAW
              durante horas.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-white/10 bg-[#0d1428]/80 p-6 transition hover:border-white/20"
                >
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-white">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How it Works Section */}
      <section id="como-funciona" className="relative py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#EC008C]">
              Flujo de trabajo ultrarrápido
            </span>
            <h2 className="mt-2 text-3xl font-extrabold text-white">
              De tus archivos al pliego listo en 3 pasos
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Descarga e instala ImpriFit',
                desc: 'Instálalo como aplicación en tu equipo con un clic. Se ejecuta local y sin depender de tu velocidad de internet.',
              },
              {
                step: '02',
                title: 'Sube y recorta con IA',
                desc: 'Arrastra múltiples PNG, JPG o WEBP. La IA elimina el fondo y recorta automáticamente los bordes sobrantes.',
              },
              {
                step: '03',
                title: 'Auto-acomoda y exporta',
                desc: 'Elige modo Silueta Real o Cajas, ajusta el largo usado y descarga tu PNG exacto a 300 DPI.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="relative rounded-2xl border border-white/10 bg-[#0d1428]/70 p-6"
              >
                <span className="font-mono text-3xl font-black text-white/15">
                  {item.step}
                </span>
                <h3 className="mt-2 text-base font-bold text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="precios"
        className="relative border-t border-white/10 bg-[#0b132b]/50 py-20"
      >
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FFF200]">
              Precios accesibles
            </span>
            <h2 className="mt-2 text-3xl font-extrabold text-white">
              Paga una sola vez o mes a mes
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Empieza gratis hoy mismo y actualiza solo cuando necesites
              exportaciones ilimitadas.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {/* Free tier */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0d1428]/80 p-6">
              <div>
                <h3 className="text-base font-bold text-white">Gratis</h3>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-white">$0</span>
                  <span className="text-xs text-slate-400">para probar</span>
                </div>
                <ul className="mt-5 space-y-2.5 text-xs text-slate-300">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00AEEF]" />
                    <span>2 exportaciones PNG 300 DPI por día</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00AEEF]" />
                    <span>Recorte de fondo IA 100% local</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00AEEF]" />
                    <span>Auto-acomodo Silueta y Cajas</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadClick()}
                className="mt-6 w-full rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white transition hover:bg-white/10"
              >
                Descargar gratis
              </button>
            </div>

            {/* Paid plans */}
            {SAAS_PLANS.map((plan) => {
              const isLifetime = plan.id === 'lifetime';
              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col justify-between rounded-2xl border p-6 ${
                    isLifetime
                      ? 'border-[#00AEEF]/60 bg-gradient-to-b from-[#00AEEF]/10 to-[#0d1428] shadow-[0_0_40px_rgba(0,174,239,0.18)]'
                      : 'border-white/10 bg-[#0d1428]/80'
                  }`}
                >
                  {plan.badge && (
                    <span className="absolute -top-3 right-5 rounded-full bg-gradient-to-r from-[#00AEEF] to-[#EC008C] px-3 py-0.5 text-[10px] font-bold text-white">
                      {plan.badge}
                    </span>
                  )}

                  <div>
                    <h3 className="text-base font-bold text-white">
                      {plan.name}
                    </h3>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold text-white">
                        {plan.priceLabel}
                      </span>
                      <span className="text-xs text-slate-400">
                        {plan.billingPeriod}
                      </span>
                    </div>
                    <ul className="mt-5 space-y-2.5 text-xs text-slate-300">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 space-y-2">
                    <a
                      href={`https://wa.me/573184849332?text=${encodeURIComponent(
                        `Hola! Quiero adquirir el plan ${plan.name} (${plan.priceLabel} ${plan.billingPeriod}) de ImpriFit. ¿Me compartes los datos de pago para recibir mi código de licencia?`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#25D366] py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Solicitar por WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDownloadClick()}
                      className={`w-full rounded-xl py-2 text-[11px] font-semibold transition ${
                        isLifetime
                          ? 'border border-[#00AEEF]/40 bg-[#00AEEF]/10 text-sky-200 hover:bg-[#00AEEF]/20'
                          : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      Descargar app primero
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Download CTA */}
      <section className="relative py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#0d1428] via-[#0b132b] to-[#111827] p-8 sm:p-12">
            <img
              src="/logo-imprifit.png"
              alt="ImpriFit"
              className="animate-logo-float mx-auto h-24 w-24 object-contain"
            />
            <h2 className="mt-4 text-2xl font-extrabold text-white sm:text-3xl">
              Lleva ImpriFit a tu taller hoy mismo
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-400">
              Descarga la aplicación en segundos y empieza a ahorrar tiempo y
              material en cada pliego que imprimas.
            </p>
            <button
              type="button"
              onClick={() => void handleDownloadClick()}
              disabled={isInstallingPwa}
              className="mx-auto mt-6 inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#00AEEF] via-sky-400 to-cyan-300 px-7 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_35px_rgba(0,174,239,0.4)] transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-60"
            >
              {isInstallingPwa ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Download className="h-5 w-5" />
              )}
              <span>Descargar ImpriFit ahora</span>
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 text-center text-xs text-slate-500">
        <p>© {CURRENT_YEAR} ImpriFit · Armado inteligente de pliegos 100% local.</p>
        {import.meta.env.DEV && onBypassDev && (
          <button
            type="button"
            onClick={onBypassDev}
            className="mt-2 text-[11px] text-slate-500 underline-offset-2 transition hover:text-slate-300 hover:underline"
          >
            Abrir editor en navegador (solo desarrollo local)
          </button>
        )}
      </footer>

      {/* Manual Install Instructions Modal (shown when browser doesn't expose beforeinstallprompt) */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cómo instalar ImpriFit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0d1428] p-6 text-slate-100 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              aria-label="Cerrar"
              className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <img
                src="/logo-imprifit.png"
                alt="ImpriFit"
                className="h-11 w-11 rounded-xl object-contain"
              />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Instala ImpriFit en tu equipo
                </h3>
                <p className="text-xs text-slate-400">
                  Sigue estos pasos según tu navegador:
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/10 bg-slate-950/70 p-4 text-xs leading-relaxed text-slate-300">
              <p>
                • <strong>Chrome / Edge (Windows y Mac):</strong> haz clic en el
                ícono de instalar (monitor con flecha) en la barra de
                direcciones arriba a la derecha → <strong>Instalar</strong>.
              </p>
              <p>
                • <strong>Android (Chrome):</strong> menú <strong>⋮</strong> →{' '}
                <strong>Instalar aplicación</strong>.
              </p>
              <p className="flex items-start gap-1">
                <span>•</span>
                <span>
                  <strong>iPhone / iPad / Safari:</strong> pulsa{' '}
                  <Share className="inline h-3.5 w-3.5 text-[#00AEEF]" />{' '}
                  Compartir → <strong>Agregar a pantalla de inicio</strong>.
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="w-full rounded-xl bg-[#00AEEF] py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default LandingPage;
