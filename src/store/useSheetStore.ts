import { create } from 'zustand';
import { autoNestDesigns } from '../utils/nesting';
import { calculateEffectiveDpi, PRINT_DPI } from '../utils/units';

export type PrintModality = 'dtf' | 'sublimation' | 'uv';

export type BgRemovalModelKey = 'lite' | 'full';

export type BgRemovalExecutionBackend = 'webgpu' | 'wasm';

export interface BgRemovalModelSpec {
  key: BgRemovalModelKey;
  modelId: string;
  label: string;
  shortLabel: string;
  sizeHint: string;
  description: string;
}

export const BG_REMOVAL_MODELS: Record<BgRemovalModelKey, BgRemovalModelSpec> = {
  lite: {
    key: 'lite',
    modelId: 'onnx-community/BiRefNet_lite-ONNX',
    label: 'Estándar / Rápido (BiRefNet-lite)',
    shortLabel: 'BiRefNet-lite',
    sizeHint: '~109 MB',
    description: 'Recomendado para la mayoría de equipos y logos.',
  },
  full: {
    key: 'full',
    modelId: 'onnx-community/BiRefNet-ONNX',
    label: 'Ultra Detalle (BiRefNet Full)',
    shortLabel: 'BiRefNet Full',
    sizeHint: '~467 MB',
    description: 'Máxima precisión en cabello, mallas y bordes complejos.',
  },
};

export interface PrintProvider {
  id: string;
  name: string;
  widthCm: number;
  pricePerMeter: number;
  minBillableMeters: number;
}

export interface SheetConfig {
  /** Print production modality ('dtf' continuous roll vs 'sublimation' sheets/roll). */
  modality: PrintModality;
  /** Sheet width in centimeters (e.g., 58 cm standard DTF roll). */
  widthCm: number;
  /** Sheet height / length in centimeters. */
  heightCm: number;
  /** Target export resolution in DPI (defaults to 300). */
  dpi: number;
  /** Safe outer margin in centimeters. */
  marginCm: number;
  /** Spacing between nested designs in centimeters. */
  spacingCm: number;
  /** Canvas preview background color ('transparent' or hex color). */
  backgroundColor: string;
  /** Flip exported 300 DPI PNG horizontally (enabled by default in sublimation). */
  mirrorExport: boolean;
  /** Max length per sheet in cm before auto-splitting into multiple sheets (0 = continuous roll). */
  maxSheetLengthCm: number;
  /** Print subtle corner crop guides and 3mm orderTag labels in dead margins. */
  printCutGuidesAndLabels: boolean;
}

export interface DesignFilters {
  /** Brightness percentage (default 100, range 50..150). */
  brightness: number;
  /** Contrast percentage (default 100, range 50..150). */
  contrast: number;
  /** Saturation percentage (default 100, range 0..200). */
  saturation: number;
}

export const DEFAULT_DESIGN_FILTERS: DesignFilters = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

export interface DesignTrimOffset {
  x: number;
  y: number;
  originalWidth: number;
  originalHeight: number;
}

export interface DesignItem {
  id: string;
  /** Groups copies of the same artwork together for sidebar copy-count management. */
  groupId?: string;
  /** 0-indexed sheet tab where this item is placed (for multi-sheet orders). */
  sheetIndex?: number;
  /** Optional customer/order label (e.g., "Juan"). */
  orderTag?: string;
  /** Optional color & contrast adjustments applied on canvas and 300 DPI export. */
  filters?: DesignFilters;
  name: string;
  /** Optional IndexedDB (Dexie) asset key for offline persistence. */
  assetId?: string;
  /** Renderable image source (Object URL or Data URL). */
  src: string;
  /** Original image source prior to AI background removal. */
  originalSrc?: string;
  /** Exact offset of the trimmed `src` inside `originalSrc` for pixel-accurate brush restore. */
  trimOffset?: DesignTrimOffset;
  /** Intrinsic image width in pixels. */
  naturalWidth: number;
  /** Intrinsic image height in pixels. */
  naturalHeight: number;
  /** X position on the sheet in centimeters. */
  xCm: number;
  /** Y position on the sheet in centimeters. */
  yCm: number;
  /** Target print width in centimeters. */
  widthCm: number;
  /** Target print height in centimeters. */
  heightCm: number;
  /** Clockwise rotation angle in degrees. */
  rotation: number;
  /** Effective print DPI computed from natural pixels and physical cm size. */
  effectiveDpi: number;
  /** Whether resizing locks the natural aspect ratio. */
  keepAspectRatio: boolean;
  /** Whether AI background removal has been applied. */
  bgRemoved: boolean;
  /** True while local AI background removal is running for this item. */
  isProcessingBg?: boolean;
}

export type NewDesignInput = Omit<DesignItem, 'id' | 'effectiveDpi'> & {
  id?: string;
  effectiveDpi?: number;
};

export interface AlphaCheckPreview {
  designId: string;
  url: string;
}

export interface SheetHistorySnapshot {
  sheetConfig: SheetConfig;
  designs: DesignItem[];
}

const MAX_HISTORY_ENTRIES = 40;
const HISTORY_COALESCE_MS = 450;

let lastHistoryActionKey: string | null = null;
let lastHistoryTimestamp = 0;

function withHistoryPush(
  state: SheetState,
  actionKey?: string,
): { past: SheetHistorySnapshot[]; future: SheetHistorySnapshot[] } {
  const now = Date.now();
  if (
    actionKey &&
    lastHistoryActionKey === actionKey &&
    now - lastHistoryTimestamp < HISTORY_COALESCE_MS &&
    state.past.length > 0
  ) {
    lastHistoryTimestamp = now;
    return { past: state.past, future: [] };
  }

  lastHistoryActionKey = actionKey ?? null;
  lastHistoryTimestamp = now;

  const snapshot: SheetHistorySnapshot = {
    sheetConfig: state.sheetConfig,
    designs: state.designs,
  };
  const nextPast =
    state.past.length >= MAX_HISTORY_ENTRIES
      ? [...state.past.slice(state.past.length - MAX_HISTORY_ENTRIES + 1), snapshot]
      : [...state.past, snapshot];

  return { past: nextPast, future: [] };
}

export interface SheetState {
  sheetConfig: SheetConfig;
  designs: DesignItem[];
  selectedId: string | null;
  activeSheetIndex: number;
  providers: PrintProvider[];
  selectedProviderId: string;
  alphaCheckPreview: AlphaCheckPreview | null;
  brushRefineDesignId: string | null;
  bgRemovalModel: BgRemovalModelKey;
  past: SheetHistorySnapshot[];
  future: SheetHistorySnapshot[];

  updateSheetConfig: (
    updates: Partial<SheetConfig>,
    recordHistory?: boolean,
  ) => void;
  setActiveSheetIndex: (index: number) => void;
  setAlphaCheckPreview: (preview: AlphaCheckPreview | null) => void;
  setBrushRefineDesignId: (id: string | null) => void;
  setBgRemovalModel: (model: BgRemovalModelKey) => void;
  selectProvider: (id: string) => void;
  addProvider: (input: Omit<PrintProvider, 'id'>) => PrintProvider;
  updateProvider: (
    id: string,
    updates: Partial<Omit<PrintProvider, 'id'>>,
  ) => void;
  removeProvider: (id: string) => void;
  addDesign: (design: NewDesignInput) => DesignItem;
  updateDesign: (id: string, updates: Partial<Omit<DesignItem, 'id'>>) => void;
  updateGroup: (
    groupId: string,
    updates: Partial<Omit<DesignItem, 'id' | 'groupId'>>,
  ) => void;
  setGroupCopies: (groupId: string, targetCount: number) => void;
  fillGapWithGroup: (groupId: string) => number;
  removeDesign: (id: string) => void;
  removeGroups: (groupIds: string[]) => void;
  duplicateDesign: (id: string) => DesignItem | null;
  selectDesign: (id: string | null) => void;
  setDesigns: (designs: DesignItem[], recordHistory?: boolean) => void;
  clearDesigns: () => void;
  undo: () => void;
  redo: () => void;
  clearHistory: () => void;
}

const PROVIDERS_STORAGE_KEY = 'imprifit-providers-cop-v2';
const BG_MODEL_STORAGE_KEY = 'imprifit-bg-removal-model-v1';

function loadInitialBgModel(): BgRemovalModelKey {
  if (typeof window === 'undefined') return 'lite';
  try {
    const raw = window.localStorage.getItem(BG_MODEL_STORAGE_KEY);
    if (raw === 'lite' || raw === 'full') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'lite';
}

function persistBgModel(model: BgRemovalModelKey): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BG_MODEL_STORAGE_KEY, model);
  } catch {
    // Ignore storage write errors
  }
}

const DEFAULT_PROVIDERS: PrintProvider[] = [
  {
    id: 'prov-dtf-express',
    name: 'DTF Express 58 cm',
    widthCm: 58,
    pricePerMeter: 35000,
    minBillableMeters: 1.0,
  },
  {
    id: 'prov-taller-sur',
    name: 'Taller Sur (medio metro)',
    widthCm: 58,
    pricePerMeter: 32000,
    minBillableMeters: 0.5,
  },
  {
    id: 'prov-megarollo',
    name: 'MegaRollo Pro 60 cm',
    widthCm: 60,
    pricePerMeter: 38000,
    minBillableMeters: 1.0,
  },
];

function loadInitialProviders(): PrintProvider[] {
  if (typeof window === 'undefined') return DEFAULT_PROVIDERS;
  try {
    const raw = window.localStorage.getItem(PROVIDERS_STORAGE_KEY);
    if (!raw) return DEFAULT_PROVIDERS;
    const parsed = JSON.parse(raw) as PrintProvider[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_PROVIDERS;
}

function persistProviders(providers: PrintProvider[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PROVIDERS_STORAGE_KEY,
      JSON.stringify(providers),
    );
  } catch {
    // Ignore storage quota errors
  }
}

const INITIAL_PROVIDERS = loadInitialProviders();

const DEFAULT_SHEET_CONFIG: SheetConfig = {
  modality: 'dtf',
  widthCm: 58,
  heightCm: 100,
  dpi: PRINT_DPI,
  marginCm: 0.5,
  spacingCm: 0.5,
  backgroundColor: 'transparent',
  mirrorExport: false,
  maxSheetLengthCm: 100,
  printCutGuidesAndLabels: false,
};

function generateDesignId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `design-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getDesignGroupId(item: DesignItem): string {
  return item.groupId ?? item.id;
}

function computeItemEffectiveDpi(
  naturalWidth: number,
  naturalHeight: number,
  widthCm: number,
  heightCm: number,
): number {
  const dpiX = calculateEffectiveDpi(naturalWidth, widthCm);
  const dpiY = calculateEffectiveDpi(naturalHeight, heightCm);
  if (dpiX === 0) return dpiY;
  if (dpiY === 0) return dpiX;
  return Math.min(dpiX, dpiY);
}

function createCopyOf(
  template: DesignItem,
  groupId: string,
  xCm: number,
  yCm: number,
): DesignItem {
  return {
    ...template,
    id: generateDesignId(),
    groupId,
    xCm: roundTwo(xCm),
    yCm: roundTwo(yCm),
    isProcessingBg: false,
  };
}

export const useSheetStore = create<SheetState>((set, get) => ({
  sheetConfig: DEFAULT_SHEET_CONFIG,
  designs: [],
  selectedId: null,
  activeSheetIndex: 0,
  providers: INITIAL_PROVIDERS,
  selectedProviderId: INITIAL_PROVIDERS[0]?.id ?? DEFAULT_PROVIDERS[0].id,
  alphaCheckPreview: null,
  brushRefineDesignId: null,
  bgRemovalModel: loadInitialBgModel(),
  past: [],
  future: [],

  updateSheetConfig: (updates, recordHistory = true) =>
    set((state) => ({
      ...(recordHistory ? withHistoryPush(state, 'sheetConfig') : {}),
      sheetConfig: {
        ...state.sheetConfig,
        ...updates,
      },
    })),

  setActiveSheetIndex: (index) =>
    set({ activeSheetIndex: Math.max(0, Math.floor(index)), selectedId: null }),

  setAlphaCheckPreview: (preview) =>
    set((state) => {
      if (
        state.alphaCheckPreview &&
        state.alphaCheckPreview.url !== preview?.url &&
        state.alphaCheckPreview.url.startsWith('blob:')
      ) {
        URL.revokeObjectURL(state.alphaCheckPreview.url);
      }
      return { alphaCheckPreview: preview };
    }),

  setBrushRefineDesignId: (id) => set({ brushRefineDesignId: id }),

  setBgRemovalModel: (model) => {
    persistBgModel(model);
    set({ bgRemovalModel: model });
  },

  selectProvider: (id) =>
    set((state) => {
      const provider = state.providers.find((p) => p.id === id);
      if (!provider) return state;
      return {
        selectedProviderId: id,
        sheetConfig: {
          ...state.sheetConfig,
          widthCm: provider.widthCm,
        },
      };
    }),

  addProvider: (input) => {
    const created: PrintProvider = {
      ...input,
      id: `prov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    set((state) => {
      const next = [...state.providers, created];
      persistProviders(next);
      return { providers: next };
    });
    return created;
  },

  updateProvider: (id, updates) =>
    set((state) => {
      const next = state.providers.map((p) =>
        p.id === id ? { ...p, ...updates } : p,
      );
      persistProviders(next);
      const isSelected = state.selectedProviderId === id;
      const updated = next.find((p) => p.id === id);
      return {
        providers: next,
        sheetConfig:
          isSelected && updated
            ? { ...state.sheetConfig, widthCm: updated.widthCm }
            : state.sheetConfig,
      };
    }),

  removeProvider: (id) =>
    set((state) => {
      if (state.providers.length <= 1) return state;
      const next = state.providers.filter((p) => p.id !== id);
      persistProviders(next);
      const nextSelectedId =
        state.selectedProviderId === id
          ? next[0].id
          : state.selectedProviderId;
      return {
        providers: next,
        selectedProviderId: nextSelectedId,
      };
    }),

  addDesign: (input) => {
    const id = input.id ?? generateDesignId();
    const effectiveDpi =
      input.effectiveDpi ??
      computeItemEffectiveDpi(
        input.naturalWidth,
        input.naturalHeight,
        input.widthCm,
        input.heightCm,
      );

    const newItem: DesignItem = {
      ...input,
      id,
      groupId: input.groupId ?? id,
      sheetIndex: input.sheetIndex ?? get().activeSheetIndex,
      effectiveDpi,
    };

    set((state) => ({
      ...withHistoryPush(state),
      designs: [...state.designs, newItem],
      selectedId: newItem.id,
    }));

    return newItem;
  },

  updateDesign: (id, updates) =>
    set((state) => {
      const updateKeys = Object.keys(updates);
      const onlyProcessingFlag =
        updateKeys.length === 1 && updateKeys[0] === 'isProcessingBg';
      return {
        ...(onlyProcessingFlag ? {} : withHistoryPush(state, `design:${id}`)),
        designs: state.designs.map((item) =>
          item.id === id ? { ...item, ...updates } : item,
        ),
      };
    }),

  updateGroup: (groupId, updates) =>
    set((state) => ({
      ...withHistoryPush(state, `group:${groupId}`),
      designs: state.designs.map((item) =>
        getDesignGroupId(item) === groupId ? { ...item, ...updates } : item,
      ),
    })),

  setGroupCopies: (groupId, targetCount) => {
    const safeCount = Math.max(1, Math.min(200, Math.floor(targetCount)));
    const { designs, sheetConfig, selectedId } = get();
    const groupItems = designs.filter(
      (item) => getDesignGroupId(item) === groupId,
    );
    if (groupItems.length === 0 || groupItems.length === safeCount) return;

    if (safeCount < groupItems.length) {
      const toRemove = new Set(
        groupItems.slice(safeCount).map((item) => item.id),
      );
      const nextDesigns = designs.filter((item) => !toRemove.has(item.id));
      set((state) => ({
        ...withHistoryPush(state, `copies:${groupId}`),
        designs: nextDesigns,
        selectedId:
          selectedId && toRemove.has(selectedId)
            ? (groupItems[0]?.id ?? null)
            : selectedId,
      }));
      return;
    }

    const template = groupItems[groupItems.length - 1];
    const extraCount = safeCount - groupItems.length;
    const stepX = template.widthCm + Math.max(sheetConfig.spacingCm, 0.5);
    const stepY = template.heightCm + Math.max(sheetConfig.spacingCm, 0.5);
    const maxX = Math.max(0, sheetConfig.widthCm - template.widthCm);
    const maxY = Math.max(0, sheetConfig.heightCm - template.heightCm);

    let cursorX = template.xCm;
    let cursorY = template.yCm;
    const added: DesignItem[] = [];

    for (let i = 0; i < extraCount; i++) {
      cursorX += stepX;
      if (cursorX > maxX) {
        cursorX = Math.min(sheetConfig.marginCm, maxX);
        cursorY = Math.min(cursorY + stepY, maxY);
      }
      added.push(createCopyOf(template, groupId, cursorX, cursorY));
    }

    set((state) => ({
      ...withHistoryPush(state, `copies:${groupId}`),
      designs: [...designs, ...added],
    }));
  },

  fillGapWithGroup: (groupId) => {
    const { designs, sheetConfig } = get();
    const groupItems = designs.filter(
      (item) => getDesignGroupId(item) === groupId,
    );
    if (groupItems.length === 0) return 0;

    const template = groupItems[0];
    const itemArea = Math.max(0.25, template.widthCm * template.heightCm);
    const sheetArea = sheetConfig.widthCm * sheetConfig.heightCm;
    const usedArea = designs.reduce(
      (sum, item) => sum + item.widthCm * item.heightCm,
      0,
    );
    const remainingArea = Math.max(0, sheetArea - usedArea);
    const upperBound = Math.min(
      120,
      Math.max(1, Math.floor(remainingArea / itemArea) + 2),
    );

    // Binary search for the exact maximum number of additional copies that fit.
    let low = 1;
    let high = upperBound;
    let bestCount = 0;
    let bestDesigns: DesignItem[] | null = null;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const trialCopies: DesignItem[] = [];
      for (let i = 0; i < mid; i++) {
        trialCopies.push(createCopyOf(template, groupId, 0, 0));
      }
      const trialList = [...designs, ...trialCopies];
      const result = autoNestDesigns(sheetConfig, trialList);

      if (result.unfittedCount === 0) {
        bestCount = mid;
        const placementMap = new Map(
          result.placements.map((p) => [p.id, p]),
        );
        bestDesigns = trialList.map((item) => {
          const p = placementMap.get(item.id);
          return p
            ? { ...item, xCm: p.xCm, yCm: p.yCm, rotation: p.rotation }
            : item;
        });
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestCount > 0 && bestDesigns) {
      set((state) => ({
        ...withHistoryPush(state),
        designs: bestDesigns,
      }));
    }

    return bestCount;
  },

  removeDesign: (id) =>
    set((state) => ({
      ...withHistoryPush(state),
      designs: state.designs.filter((item) => item.id !== id),
      selectedId: state.selectedId === id ? null : state.selectedId,
    })),

  removeGroups: (groupIds) => {
    const idSet = new Set(groupIds);
    set((state) => {
      const nextDesigns = state.designs.filter(
        (item) => !idSet.has(getDesignGroupId(item)),
      );
      const stillSelected = nextDesigns.some((d) => d.id === state.selectedId);
      return {
        ...withHistoryPush(state),
        designs: nextDesigns,
        selectedId: stillSelected ? state.selectedId : null,
      };
    });
  },

  duplicateDesign: (id) => {
    const { designs, sheetConfig } = get();
    const original = designs.find((item) => item.id === id);
    if (!original) return null;

    const offsetCm = Math.max(sheetConfig.spacingCm, 1);
    const maxX = Math.max(0, sheetConfig.widthCm - original.widthCm);
    const maxY = Math.max(0, sheetConfig.heightCm - original.heightCm);

    const copy = createCopyOf(
      original,
      getDesignGroupId(original),
      Math.min(original.xCm + offsetCm, maxX),
      Math.min(original.yCm + offsetCm, maxY),
    );

    set((state) => ({
      ...withHistoryPush(state),
      designs: [...state.designs, copy],
      selectedId: copy.id,
    }));

    return copy;
  },

  selectDesign: (id) => set({ selectedId: id }),

  setDesigns: (designs, recordHistory = true) =>
    set((state) => ({
      ...(recordHistory ? withHistoryPush(state) : {}),
      designs,
      selectedId: designs.some((d) => d.id === state.selectedId)
        ? state.selectedId
        : null,
    })),

  clearDesigns: () =>
    set((state) => ({
      ...withHistoryPush(state),
      designs: [],
      selectedId: null,
    })),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const currentSnapshot: SheetHistorySnapshot = {
        sheetConfig: state.sheetConfig,
        designs: state.designs,
      };
      lastHistoryActionKey = null;
      return {
        sheetConfig: previous.sheetConfig,
        designs: previous.designs,
        selectedId: previous.designs.some((d) => d.id === state.selectedId)
          ? state.selectedId
          : null,
        past: nextPast,
        future: [currentSnapshot, ...state.future].slice(0, MAX_HISTORY_ENTRIES),
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const [next, ...restFuture] = state.future;
      const currentSnapshot: SheetHistorySnapshot = {
        sheetConfig: state.sheetConfig,
        designs: state.designs,
      };
      lastHistoryActionKey = null;
      return {
        sheetConfig: next.sheetConfig,
        designs: next.designs,
        selectedId: next.designs.some((d) => d.id === state.selectedId)
          ? state.selectedId
          : null,
        past: [...state.past, currentSnapshot].slice(-MAX_HISTORY_ENTRIES),
        future: restFuture,
      };
    }),

  clearHistory: () => {
    lastHistoryActionKey = null;
    lastHistoryTimestamp = 0;
    set({ past: [], future: [] });
  },
}));
