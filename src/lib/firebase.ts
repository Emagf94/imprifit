import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const SUPER_ADMIN_EMAIL = 'emagf94@gmail.com';

const firebaseConfig = {
  apiKey: 'AIzaSyDyJTBFfrX8p5i-2Xk8QJQPOT3vlS1YFq8',
  authDomain: 'imprifit.firebaseapp.com',
  projectId: 'imprifit',
  storageBucket: 'imprifit.firebasestorage.app',
  messagingSenderId: '1086280151722',
  appId: '1:1086280151722:web:abd9999de86be9cf8816d3',
  measurementId: 'G-C6NPFWGVXJ',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
export const firestoreDb = getFirestore(firebaseApp);
export const googleAuthProvider = new GoogleAuthProvider();

let analyticsInstance: Analytics | null = null;

if (typeof window !== 'undefined') {
  void isSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      analyticsInstance = null;
    });
}

export function getFirebaseAnalytics(): Analytics | null {
  return analyticsInstance;
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}
