import {
  Archive,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Contrast,
  Download,
  FileText,
  FlipHorizontal2,
  Grid2x2Plus,
  HardDriveDownload,
  Layers,
  Loader2,
  MessageCircle,
  MonitorDown,
  Paintbrush,
  Printer,
  Share,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  Sparkles,
  Sticker,
  SunMoon,
  Tag,
  Undo2,
  Wand2,
  WifiOff,
  X,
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

type ShowcaseModality = 'dtf' | 'sublimation' | 'uv';

const CURRENT_YEAR = new Date().getFullYear();

const SHOWCASE_MODES: Record<
  ShowcaseModality,
  {
    label: string;
    badgeClass: string;
    sheetTitle: string;
    subtitle: string;
    usage: string;
    metric1Label: string;
    metric1Value: string;
    metric1Sub: string;
    metric2Label: string;
    metric2Value: string;
    metric2Sub: string;
    metric3Label: string;
    metric3Value: string;
    metric3Sub: string;
  }
> = {
  dtf: {
    label: 'DTF Textil',
    badgeClass: 'bg-sky-500 text-white',
    sheetTitle: 'Pliego DTF · 58 × 100 cm',
    subtitle: 'Auto-acomodo por silueta real + Multi-Pliego',
    usage: '93.2% uso',
    metric1Label: 'Resolución',
    metric1Value: '300 DPI',
    metric1Sub: 'PNG listo RIP',
    metric2Label: 'Ahorro DTF',
    metric2Value: '+35%',
    metric2Sub: 'Silueta real',
    metric3Label: 'Costo / copia',
    metric3Value: '$875',
    metric3Sub: 'Cálculo en COP',
  },
  sublimation: {
    label: 'Sublimación',
    badgeClass: 'bg-fuchsia-600 text-white',
    sheetTitle: 'Sublimación · Hoja A3 (29.7 × 42 cm)',
    subtitle: 'Modo Espejo automático activado al exportar',
    usage: 'Modo Espejo ✓',
    metric1Label: 'Volteo',
    metric1Value: 'Espejo',
    metric1Sub: 'Automático',
    metric2Label: 'Formatos',
    metric2Value: 'A4 / A3+',
    metric2Sub: 'Y rollos 60/110',
    metric3Label: 'Dorsales',
    metric3Value: 'En lote',
    metric3Sub: 'Fuentes .ttf/.otf',
  },
  uv: {
    label: 'DTF UV',
    badgeClass: 'bg-violet-600 text-white',
    sheetTitle: 'DTF UV · 29 × 39 cm (Principal)',
    subtitle: 'Borde Die-Cut + trazado de corte vectorial .SVG',
    usage: '29 × 39 cm',
    metric1Label: 'Medida UV',
    metric1Value: '29×39',
    metric1Sub: 'cm principal',
    metric2Label: 'Stickers',
    metric2Value: 'Die-Cut',
    metric2Sub: 'Corte .SVG mm',
    metric3Label: 'IA Local',
    metric3Value: '$0',
    metric3Sub: 'Sin créditos',
  },
};

const MODALITY_CARDS = [
  {
    name: 'DTF Textil',
    tag: 'Rollos 58 cm · Continuo',
    accent: 'border-sky-500/35 bg-sky-500/8 text-sky-300',
    icon: Layers,
    bullets: [
      'Presets de 50 cm, 1 m, 2 m o medidas personalizadas al cm',
      'Auto-acomodo por Silueta Real o Cajas y auto-división en múltiples pliegos',
      'Detector de semitransparencias (#ff0055) y Knockout Black con Halftone',
    ],
  },
  {
    name: 'Sublimación',
    tag: 'Hojas A4, A3, A3+ y Rollos',
    accent: 'border-fuchsia-500/35 bg-fuchsia-500/8 text-fuchsia-300',
    icon: FlipHorizontal2,
    bullets: [
      'Modo Espejo activado automáticamente al exportar PNG a 300 DPI',
      'Generador masivo de Nombres y Números deportivos con fuentes .ttf / .otf',
      'Ajuste rápido de brillo, contraste y saturación por diseño',
    ],
  },
  {
    name: 'DTF UV y Stickers',
    tag: 'Principal 29 × 39 cm · Rollos 30/60',
    accent: 'border-violet-500/35 bg-violet-500/8 text-violet-300',
    icon: Sticker,
    bullets: [
      'Preset principal 29 × 39 cm, rollos 30/60 cm y Hoja A3 UV listos en un clic',
      'Contorno sólido de Sticker (Die-Cut) de 0 a 10 mm en el color que elijas',
      'Descarga de trazado vectorial de corte (.SVG) a escala real para Cameo, Cricut y Roland',
    ],
  },
] as const;

const AI_FEATURES = [
  {
    icon: Sparkles,
    accent: 'text-[#00AEEF] bg-[#00AEEF]/10 ring-[#00AEEF]/25',
    title: 'Quitar fondo con IA 100% local',
    description:
      'Ejecuta la red neuronal directamente en tu PC cuando tú lo decidas, sin subir archivos ni pagar créditos por imagen. Funciona sin internet tras la primera instalación.',
  },
  {
    icon: Paintbrush,
    accent: 'text-violet-400 bg-violet-400/10 ring-violet-400/25',
    title: 'Pincel circular: Borrar y Restaurar',
    description:
      'Perfecciona el recorte al instante con pincel circular de tamaño configurable, borde duro o suave, guía del original y deshacer/rehacer.',
  },
  {
    icon: Wand2,
    accent: 'text-[#EC008C] bg-[#EC008C]/10 ring-[#EC008C]/25',
    title: 'Mejorar nitidez con IA (2x)',
    description:
      'Rescata logos o imágenes pequeñas enviadas por WhatsApp duplicando su resolución localmente, más controles de brillo, contraste y saturación.',
  },
  {
    icon: ShieldAlert,
    accent: 'text-[#ff0055] bg-[#ff0055]/10 ring-[#ff0055]/25',
    title: 'Pre-flight DTF y Knockout Black',
    description:
      'Visualiza píxeles semitransparentes en rojo neón, limpia bordes con umbral alfa y elimina el color negro con trama Halftone para prendas oscuras.',
  },
] as const;

const WORKSHOP_FEATURES = [
  {
    icon: Shirt,
    accent: 'text-sky-400 bg-sky-400/10 ring-sky-400/25',
    title: 'Nombres y Números en lote',
    description:
      'Pega tu lista de jugadores (ej. MESSI, 10), sube fuentes .ttf/.otf, agrega contorno y genera todos los dorsales a 300 DPI acomodados al instante.',
  },
  {
    icon: Grid2x2Plus,
    accent: 'text-emerald-400 bg-emerald-400/10 ring-emerald-400/25',
    title: 'Rentabilidad en COP y Completar el metro',
    description:
      'Mira en vivo el largo usado, aprovechamiento %, costo total y costo por copia. Rellena automáticamente los centímetros vacíos que ya estás pagando.',
  },
  {
    icon: Calculator,
    accent: 'text-[#25D366] bg-[#25D366]/10 ring-[#25D366]/25',
    title: 'Cotizador y Comparador de Proveedores',
    description:
      'Compara precios entre tus proveedores, calcula tu margen de ganancia y envía la cotización detallada al cliente directo por WhatsApp.',
  },
  {
    icon: Tag,
    accent: 'text-amber-400 bg-amber-400/10 ring-amber-400/25',
    title: 'Multi-Pliego, Etiquetas y Hoja PDF',
    description:
      'Divide pedidos grandes en varios pliegos (.zip), imprime etiquetas de cliente (3 mm) con guías de corte y genera la Hoja de Trabajo en PDF.',
  },
  {
    icon: Archive,
    accent: 'text-indigo-400 bg-indigo-400/10 ring-indigo-400/25',
    title: 'Proyectos portables (.pliego) y Offline',
    description:
      'Guardado automático en IndexedDB sin internet y exportación en archivo .pliego con todas las imágenes para respaldar o abrir en otro PC.',
  },
  {
    icon: SunMoon,
    accent: 'text-fuchsia-400 bg-fuchsia-400/10 ring-fuchsia-400/25',
    title: 'Modo Claro/Oscuro, Ctrl+V y Ctrl+Z',
    description:
      'Pega diseños directo del portapapeles, edita pedidos en lote, deshaz/rehaz hasta 40 pasos y cambia entre Modo Claro de día o Modo Oscuro de noche.',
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
  const [showcaseMode, setShowcaseMode] = useState<ShowcaseModality>('dtf');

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

  const activeShowcase = SHOWCASE_MODES[showcaseMode];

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
                DTF · Sublimación · DTF UV
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex">
            <a href="#modalidades" className="transition hover:text-white">
              Modalidades
            </a>
            <a href="#ia-local" className="transition hover:text-white">
              IA y Pre-flight
            </a>
            <a href="#taller" className="transition hover:text-white">
              Taller y Costos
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
        className="relative mx-auto max-w-6xl px-4 pt-12 pb-20 sm:px-6 lg:pt-18"
      >
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00AEEF]/30 bg-[#00AEEF]/10 px-3.5 py-1.5 text-xs font-semibold text-sky-200">
              <Sparkles className="h-3.5 w-3.5 text-[#FFF200]" />
              <span>DTF · Sublimación · DTF UV · 100% Local y Offline</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
              El armador de pliegos profesional que{' '}
              <span className="bg-gradient-to-r from-[#00AEEF] via-[#EC008C] to-[#FFF200] bg-clip-text text-transparent">
                ahorra hasta 35% de rollo
              </span>{' '}
              en tu taller
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              <strong>ImpriFit</strong> reúne todo lo que necesita tu taller de
              estampado en una sola app instalable: recorte de fondo con IA
              local + pincel circular, mejora de nitidez 2x, dorsales deportivos
              en lote, pre-flight DTF, trazado de corte <code>.SVG</code>,
              cálculo de costos en pesos y exportación real a{' '}
              <strong>300 DPI</strong>.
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
                href={`https://wa.me/573184849332?text=${encodeURIComponent(
                  'Hola! Quiero más información sobre ImpriFit para mi taller de estampado.',
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-5 py-3.5 text-sm font-semibold text-emerald-200 transition hover:bg-[#25D366]/20"
              >
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
                <span>Hablar por WhatsApp</span>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Windows, macOS, Android e iOS
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#00AEEF]" />
                Tus archivos nunca salen de tu PC
              </span>
              <span className="flex items-center gap-1.5">
                <WifiOff className="h-4 w-4 text-violet-400" />
                Funciona sin internet
              </span>
            </div>
          </div>

          {/* Interactive Hero Showcase Card */}
          <div className="relative">
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d1428]/90 p-6 shadow-[0_25px_80px_rgba(0,0,0,0.65)] backdrop-blur">
              {/* Modality Switcher Pills inside Showcase */}
              <div className="mb-4 flex items-center justify-between gap-2">
                <div
                  className="inline-flex rounded-xl border border-white/10 bg-slate-950/80 p-1"
                  role="tablist"
                  aria-label="Vista previa por modalidad"
                >
                  {(['dtf', 'sublimation', 'uv'] as const).map((key) => {
                    const item = SHOWCASE_MODES[key];
                    const active = showcaseMode === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setShowcaseMode(key)}
                        className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${
                          active
                            ? item.badgeClass
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-500/30">
                  {activeShowcase.usage}
                </span>
              </div>

              {/* Mock app topbar */}
              <div className="mb-5 flex items-center gap-3 border-b border-white/10 pb-4">
                <img
                  src="/logo-imprifit.png"
                  alt="Logo ImpriFit"
                  className="animate-logo-float h-14 w-14 object-contain"
                />
                <div>
                  <p className="text-sm font-bold text-white">
                    {activeShowcase.sheetTitle}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {activeShowcase.subtitle}
                  </p>
                </div>
              </div>

              {/* Key metrics grid */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {activeShowcase.metric1Label}
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#00AEEF]">
                    {activeShowcase.metric1Value}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {activeShowcase.metric1Sub}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {activeShowcase.metric2Label}
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#EC008C]">
                    {activeShowcase.metric2Value}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {activeShowcase.metric2Sub}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {activeShowcase.metric3Label}
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-[#FFF200]">
                    {activeShowcase.metric3Value}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {activeShowcase.metric3Sub}
                  </p>
                </div>
              </div>

              {/* Quick feature pills */}
              <div className="mt-4 flex flex-wrap gap-1.5 text-[10px] font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                  <Paintbrush className="h-3 w-3 text-violet-400" />
                  Pincel Borrar / Restaurar
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                  <Wand2 className="h-3 w-3 text-[#EC008C]" />
                  Nitidez IA 2x
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                  <ClipboardPaste className="h-3 w-3 text-[#00AEEF]" />
                  Pegar Ctrl+V
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                  <Undo2 className="h-3 w-3 text-emerald-400" />
                  Ctrl+Z / Ctrl+Y
                </span>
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
                        <span>Pre-descargar IA offline (1 sola vez)</span>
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

      {/* 3 Modalities Section */}
      <section
        id="modalidades"
        className="relative border-t border-white/10 bg-[#0b132b]/55 py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#00AEEF]">
              Una sola app para todo tu taller
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              DTF Textil, Sublimación y DTF UV integrados
            </h2>
            <p className="mt-3 text-sm text-slate-400">
              Cambia de modalidad en un clic con presets listos para producción
              y medidas personalizadas exactas en centímetros.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {MODALITY_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.name}
                  className="flex flex-col rounded-2xl border border-white/10 bg-[#0d1428]/85 p-6 transition hover:border-white/20"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${card.accent}`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{card.name}</span>
                    </div>
                  </div>
                  <p className="mt-3 font-mono text-[11px] font-semibold text-slate-400">
                    {card.tag}
                  </p>
                  <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-300">
                    {card.bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Local AI & Pre-flight Section */}
      <section id="ia-local" className="relative py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#EC008C]">
              Inteligencia Artificial y Pre-flight Técnico
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              Prepara archivos perfectos sin salir de ImpriFit
            </h2>
            <p className="mt-3 text-sm text-slate-400">
              Corrige fondos, mejora resolución, retoca bordes con pincel y
              asegura impresiones DTF y stickers sin defectos antes de mandar al
              RIP.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            {AI_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex gap-4 rounded-2xl border border-white/10 bg-[#0d1428]/80 p-6 transition hover:border-white/20"
                >
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 ${feat.accent}`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {feat.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Technical capabilities ribbon */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
              <Contrast className="h-3.5 w-3.5 text-sky-400" />
              Knockout Black + Halftone
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
              <Sticker className="h-3.5 w-3.5 text-violet-400" />
              Borde Die-Cut + Corte .SVG
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
              <Printer className="h-3.5 w-3.5 text-emerald-400" />
              PNG Transparente 300 DPI
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
              <FileText className="h-3.5 w-3.5 text-amber-400" />
              Hoja de Trabajo PDF
            </span>
          </div>
        </div>
      </section>

      {/* Workshop & Profitability Section */}
      <section
        id="taller"
        className="relative border-t border-white/10 bg-[#0b132b]/55 py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FFF200]">
              Herramientas comerciales y de producción
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              Controla costos, pedidos y entregas en segundos
            </h2>
            <p className="mt-3 text-sm text-slate-400">
              Diseñado para talleres reales: menos desperdicio de material,
              cotizaciones más rápidas y cero confusiones al cortar y entregar.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WORKSHOP_FEATURES.map((feat) => {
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
            <span className="text-xs font-bold uppercase tracking-widest text-[#00AEEF]">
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
                title: 'Instala ImpriFit en tu equipo',
                desc: 'Descarga la PWA con un clic. Se ejecuta 100% local en Windows, Mac o móvil y guarda tus proyectos automáticamente sin internet.',
              },
              {
                step: '02',
                title: 'Sube, pega (Ctrl+V) o crea dorsales',
                desc: 'Arrastra diseños, genera nombres y números en lote, quita fondos con IA local cuando lo necesites y retoca detalles con el pincel circular.',
              },
              {
                step: '03',
                title: 'Auto-acomoda, cotiza y exporta',
                desc: 'Optimiza el pliego por Silueta Real, completa el metro, cotiza por WhatsApp y descarga PNG 300 DPI, ZIP multi-pliego y Hoja PDF.',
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
        className="relative border-t border-white/10 bg-[#0b132b]/55 py-20"
      >
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FFF200]">
              Precios en Pesos Colombianos (COP)
            </span>
            <h2 className="mt-2 text-3xl font-extrabold text-white">
              Paga una sola vez o mes a mes
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Empieza gratis hoy mismo y activa tu licencia por WhatsApp cuando
              necesites exportaciones ilimitadas.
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
                    <span>DTF, Sublimación (Espejo) y DTF UV 29×39 cm</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00AEEF]" />
                    <span>IA local + Pincel circular + Auto-acomodo</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00AEEF]" />
                    <span>Nombres y Números + Pre-flight DTF & .SVG</span>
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
              Instala la aplicación en segundos y empieza a ahorrar tiempo,
              rollo y dinero en cada pliego DTF, Sublimación o UV que imprimas.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleDownloadClick()}
                disabled={isInstallingPwa}
                className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#00AEEF] via-sky-400 to-cyan-300 px-7 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_35px_rgba(0,174,239,0.4)] transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-60"
              >
                {isInstallingPwa ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Download className="h-5 w-5" />
                )}
                <span>Descargar ImpriFit ahora</span>
              </button>
              <a
                href={`https://wa.me/573184849332?text=${encodeURIComponent(
                  'Hola! Quiero activar mi licencia de ImpriFit.',
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-6 py-3.5 text-sm font-bold text-emerald-200 transition hover:bg-[#25D366]/20"
              >
                <MessageCircle className="h-4 w-4 text-[#25D366]" />
                <span>WhatsApp: 318 484 9332</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 text-center text-xs text-slate-500">
        <p>
          © {CURRENT_YEAR} ImpriFit · DTF, Sublimación y DTF UV · 100% local y
          offline.
        </p>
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
