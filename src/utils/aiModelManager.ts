import { preload } from '@imgly/background-removal';
import {
  getAiModelPublicPath,
  installResilientAiFetch,
} from './resilientAiFetch';

const AI_MODEL_INSTALLED_KEY = 'pliegolocal-ai-model-installed-v1';

export interface AiInstallStatus {
  installed: boolean;
  storagePersisted: boolean;
  usageMb: number | null;
  quotaMb: number | null;
}

/**
 * Requests persistent browser storage so the OS/browser won't evict the cached
 * ONNX/WASM AI model or IndexedDB projects under disk pressure.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }

  try {
    const alreadyPersisted = await navigator.storage.persisted();
    if (alreadyPersisted) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Checks whether the local AI background-removal model is marked installed
 * and reads current browser storage quota usage.
 */
export async function getAiInstallStatus(): Promise<AiInstallStatus> {
  const installedFlag =
    typeof localStorage !== 'undefined' &&
    localStorage.getItem(AI_MODEL_INSTALLED_KEY) === 'true';

  let storagePersisted = false;
  let usageMb: number | null = null;
  let quotaMb: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        storagePersisted = await navigator.storage.persisted();
      }
      if (navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        if (typeof estimate.usage === 'number') {
          usageMb = Math.round((estimate.usage / (1024 * 1024)) * 10) / 10;
        }
        if (typeof estimate.quota === 'number') {
          quotaMb = Math.round((estimate.quota / (1024 * 1024)) * 10) / 10;
        }
      }
    } catch {
      // Ignore estimate errors on restricted contexts.
    }
  }

  return {
    installed: installedFlag,
    storagePersisted,
    usageMb,
    quotaMb,
  };
}

/**
 * Downloads and caches the local ONNX/WASM model permanently in the device's
 * CacheStorage (Workbox CacheFirst, 1 year) and requests persistent storage.
 */
export async function installAiModelPermanently(
  onProgress?: (percent: number, label: string) => void,
): Promise<AiInstallStatus> {
  installResilientAiFetch();
  await requestPersistentStorage();
  onProgress?.(2, 'Solicitando almacenamiento permanente...');

  await preload({
    publicPath: getAiModelPublicPath(),
    model: 'isnet_fp16',
    device: 'cpu',
    proxyToWorker: false,
    progress: (key: string, current: number, total: number) => {
      const ratio = total > 0 ? Math.min(1, current / total) : 0;
      const percent = Math.max(5, Math.min(99, Math.round(ratio * 100)));
      const label = key.startsWith('fetch:')
        ? 'Descargando modelo IA al equipo...'
        : 'Inicializando motor WASM local...';
      onProgress?.(percent, label);
    },
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(AI_MODEL_INSTALLED_KEY, 'true');
  }

  onProgress?.(100, 'IA instalada permanentemente');
  return getAiInstallStatus();
}
