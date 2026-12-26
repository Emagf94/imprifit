import JSZip from 'jszip';
import { saveProjectToIndexedDb } from '../db/dexieDb';
import {
  useSheetStore,
  type DesignFilters,
  type DesignItem,
  type PrintProvider,
  type SheetConfig,
} from '../store/useSheetStore';

interface ArchivedDesignEntry {
  id: string;
  groupId?: string;
  sheetIndex?: number;
  orderTag?: string;
  filters?: DesignFilters;
  name: string;
  assetPath: string;
  originalAssetPath?: string;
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

interface PliegoArchiveManifest {
  version: 1;
  app: 'ImpriFit';
  exportedAt: string;
  sheetConfig: SheetConfig;
  providers: PrintProvider[];
  selectedProviderId: string;
  designs: ArchivedDesignEntry[];
}

export interface ImportProjectResult {
  designCount: number;
  sheetCount: number;
}

/**
 * Packages the entire ImpriFit project (manifest.json + all image Blobs in assets/)
 * into a portable `.pliego` archive and triggers local download.
 */
export async function exportProjectArchive(): Promise<string> {
  const { sheetConfig, designs, providers, selectedProviderId } =
    useSheetStore.getState();

  const zip = new JSZip();
  const assetsFolder = zip.folder('assets');
  if (!assetsFolder) {
    throw new Error('No se pudo crear la carpeta assets dentro del archivo .pliego.');
  }

  const urlToAssetPath = new Map<string, string>();
  let assetCounter = 0;

  const packAsset = async (src: string): Promise<string> => {
    const existing = urlToAssetPath.get(src);
    if (existing) return existing;

    const response = await fetch(src);
    if (!response.ok) {
      throw new Error(`No se pudo leer una imagen del proyecto (${response.status}).`);
    }
    const blob = await response.blob();
    const ext =
      blob.type === 'image/jpeg'
        ? 'jpg'
        : blob.type === 'image/webp'
          ? 'webp'
          : 'png';

    assetCounter++;
    const fileName = `asset-${assetCounter}.${ext}`;
    const fullPath = `assets/${fileName}`;
    assetsFolder.file(fileName, blob);
    urlToAssetPath.set(src, fullPath);
    return fullPath;
  };

  const archivedDesigns: ArchivedDesignEntry[] = [];

  for (const item of designs) {
    const assetPath = await packAsset(item.src);
    let originalAssetPath: string | undefined;
    if (item.originalSrc && item.originalSrc !== item.src) {
      try {
        originalAssetPath = await packAsset(item.originalSrc);
      } catch {
        originalAssetPath = undefined;
      }
    }

    archivedDesigns.push({
      id: item.id,
      groupId: item.groupId,
      sheetIndex: item.sheetIndex ?? 0,
      orderTag: item.orderTag,
      filters: item.filters,
      name: item.name,
      assetPath,
      originalAssetPath,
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
  }

  const manifest: PliegoArchiveManifest = {
    version: 1,
    app: 'ImpriFit',
    exportedAt: new Date().toISOString(),
    sheetConfig,
    providers,
    selectedProviderId,
    designs: archivedDesigns,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const archiveBlob = await zip.generateAsync({ type: 'blob' });
  const filename = 'proyecto-pliego.pliego';

  const url = URL.createObjectURL(archiveBlob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return filename;
}

/**
 * Reads a `.pliego` portable project file, extracts its image Blobs from `assets/`,
 * restores the full sheet configuration and designs into Zustand, and persists
 * immediately to IndexedDB.
 */
export async function importProjectArchive(
  file: File,
): Promise<ImportProjectResult> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('Archivo .pliego inválido: no contiene manifest.json.');
  }

  const manifestText = await manifestFile.async('string');
  const manifest = JSON.parse(manifestText) as PliegoArchiveManifest;

  if (!manifest || !manifest.sheetConfig || !Array.isArray(manifest.designs)) {
    throw new Error('El formato del archivo .pliego está dañado o incompleto.');
  }

  const assetPathToUrl = new Map<string, string>();

  const loadAssetUrl = async (path: string): Promise<string | null> => {
    const cached = assetPathToUrl.get(path);
    if (cached) return cached;

    const entry = zip.file(path);
    if (!entry) return null;
    const blob = await entry.async('blob');
    const url = URL.createObjectURL(blob);
    assetPathToUrl.set(path, url);
    return url;
  };

  const restoredDesigns: DesignItem[] = [];
  let maxSheetIdx = 0;

  for (const meta of manifest.designs) {
    const src = await loadAssetUrl(meta.assetPath);
    if (!src) continue;

    let originalSrc: string | undefined;
    if (meta.originalAssetPath) {
      originalSrc = (await loadAssetUrl(meta.originalAssetPath)) ?? undefined;
    }

    const sheetIndex = meta.sheetIndex ?? 0;
    if (sheetIndex > maxSheetIdx) maxSheetIdx = sheetIndex;

    restoredDesigns.push({
      id: meta.id,
      groupId: meta.groupId ?? meta.id,
      sheetIndex,
      orderTag: meta.orderTag,
      filters: meta.filters,
      name: meta.name,
      src,
      originalSrc,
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
  store.updateSheetConfig(manifest.sheetConfig);
  store.setDesigns(restoredDesigns);
  store.setActiveSheetIndex(0);

  // Persist restored project immediately into IndexedDB
  await saveProjectToIndexedDb(
    useSheetStore.getState().sheetConfig,
    restoredDesigns,
  );

  return {
    designCount: restoredDesigns.length,
    sheetCount: maxSheetIdx + 1,
  };
}
