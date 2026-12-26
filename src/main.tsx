import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Capture beforeinstallprompt early before React mounts so it is never missed.
declare global {
  interface Window {
    __imprifitInstallPrompt?: Event | null;
  }
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.__imprifitInstallPrompt = event;
});

// Register the Service Worker immediately so Chrome/Edge detects PWA installability
// both locally (localhost) and in production.
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
