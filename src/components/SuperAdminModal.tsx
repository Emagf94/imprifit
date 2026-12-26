import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { isSuperAdminEmail } from '../lib/firebase';
import {
  useAuthStore,
  type LicenseRecord,
  type PlanType,
  type UserProfile,
} from '../store/useAuthStore';

export interface SuperAdminModalProps {
  onClose: () => void;
}

export function SuperAdminModal({ onClose }: SuperAdminModalProps) {
  const user = useAuthStore((state) => state.user);
  const createLicenseKey = useAuthStore((state) => state.createLicenseKey);
  const listLicenses = useAuthStore((state) => state.listLicenses);
  const toggleLicenseActive = useAuthStore(
    (state) => state.toggleLicenseActive,
  );
  const listUsers = useAuthStore((state) => state.listUsers);
  const adminUpdateUserPlan = useAuthStore(
    (state) => state.adminUpdateUserPlan,
  );

  const [tab, setTab] = useState<'licenses' | 'users'>('licenses');
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newPlan, setNewPlan] = useState<Exclude<PlanType, 'free'>>('lifetime');
  const [assignedEmail, setAssignedEmail] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const authorized = isSuperAdminEmail(user?.email);

  const loadData = useCallback(async () => {
    if (!authorized) return;
    setIsLoading(true);
    setError(null);
    try {
      const [licenseList, userList] = await Promise.all([
        listLicenses(),
        listUsers(),
      ]);
      setLicenses(licenseList);
      setUsers(userList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al cargar datos de Firestore.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [authorized, listLicenses, listUsers]);

  useEffect(() => {
    if (!authorized) return;
    let active = true;

    Promise.all([listLicenses(), listUsers()])
      .then(([licenseList, userList]) => {
        if (!active) return;
        setLicenses(licenseList);
        setUsers(userList);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Error al cargar datos de Firestore.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authorized, listLicenses, listUsers]);

  if (!authorized) return null;

  const handleGenerateLicense = async (event: FormEvent) => {
    event.preventDefault();
    setIsCreating(true);
    setError(null);
    try {
      const created = await createLicenseKey(newPlan, assignedEmail);
      setLicenses((prev) => [created, ...prev]);
      setAssignedEmail('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo generar la licencia.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleToggleLicense = async (code: string, nextActive: boolean) => {
    setError(null);
    try {
      await toggleLicenseActive(code, nextActive);
      setLicenses((prev) =>
        prev.map((item) =>
          item.code === code ? { ...item, active: nextActive } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo actualizar la licencia.',
      );
    }
  };

  const handleChangeUserPlan = async (uid: string, plan: PlanType) => {
    setError(null);
    try {
      await adminUpdateUserPlan(uid, plan);
      setUsers((prev) =>
        prev.map((item) => (item.uid === uid ? { ...item, plan } : item)),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo actualizar el usuario.',
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Panel Super Usuario ImpriFit"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-white text-zinc-900 shadow-2xl dark:border-amber-500/30 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/30 dark:text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Panel Super Usuario · ImpriFit
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={isLoading}
              title="Actualizar desde Firebase"
              className="rounded-lg border border-zinc-200 bg-zinc-50 p-1.5 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-950/50 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('licenses')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'licenses'
                ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Licencias ({licenses.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('users')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === 'users'
                ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Usuarios ({users.length})</span>
          </button>
        </div>

        {error && (
          <div className="border-b border-red-500/30 bg-red-950/50 px-5 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'licenses' ? (
            <div className="space-y-4">
              {/* Generate License Form */}
              <form
                onSubmit={(e) => void handleGenerateLicense(e)}
                className="grid gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 sm:grid-cols-[160px_1fr_auto]"
              >
                <select
                  value={newPlan}
                  onChange={(e) =>
                    setNewPlan(e.target.value as Exclude<PlanType, 'free'>)
                  }
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="lifetime">De por vida ($75.000 COP)</option>
                  <option value="monthly">Pro Mensual ($15.000 COP)</option>
                </select>

                <input
                  type="email"
                  placeholder="Correo del cliente (opcional)"
                  value={assignedEmail}
                  onChange={(e) => setAssignedEmail(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />

                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  {isCreating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Generar clave</span>
                </button>
              </form>

              {/* Licenses List */}
              {isLoading ? (
                <div className="flex items-center justify-center py-10 text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : licenses.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Aún no has generado claves de licencia en Firestore.
                </p>
              ) : (
                <div className="space-y-2">
                  {licenses.map((lic) => (
                    <div
                      key={lic.code}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-white">
                            {lic.code}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              lic.plan === 'lifetime'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-sky-500/15 text-sky-300'
                            }`}
                          >
                            {lic.plan === 'lifetime' ? 'De por vida' : 'Mensual'}
                          </span>
                          {!lic.active && (
                            <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                              Revocada
                            </span>
                          )}
                          {lic.redeemedAt && (
                            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                              Canjeada
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {lic.assignedToEmail
                            ? `Asignada a: ${lic.assignedToEmail}`
                            : 'Disponible para cualquier cuenta'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(lic.code)}
                          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 transition hover:bg-slate-700"
                        >
                          {copiedCode === lic.code ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>Copiada</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>

                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `¡Pago confirmado! 🎉 Aquí tienes tu código de licencia de ImpriFit (${
                              lic.plan === 'lifetime'
                                ? 'Licencia de por vida'
                                : 'Pro Mensual'
                            }):\n\n🔑 ${lic.code}\n\nPara activarla:\n1. Abre ImpriFit e inicia sesión\n2. Ve a "Cuenta" → "Activar clave de licencia"\n3. Pega el código y presiona Activar.`,
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Enviar clave por WhatsApp"
                          className="flex items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/15 px-2.5 py-1 text-[11px] font-medium text-[#25D366] transition hover:bg-[#25D366]/25"
                        >
                          <MessageCircle className="h-3 w-3" />
                          <span>WhatsApp</span>
                        </a>

                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleLicense(lic.code, !lic.active)
                          }
                          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                            lic.active
                              ? 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          <Ban className="h-3 w-3" />
                          <span>{lic.active ? 'Revocar' : 'Reactivar'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Users Tab */
            <div className="space-y-2">
              {isLoading ? (
                <div className="flex items-center justify-center py-10 text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : users.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Aún no hay usuarios registrados.
                </p>
              ) : (
                users.map((u) => (
                  <div
                    key={u.uid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {u.name}{' '}
                        {u.role === 'superadmin' && (
                          <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Super Admin
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">{u.email}</p>
                    </div>

                    <select
                      value={u.plan}
                      disabled={u.role === 'superadmin'}
                      onChange={(e) =>
                        void handleChangeUserPlan(
                          u.uid,
                          e.target.value as PlanType,
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white outline-none focus:border-sky-500 disabled:opacity-50"
                    >
                      <option value="free">Gratis</option>
                      <option value="monthly">Pro Mensual</option>
                      <option value="lifetime">De por vida</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SuperAdminModal;
