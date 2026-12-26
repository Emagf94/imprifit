import {
  Check,
  Crown,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { isSuperAdminEmail } from '../lib/firebase';
import { SAAS_PLANS, useAuthStore } from '../store/useAuthStore';

const SUPER_ADMIN_WHATSAPP = '573184849332';

function buildWhatsAppLicenseUrl(
  planName: string,
  priceLabel: string,
  userEmail: string,
  userName: string,
): string {
  const message = `Hola! Quiero adquirir la licencia de ImpriFit:\n• Plan: ${planName} (${priceLabel})\n• Nombre: ${userName}\n• Correo de cuenta: ${userEmail}\n\nQuedo atento a los datos de pago para recibir mi código de activación.`;
  return `https://wa.me/${SUPER_ADMIN_WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export interface AuthGateModalProps {
  allowClose?: boolean;
  onClose?: () => void;
  onOpenSuperAdmin?: () => void;
}

export function AuthGateModal({
  allowClose = false,
  onClose,
  onOpenSuperAdmin,
}: AuthGateModalProps) {
  const user = useAuthStore((state) => state.user);
  const authError = useAuthStore((state) => state.authError);
  const exportsToday = useAuthStore((state) => state.exportsToday);
  const loginWithEmail = useAuthStore((state) => state.loginWithEmail);
  const registerWithEmail = useAuthStore((state) => state.registerWithEmail);
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const redeemLicenseKey = useAuthStore((state) => state.redeemLicenseKey);
  const logout = useAuthStore((state) => state.logout);

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    message: string;
  } | null>(null);

  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const handleAuthSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setIsBusy(true);

    try {
      if (authTab === 'login') {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail(name, email, password);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Error de autenticación.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFeedback(null);
    setIsBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar sesión con Google.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRedeemKey = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setIsBusy(true);

    try {
      await redeemLicenseKey(licenseKey);
      setLicenseKey('');
      setFeedback({
        type: 'success',
        message: 'Licencia activada y sincronizada con Firebase.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'No se pudo activar la clave.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cuenta y planes ImpriFit"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute top-4 right-4 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {!user ? (
          /* Firebase Auth Screen */
          <div className="mx-auto max-w-sm space-y-5 py-2">
            <div className="space-y-3 text-center">
              <div className="relative mx-auto flex h-28 w-28 items-center justify-center">
                <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#00AEEF]/30 via-[#EC008C]/25 to-[#FFF200]/20 blur-2xl" />
                <img
                  src="/logo-imprifit.png"
                  alt="Logo ImpriFit"
                  className="animate-logo-float relative h-24 w-24 object-contain"
                />
              </div>
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                {authTab === 'login'
                  ? 'Ingresa a ImpriFit'
                  : 'Crea tu cuenta en ImpriFit'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Inicia sesión con tu cuenta de Firebase para validar tu licencia
                y sincronizar tu plan.
              </p>
            </div>

            {/* Login / Register switch */}
            <div className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-zinc-100 p-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setFeedback(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  authTab === 'login'
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setFeedback(null);
                }}
                className={`rounded-md py-1.5 font-medium transition ${
                  authTab === 'register'
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                Crear cuenta
              </button>
            </div>

            <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3">
              {authTab === 'register' && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-300">
                    Nombre o taller
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Taller DTF Sur"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none transition focus:border-sky-500"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-300">
                  Correo electrónico
                </span>
                <input
                  type="email"
                  required
                  placeholder="tu@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none transition focus:border-sky-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-300">
                  Contraseña
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none transition focus:border-sky-500"
                />
              </label>

              <button
                type="submit"
                disabled={isBusy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
              >
                {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {authTab === 'login' ? 'Iniciar sesión' : 'Registrarme'}
                </span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-1 border-t border-slate-800" />
              <span className="px-3 text-[10px] uppercase text-slate-500">
                o continuar con
              </span>
              <div className="flex-1 border-t border-slate-800" />
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleGoogleSignIn()}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-700 bg-white px-4 py-2.5 text-xs font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100 disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z"
                  />
                </svg>
              )}
              <span>
                {authTab === 'login'
                  ? 'Ingresar con Google'
                  : 'Registrarse con Google'}
              </span>
            </button>

            {(feedback || authError) && (
              <p
                className={`text-center text-xs ${
                  feedback?.type === 'success'
                    ? 'text-emerald-400'
                    : 'text-red-400'
                }`}
              >
                {feedback?.message ?? authError}
              </p>
            )}
          </div>
        ) : (
          /* Account & Firebase Licensing View */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4 pr-8">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-sky-400">
                  {isSuperAdmin ? (
                    <Shield className="h-5 w-5 text-amber-400" />
                  ) : (
                    <Crown className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-white">
                      {user.name}
                    </h2>
                    {isSuperAdmin && (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/40">
                        Super Usuario
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">{user.email}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSuperAdmin && onOpenSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose?.();
                      onOpenSuperAdmin();
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>Panel Licencias</span>
                  </button>
                )}

                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    user.plan === 'lifetime'
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                      : user.plan === 'monthly'
                        ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {user.plan === 'lifetime'
                    ? 'De por vida'
                    : user.plan === 'monthly'
                      ? 'Pro Mensual'
                      : `Gratis (${Math.max(0, 2 - exportsToday)}/2 hoy)`}
                </span>

                <button
                  type="button"
                  onClick={() => void logout()}
                  title="Cerrar sesión"
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 transition hover:bg-slate-700 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Salir</span>
                </button>
              </div>
            </div>

            {/* Pricing cards */}
            <div className="grid gap-3 sm:grid-cols-2">
              {SAAS_PLANS.map((plan) => {
                const isActive = user.plan === plan.id;
                const isLifetime = plan.id === 'lifetime';

                return (
                  <div
                    key={plan.id}
                    className={`relative flex flex-col justify-between rounded-xl border p-4 ${
                      isLifetime
                        ? 'border-emerald-500/50 bg-emerald-950/20'
                        : 'border-slate-700 bg-slate-950/60'
                    }`}
                  >
                    {plan.badge && (
                      <span className="absolute -top-2.5 right-3 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                        {plan.badge}
                      </span>
                    )}

                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {plan.name}
                      </h3>
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-2xl font-extrabold text-white">
                          {plan.priceLabel}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {plan.billingPeriod}
                        </span>
                      </div>

                      <ul className="mt-3 space-y-1.5 text-[11px] text-slate-300">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {isActive ? (
                      <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-2 text-center text-[11px] font-semibold text-emerald-300">
                        Plan activo ✓
                      </div>
                    ) : (
                      <a
                        href={buildWhatsAppLicenseUrl(
                          plan.name,
                          `${plan.priceLabel} ${plan.billingPeriod}`,
                          user.email,
                          user.name,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#25D366] py-2 text-xs font-bold text-slate-950 transition hover:brightness-110"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Solicitar por WhatsApp</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Firestore License key activation */}
            <form
              onSubmit={(e) => void handleRedeemKey(e)}
              className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                <span>Activar clave de licencia ImpriFit</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Apenas se confirme tu pago por WhatsApp (318 484 9332), el
                administrador te enviará tu código para activarlo aquí.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="IMPRIFIT-XXXX-XXXX"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs uppercase text-white outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Activar clave</span>
                </button>
              </div>
              {user.licenseKey && (
                <p className="font-mono text-[10px] text-slate-400">
                  Licencia actual: {user.licenseKey}
                </p>
              )}
            </form>

            {feedback && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === 'error'
                    ? 'border-red-500/30 bg-red-950/40 text-red-200'
                    : 'border-emerald-500/30 bg-emerald-950/40 text-emerald-200'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{feedback.message}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default AuthGateModal;
