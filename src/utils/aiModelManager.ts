import {
  BG_REMOVAL_MODELS,
  type BgRemovalModelKey,
} from '../store/useSheetStore';
import { preloadBiRefNetModel } from './biRefNetEngine';

const AI_MODEL_INSTALLED_KEY = 'imprifit-birefnet-installed-v1';

export interface AiInstallStatus {
  installed: boolean;
  storagePersisted: boolean;
  usageMb: number | null;
  quotaMb: number | null;
}

/**
 * Requests persistent browser storage so the OS/browser won't evict the cached
 * ONNX/WASM AI models or IndexedDB projects under disk pressure.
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
 * Checks whether the local BiRefNet AI model is marked installed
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
 * Downloads and caches BiRefNet locally in the browser's CacheStorage
 * and requests persistent storage for 100% offline use.
 */
export async function installAiModelPermanently(
  onProgress?: (percent: number, label: string) => void,
  modelKey: BgRemovalModelKey = 'lite',
): Promise<AiInstallStatus> {
  await requestPersistentStorage();
  const spec = BG_REMOVAL_MODELS[modelKey];
  onProgress?.(2, `Preparando ${spec.shortLabel} (${spec.sizeHint})...`);

  await preloadBiRefNetModel(modelKey, (percent, phase) => {
    const label =
      phase === 'downloading'
        ? `Descargando ${spec.shortLabel} al equipo...`
        : `Inicializando ${spec.shortLabel}...`;
    onProgress?.(Math.max(4, Math.min(99, percent)), label);
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(AI_MODEL_INSTALLED_KEY, 'true');
  }

  onProgress?.(100, `${spec.shortLabel} instalado permanentemente`);
  return getAiInstallStatus();
}
