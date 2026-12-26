import { create } from 'zustand';
import { calculateEffectiveDpi, PRINT_DPI } from '../utils/units';

export type PrintModality = 'dtf' | 'sublimation';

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
}

export interface DesignItem {
  id: string;
  name: string;
  /** Optional IndexedDB (Dexie) asset key for offline persistence. */
  assetId?: string;
  /** Renderable image source (Object URL or Data URL). */
  src: string;
  /** Original image source prior to AI background removal. */
  originalSrc?: string;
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

export interface SheetState {
  sheetConfig: SheetConfig;
  designs: DesignItem[];
  selectedId: string | null;

  updateSheetConfig: (updates: Partial<SheetConfig>) => void;
  addDesign: (design: NewDesignInput) => DesignItem;
  updateDesign: (id: string, updates: Partial<Omit<DesignItem, 'id'>>) => void;
  removeDesign: (id: string) => void;
  duplicateDesign: (id: string) => DesignItem | null;
  selectDesign: (id: string | null) => void;
  setDesigns: (designs: DesignItem[]) => void;
  clearDesigns: () => void;
}

const DEFAULT_SHEET_CONFIG: SheetConfig = {
  modality: 'dtf',
  widthCm: 58,
  heightCm: 100,
  dpi: PRINT_DPI,
  marginCm: 0.5,
  spacingCm: 0.5,
  backgroundColor: 'transparent',
  mirrorExport: false,
};

function generateDesignId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `design-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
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

export const useSheetStore = create<SheetState>((set, get) => ({
  sheetConfig: DEFAULT_SHEET_CONFIG,
  designs: [],
  selectedId: null,

  updateSheetConfig: (updates) =>
    set((state) => ({
      sheetConfig: {
        ...state.sheetConfig,
        ...updates,
      },
    })),

  addDesign: (input) => {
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
      id: input.id ?? generateDesignId(),
      effectiveDpi,
    };

    set((state) => ({
      designs: [...state.designs, newItem],
      selectedId: newItem.id,
    }));

    return newItem;
  },

  updateDesign: (id, updates) =>
    set((state) => ({
      designs: state.designs.map((item) =>
        item.id === id ? { ...item, ...updates } : item,
      ),
    })),

  removeDesign: (id) =>
    set((state) => ({
      designs: state.designs.filter((item) => item.id !== id),
      selectedId: state.selectedId === id ? null : state.selectedId,
    })),

  duplicateDesign: (id) => {
    const { designs, sheetConfig } = get();
    const original = designs.find((item) => item.id === id);
    if (!original) return null;

    const offsetCm = Math.max(sheetConfig.spacingCm, 1);
    const maxX = Math.max(0, sheetConfig.widthCm - original.widthCm);
    const maxY = Math.max(0, sheetConfig.heightCm - original.heightCm);

    const copy: DesignItem = {
      ...original,
      id: generateDesignId(),
      name: `${original.name} (copia)`,
      xCm: Math.min(original.xCm + offsetCm, maxX),
      yCm: Math.min(original.yCm + offsetCm, maxY),
      isProcessingBg: false,
    };

    set((state) => ({
      designs: [...state.designs, copy],
      selectedId: copy.id,
    }));

    return copy;
  },

  selectDesign: (id) => set({ selectedId: id }),

  setDesigns: (designs) =>
    set((state) => ({
      designs,
      selectedId: designs.some((d) => d.id === state.selectedId)
        ? state.selectedId
        : null,
    })),

  clearDesigns: () => set({ designs: [], selectedId: null }),
}));
