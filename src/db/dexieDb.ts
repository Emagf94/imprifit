import Dexie, { type EntityTable } from 'dexie';
import {
  useSheetStore,
  type DesignFilters,
  type DesignItem,
  type DesignTrimOffset,
  type SheetConfig,
} from '../store/useSheetStore';

const PROJECT_RECORD_ID = 'current-project';
const AUTOSAVE_DEBOUNCE_MS = 400;

export interface StoredDesignMetadata {
  id: string;
  groupId?: string;
  sheetIndex?: number;
  orderTag?: string;
  filters?: DesignFilters;
  name: string;
  assetId: string;
  originalAssetId?: string;
  trimOffset?: DesignTrimOffset;
  naturalWidth: number;
  naturalHeight: number;
  xCm: number;
  yCm: number;
  widthCm: number;
  heightCm: number;
  rotation: number;
  effectiveDpi: number;
  keepAspectRatio: boolean;
  bgRemoved: boolean;
}

export interface StoredProjectRecord {
  id: string;
  sheetConfig: SheetConfig;
  designs: StoredDesignMetadata[];
  updatedAt: number;
}

export interface StoredImageBlob {
  id: string;
  blob: Blob;
  updatedAt: number;
}

class PliegoLocalDatabase extends Dexie {
  projects!: EntityTable<StoredProjectRecord, 'id'>;
  images!: EntityTable<StoredImageBlob, 'id'>;

  constructor() {
    super('PliegoLocalDB');
    this.version(1).stores({
      projects: 'id, updatedAt',
      images: 'id, updatedAt',
    });
  }
}

export const pliegoDb = new PliegoLocalDatabase();

/**
 * In-memory cache mapping active Object URLs to their persisted IndexedDB asset IDs
 * so repeated autosaves during drag/resize never re-fetch or re-write unchanged blobs.
 */
const urlToAssetIdCache = new Map<string, string>();

async function ensureBlobStored(
  src: string,
  preferredAssetId?: string,
): Promise<string> {
  const cachedId = urlToAssetIdCache.get(src);
  if (cachedId) {
    return cachedId;
  }

  const assetId =
    preferredAssetId ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `asset-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`No se pudo leer el blob de imagen (${response.status}).`);
  }
  const blob = await response.blob();

  await pliegoDb.images.put({
    id: assetId,
    blob,
    updatedAt: Date.now(),
  });

  urlToAssetIdCache.set(src, assetId);
  return assetId;
}

/**
 * Persists the current sheet configuration, design metadata, and image Blobs
 * to IndexedDB, pruning any orphaned blobs no longer referenced by the sheet.
 */
export async function saveProjectToIndexedDb(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
): Promise<void> {
  const storedDesigns: StoredDesignMetadata[] = [];
  const referencedAssetIds = new Set<string>();

  for (const item of designs) {
    try {
      const assetId = await ensureBlobStored(item.src);
      referencedAssetIds.add(assetId);

      let originalAssetId: string | undefined;
      if (item.originalSrc && item.originalSrc !== item.src) {
        originalAssetId = await ensureBlobStored(item.originalSrc);
        referencedAssetIds.add(originalAssetId);
      }

      storedDesigns.push({
        id: item.id,
        groupId: item.groupId,
        sheetIndex: item.sheetIndex ?? 0,
        orderTag: item.orderTag,
        filters: item.filters,
        name: item.name,
        assetId,
        originalAssetId,
        trimOffset: item.trimOffset,
        naturalWidth: item.naturalWidth,
        naturalHeight: item.naturalHeight,
        xCm: item.xCm,
        yCm: item.yCm,
        widthCm: item.widthCm,
        heightCm: item.heightCm,
        rotation: item.rotation,
        effectiveDpi: item.effectiveDpi,
        keepAspectRatio: item.keepAspectRatio,
        bgRemoved: item.bgRemoved,
      });
    } catch {
      // Skip items whose temporary URL is no longer accessible.
    }
  }

  await pliegoDb.projects.put({
    id: PROJECT_RECORD_ID,
    sheetConfig,
    designs: storedDesigns,
    updatedAt: Date.now(),
  });

  // Prune unreferenced image blobs to keep IndexedDB storage lean.
  const allImageKeys = await pliegoDb.images.toCollection().primaryKeys();
  const orphanKeys = allImageKeys.filter(
    (key) => !referencedAssetIds.has(String(key)),
  );
  if (orphanKeys.length > 0) {
    await pliegoDb.images.bulkDelete(orphanKeys);
  }
}

/**
 * Loads the persisted project and image Blobs from IndexedDB and restores
 * them into the Zustand store with fresh Object URLs.
 */
export async function hydrateProjectFromIndexedDb(): Promise<boolean> {
  const record = await pliegoDb.projects.get(PROJECT_RECORD_ID);
  if (!record) return false;

  const restoredDesigns: DesignItem[] = [];

  for (const meta of record.designs) {
    const assetRecord = await pliegoDb.images.get(meta.assetId);
    if (!assetRecord) continue;

    const src = URL.createObjectURL(assetRecord.blob);
    urlToAssetIdCache.set(src, meta.assetId);

    let originalSrc: string | undefined;
    if (meta.originalAssetId) {
      const origRecord = await pliegoDb.images.get(meta.originalAssetId);
      if (origRecord) {
        originalSrc = URL.createObjectURL(origRecord.blob);
        urlToAssetIdCache.set(originalSrc, meta.originalAssetId);
      }
    }

    restoredDesigns.push({
      id: meta.id,
      groupId: meta.groupId ?? meta.id,
      sheetIndex: meta.sheetIndex ?? 0,
      orderTag: meta.orderTag,
      filters: meta.filters,
      name: meta.name,
      assetId: meta.assetId,
      src,
      originalSrc,
      trimOffset: meta.trimOffset,
      naturalWidth: meta.naturalWidth,
      naturalHeight: meta.naturalHeight,
      xCm: meta.xCm,
      yCm: meta.yCm,
      widthCm: meta.widthCm,
      heightCm: meta.heightCm,
      rotation: meta.rotation,
      effectiveDpi: meta.effectiveDpi,
      keepAspectRatio: meta.keepAspectRatio,
      bgRemoved: meta.bgRemoved,
      isProcessingBg: false,
    });
  }

  const store = useSheetStore.getState();
  store.updateSheetConfig(record.sheetConfig, false);
  store.setDesigns(restoredDesigns, false);
  store.clearHistory();

  return true;
}

/**
 * Subscribes to Zustand state changes and automatically persists the project
 * to IndexedDB with debouncing. Returns an unsubscribe cleanup function.
 */
export function startProjectAutoSave(
  onSaveStatusChange?: (status: 'saving' | 'saved' | 'error') => void,
): () => void {
  let timeoutId: number | null = null;
  let lastConfig = useSheetStore.getState().sheetConfig;
  let lastDesigns = useSheetStore.getState().designs;

  const unsubscribe = useSheetStore.subscribe((state) => {
    if (
      state.sheetConfig === lastConfig &&
      state.designs === lastDesigns
    ) {
      return;
    }

    lastConfig = state.sheetConfig;
    lastDesigns = state.designs;

    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }

    onSaveStatusChange?.('saving');

    timeoutId = window.setTimeout(() => {
      void saveProjectToIndexedDb(state.sheetConfig, state.designs)
        .then(() => {
          onSaveStatusChange?.('saved');
        })
        .catch(() => {
          onSaveStatusChange?.('error');
        });
    }, AUTOSAVE_DEBOUNCE_MS);
  });

  return () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
    unsubscribe();
  };
}
