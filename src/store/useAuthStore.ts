import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  firebaseAuth,
  firestoreDb,
  googleAuthProvider,
  isSuperAdminEmail,
} from '../lib/firebase';

export type PlanType = 'free' | 'monthly' | 'lifetime';
export type UserRole = 'user' | 'superadmin';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  plan: PlanType;
  licenseKey?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface LicenseRecord {
  code: string;
  plan: Exclude<PlanType, 'free'>;
  active: boolean;
  assignedToEmail: string | null;
  assignedToUid: string | null;
  createdBy: string;
  createdAt: string;
  redeemedAt: string | null;
}

export interface PlanDefinition {
  id: Exclude<PlanType, 'free'>;
  name: string;
  priceLabel: string;
  billingPeriod: string;
  badge?: string;
  features: string[];
}

export const SAAS_PLANS: readonly PlanDefinition[] = [
  {
    id: 'monthly',
    name: 'Pro Mensual',
    priceLabel: '$15.000',
    billingPeriod: 'COP / mes',
    features: [
      'Exportaciones PNG 300 DPI ilimitadas',
      'Recorte de fondo IA 100% local e ilimitado',
      'Auto-acomodo por Silueta Real y Cajas',
      'Actualizaciones continuas incluidas',
    ],
  },
  {
    id: 'lifetime',
    name: 'Licencia de por vida',
    priceLabel: '$75.000',
    billingPeriod: 'COP pago único',
    badge: 'Más popular',
    features: [
      'Todo lo incluido en Pro Mensual',
      'Un solo pago, sin mensualidades',
      'Uso permanente en este equipo',
      'IA local offline sin límites',
    ],
  },
];

interface AuthState {
  user: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  exportsToday: number;
  lastExportDate: string;

  initAuthListener: () => () => void;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
  ) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  redeemLicenseKey: (rawCode: string) => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  recordExport: () => void;
  canExportToday: () => boolean;
  logout: () => Promise<void>;

  // Super Admin actions (only permitted for emagf94@gmail.com)
  createLicenseKey: (
    plan: Exclude<PlanType, 'free'>,
    assignedToEmail?: string,
  ) => Promise<LicenseRecord>;
  listLicenses: () => Promise<LicenseRecord[]>;
  toggleLicenseActive: (code: string, active: boolean) => Promise<void>;
  listUsers: () => Promise<UserProfile[]>;
  adminUpdateUserPlan: (uid: string, plan: PlanType) => Promise<void>;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function generateLicenseCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBlock = (len: number) => {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  };
  return `IMPRIFIT-${randomBlock(4)}-${randomBlock(4)}`;
}

function mapFirebaseError(error: unknown): Error {
  if (error instanceof Error) {
    const code = (error as { code?: string }).code ?? '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
      return new Error(
        'Correo o contraseña incorrectos. Si aún no tienes cuenta, cambia a "Crear cuenta" o usa Google.',
      );
    }
    if (code === 'auth/user-not-found') {
      return new Error('No existe una cuenta registrada con ese correo.');
    }
    if (code === 'auth/email-already-in-use') {
      return new Error('Este correo ya está registrado. Inicia sesión.');
    }
    if (code === 'auth/weak-password') {
      return new Error('La contraseña debe tener al menos 6 caracteres.');
    }
    if (code === 'auth/popup-closed-by-user') {
      return new Error('Inicio de sesión con Google cancelado.');
    }
    if (code === 'auth/unauthorized-domain') {
      return new Error(
        'Dominio no autorizado en Firebase. Agrega este dominio en Firebase Console → Authentication → Settings → Authorized domains.',
      );
    }
    if (code === 'auth/operation-not-allowed') {
      return new Error(
        'Este método de acceso no está habilitado en Firebase Console → Authentication → Sign-in method.',
      );
    }
    if (code === 'permission-denied') {
      return new Error(
        'Permiso denegado en Firestore. Verifica las reglas de seguridad de Firebase.',
      );
    }
    return error;
  }
  return new Error('Error inesperado de autenticación.');
}

function buildImmediateProfile(
  fbUser: FirebaseUser,
  fallbackName?: string,
): UserProfile {
  const email = (fbUser.email ?? '').trim().toLowerCase();
  const isSuperAdmin = isSuperAdminEmail(email);
  const nowIso = new Date().toISOString();
  const cached = useAuthStore.getState().user;

  if (cached && cached.uid === fbUser.uid) {
    return {
      ...cached,
      email: email || cached.email,
      role: isSuperAdmin ? 'superadmin' : cached.role,
      plan: isSuperAdmin ? 'lifetime' : cached.plan,
    };
  }

  return {
    uid: fbUser.uid,
    name:
      fallbackName?.trim() ||
      fbUser.displayName ||
      email.split('@')[0] ||
      'Usuario',
    email,
    role: isSuperAdmin ? 'superadmin' : 'user',
    plan: isSuperAdmin ? 'lifetime' : 'free',
    licenseKey: null,
    expiresAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

async function syncUserProfileWithFirestore(
  fbUser: FirebaseUser,
  fallbackName?: string,
): Promise<UserProfile> {
  const defaultProfile = buildImmediateProfile(fbUser, fallbackName);
  const email = defaultProfile.email;
  const isSuperAdmin = isSuperAdminEmail(email);
  const nowIso = new Date().toISOString();

  try {
    const userRef = doc(firestoreDb, 'users', fbUser.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      await setDoc(userRef, defaultProfile, { merge: true });
      return defaultProfile;
    }

    const data = snap.data() as Partial<UserProfile>;
    let plan: PlanType = isSuperAdmin ? 'lifetime' : (data.plan ?? 'free');
    let expiresAt: string | null = data.expiresAt ?? null;

    // Auto-expire monthly plans whose expiration timestamp has passed.
    if (
      !isSuperAdmin &&
      plan === 'monthly' &&
      expiresAt &&
      new Date(expiresAt).getTime() < Date.now()
    ) {
      plan = 'free';
      expiresAt = null;
      await setDoc(userRef, { plan, expiresAt, updatedAt: nowIso }, { merge: true });
    }

    const synced: UserProfile = {
      uid: fbUser.uid,
      name: data.name || defaultProfile.name,
      email: email || data.email || '',
      role: isSuperAdmin ? 'superadmin' : (data.role ?? 'user'),
      plan,
      licenseKey: data.licenseKey ?? null,
      expiresAt,
      createdAt: data.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    // Always persist latest name/email/updatedAt so Firestore stays in sync.
    await setDoc(userRef, synced, { merge: true });

    return synced;
  } catch (err) {
    console.error('[ImpriFit] Error sincronizando usuario en Firestore:', err);
    // Offline fallback: preserve cached profile if it matches this UID.
    const cached = useAuthStore.getState().user;
    if (cached && cached.uid === fbUser.uid) {
      return cached;
    }
    return defaultProfile;
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      authReady: false,
      authError: null,
      exportsToday: 0,
      lastExportDate: getTodayIso(),

      initAuthListener: () => {
        // Safety fallback: never stay stuck on "Verificando sesión..." even if
        // Firebase iframe/network is slow or offline.
        const safetyTimer = window.setTimeout(() => {
          if (!get().authReady) {
            set({ authReady: true });
          }
        }, 3500);

        // Resolve any pending Google redirect login (used when COOP blocks popups).
        void getRedirectResult(firebaseAuth)
          .then((result) => {
            if (result?.user) {
              const immediate = buildImmediateProfile(result.user);
              set({ user: immediate, authReady: true, authError: null });
              void syncUserProfileWithFirestore(result.user).then((profile) => {
                set({ user: profile });
              });
            }
          })
          .catch((error: unknown) => {
            const mapped = mapFirebaseError(error);
            set({ authError: mapped.message, authReady: true });
          });

        const unsubscribe = onAuthStateChanged(firebaseAuth, (fbUser) => {
          window.clearTimeout(safetyTimer);
          if (!fbUser) {
            set({ user: null, authReady: true });
            return;
          }

          // Unblock UI immediately with Firebase Auth user, then sync Firestore in background.
          const immediate = buildImmediateProfile(fbUser);
          set({ user: immediate, authReady: true, authError: null });

          void syncUserProfileWithFirestore(fbUser).then((profile) => {
            set({ user: profile });
          });
        });

        return () => {
          window.clearTimeout(safetyTimer);
          unsubscribe();
        };
      },

      loginWithEmail: async (email, password) => {
        try {
          const cred = await signInWithEmailAndPassword(
            firebaseAuth,
            email.trim(),
            password,
          );
          const immediate = buildImmediateProfile(cred.user);
          set({ user: immediate, authReady: true, authError: null });
          void syncUserProfileWithFirestore(cred.user).then((profile) => {
            set({ user: profile });
          });
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      registerWithEmail: async (name, email, password) => {
        try {
          const cred = await createUserWithEmailAndPassword(
            firebaseAuth,
            email.trim(),
            password,
          );
          const cleanName = name.trim();
          if (cleanName) {
            await updateProfile(cred.user, { displayName: cleanName });
          }
          const immediate = buildImmediateProfile(cred.user, cleanName);
          set({ user: immediate, authReady: true, authError: null });
          void syncUserProfileWithFirestore(cred.user, cleanName).then(
            (profile) => {
              set({ user: profile });
            },
          );
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      loginWithGoogle: async () => {
        set({ authError: null });
        try {
          googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
          const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
          const immediate = buildImmediateProfile(cred.user);
          set({ user: immediate, authReady: true, authError: null });
          void syncUserProfileWithFirestore(cred.user).then((profile) => {
            set({ user: profile });
          });
        } catch (error) {
          const code = (error as { code?: string })?.code ?? '';
          if (
            code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment'
          ) {
            await signInWithRedirect(firebaseAuth, googleAuthProvider);
            return;
          }
          const mapped = mapFirebaseError(error);
          set({ authError: mapped.message });
          throw mapped;
        }
      },

      redeemLicenseKey: async (rawCode) => {
        const currentUser = get().user;
        if (!currentUser) {
          throw new Error('Debes iniciar sesión para activar una licencia.');
        }

        const code = rawCode.trim().toUpperCase();
        if (!code) {
          throw new Error('Ingresa una clave de licencia válida.');
        }

        try {
          const licenseRef = doc(firestoreDb, 'licenses', code);
          const snap = await getDoc(licenseRef);

          if (!snap.exists()) {
            throw new Error('La clave de licencia no existe en ImpriFit.');
          }

          const license = snap.data() as LicenseRecord;
          if (!license.active) {
            throw new Error('Esta licencia ha sido revocada o desactivada.');
          }

          if (
            license.redeemedAt &&
            license.assignedToUid &&
            license.assignedToUid !== currentUser.uid
          ) {
            throw new Error('Esta licencia ya fue utilizada por otra cuenta.');
          }

          if (
            license.assignedToEmail &&
            license.assignedToEmail.toLowerCase() !==
              currentUser.email.toLowerCase()
          ) {
            throw new Error(
              `Esta licencia está reservada para ${license.assignedToEmail}.`,
            );
          }

          const nowIso = new Date().toISOString();
          const expiresAt =
            license.plan === 'monthly'
              ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
              : null;

          await updateDoc(licenseRef, {
            assignedToUid: currentUser.uid,
            assignedToEmail: currentUser.email,
            redeemedAt: license.redeemedAt ?? nowIso,
          });

          const userRef = doc(firestoreDb, 'users', currentUser.uid);
          await updateDoc(userRef, {
            plan: license.plan,
            licenseKey: code,
            expiresAt,
            updatedAt: nowIso,
          });

          set({
            user: {
              ...currentUser,
              plan: license.plan,
              licenseKey: code,
              expiresAt,
              updatedAt: nowIso,
            },
          });
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      refreshUserProfile: async () => {
        const fbUser = firebaseAuth.currentUser;
        if (!fbUser) return;
        const profile = await syncUserProfileWithFirestore(fbUser);
        set({ user: profile });
      },

      recordExport: () => {
        const today = getTodayIso();
        const state = get();
        const count =
          state.lastExportDate === today ? state.exportsToday + 1 : 1;
        set({ exportsToday: count, lastExportDate: today });
      },

      canExportToday: () => {
        const state = get();
        if (!state.user) return false;
        if (
          state.user.role === 'superadmin' ||
          state.user.plan === 'monthly' ||
          state.user.plan === 'lifetime'
        ) {
          return true;
        }
        const today = getTodayIso();
        const count = state.lastExportDate === today ? state.exportsToday : 0;
        return count < 2;
      },

      logout: async () => {
        await signOut(firebaseAuth);
        set({ user: null });
      },

      // --- Super Admin Actions ---
      createLicenseKey: async (plan, assignedToEmail) => {
        const currentUser = get().user;
        if (!currentUser || !isSuperAdminEmail(currentUser.email)) {
          throw new Error('Acceso restringido solo al Super Usuario.');
        }

        const code = generateLicenseCode();
        const cleanEmail = assignedToEmail?.trim().toLowerCase() || null;
        const record: LicenseRecord = {
          code,
          plan,
          active: true,
          assignedToEmail: cleanEmail,
          assignedToUid: null,
          createdBy: currentUser.email,
          createdAt: new Date().toISOString(),
          redeemedAt: null,
        };

        try {
          await setDoc(doc(firestoreDb, 'licenses', code), record);
          return record;
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      listLicenses: async () => {
        const currentUser = get().user;
        if (!currentUser || !isSuperAdminEmail(currentUser.email)) {
          throw new Error('Acceso restringido solo al Super Usuario.');
        }

        try {
          const q = query(
            collection(firestoreDb, 'licenses'),
            orderBy('createdAt', 'desc'),
          );
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as LicenseRecord);
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      toggleLicenseActive: async (code, active) => {
        const currentUser = get().user;
        if (!currentUser || !isSuperAdminEmail(currentUser.email)) {
          throw new Error('Acceso restringido solo al Super Usuario.');
        }

        try {
          await updateDoc(doc(firestoreDb, 'licenses', code), { active });
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      listUsers: async () => {
        const currentUser = get().user;
        if (!currentUser || !isSuperAdminEmail(currentUser.email)) {
          throw new Error('Acceso restringido solo al Super Usuario.');
        }

        try {
          const q = query(
            collection(firestoreDb, 'users'),
            orderBy('createdAt', 'desc'),
          );
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as UserProfile);
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },

      adminUpdateUserPlan: async (uid, plan) => {
        const currentUser = get().user;
        if (!currentUser || !isSuperAdminEmail(currentUser.email)) {
          throw new Error('Acceso restringido solo al Super Usuario.');
        }

        const nowIso = new Date().toISOString();
        const expiresAt =
          plan === 'monthly'
            ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
            : null;

        try {
          await updateDoc(doc(firestoreDb, 'users', uid), {
            plan,
            expiresAt,
            updatedAt: nowIso,
          });
        } catch (error) {
          throw mapFirebaseError(error);
        }
      },
    }),
    {
      name: 'imprifit-auth-store-v1',
      partialize: (state) => ({
        user: state.user,
        exportsToday: state.exportsToday,
        lastExportDate: state.lastExportDate,
      }),
    },
  ),
);
