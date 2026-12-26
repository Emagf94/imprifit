import {
  MaxRectsPacker,
  PACKING_LOGIC,
  type IRectangleInput,
} from 'maxrects-packer';
import type { DesignItem, SheetConfig } from '../store/useSheetStore';
import {
  roundTwo,
  toKonvaPlacement,
  type NestingRotation,
} from './trueShapeBitmask';

const MM_PER_CM = 10;

export type NestingMode = 'true-shape' | 'fast-rect';

interface NestingRect extends IRectangleInput {
  id: string;
  originalWidthMm: number;
  originalHeightMm: number;
  x?: number;
  y?: number;
  rot?: boolean;
  oversized?: boolean;
}

export interface NestedPlacement {
  id: string;
  xCm: number;
  yCm: number;
  rotation: NestingRotation;
}

export interface NestingResult {
  placements: NestedPlacement[];
  unfittedCount: number;
  unfittedIds: string[];
  utilizationPercent: number;
  usedHeightCm: number;
  mode: NestingMode;
}

function cmToMmInt(cm: number): number {
  return Math.max(1, Math.round(cm * MM_PER_CM));
}

function mmToCm(mm: number): number {
  return roundTwo(mm / MM_PER_CM);
}

/**
 * Calculates the percentage of total sheet area covered by all designs.
 */
export function calculateSheetUtilization(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
): number {
  const sheetArea = sheetConfig.widthCm * sheetConfig.heightCm;
  if (sheetArea <= 0 || designs.length === 0) return 0;

  const totalDesignArea = designs.reduce(
    (sum, item) => sum + Math.max(0, item.widthCm * item.heightCm),
    0,
  );

  return Math.min(100, Math.round((totalDesignArea / sheetArea) * 1000) / 10);
}

/**
 * Computes the bounding height (in cm) occupied by a set of designs.
 */
export function calculateUsedHeightCm(designs: DesignItem[]): number {
  let maxBottomCm = 0;

  for (const item of designs) {
    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Project the 4 corners of the rotated rectangle onto the Y axis.
    const y0 = item.yCm;
    const y1 = item.yCm + item.widthCm * sin;
    const y2 = item.yCm + item.heightCm * cos;
    const y3 = item.yCm + item.widthCm * sin + item.heightCm * cos;

    const itemMaxY = Math.max(y0, y1, y2, y3);
    if (itemMaxY > maxBottomCm) {
      maxBottomCm = itemMaxY;
    }
  }

  return roundTwo(maxBottomCm);
}

/**
 * Fast rectangular packing using MaxRectsPacker in integer millimeters
 * to avoid floating-point drift. Applies `sheetConfig.marginCm` as inter-item
 * padding and outer border, and enables 90-degree auto-rotation.
 */
export function autoNestDesigns(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
): NestingResult {
  if (designs.length === 0) {
    return {
      placements: [],
      unfittedCount: 0,
      unfittedIds: [],
      utilizationPercent: 0,
      usedHeightCm: 0,
      mode: 'fast-rect',
    };
  }

  const sheetWidthMm = cmToMmInt(sheetConfig.widthCm);
  const sheetHeightMm = cmToMmInt(sheetConfig.heightCm);
  const paddingMm = Math.max(0, Math.round(sheetConfig.marginCm * MM_PER_CM));

  const packer = new MaxRectsPacker<NestingRect>(
    sheetWidthMm,
    sheetHeightMm,
    paddingMm,
    {
      smart: false,
      pot: false,
      square: false,
      allowRotation: true,
      border: paddingMm,
      logic: PACKING_LOGIC.MAX_AREA,
    },
  );

  const inputs: NestingRect[] = designs.map((item) => {
    const widthMm = cmToMmInt(item.widthCm);
    const heightMm = cmToMmInt(item.heightCm);
    return {
      id: item.id,
      width: widthMm,
      height: heightMm,
      originalWidthMm: widthMm,
      originalHeightMm: heightMm,
    };
  });

  packer.addArray(inputs);

  const firstBin = packer.bins[0];
  const placements: NestedPlacement[] = [];
  const fittedIds = new Set<string>();
  let fittedAreaMm2 = 0;
  let maxBottomMm = 0;

  if (firstBin) {
    for (const rect of firstBin.rects) {
      if (rect.oversized) continue;

      const rx = rect.x ?? 0;
      const ry = rect.y ?? 0;
      const isRotated = Boolean(rect.rot);
      const occupiedWidthMm = isRotated
        ? rect.originalHeightMm
        : rect.originalWidthMm;
      const occupiedHeightMm = isRotated
        ? rect.originalWidthMm
        : rect.originalHeightMm;

      // Verify the packed rectangle actually lies inside the physical sheet.
      if (
        rx < 0 ||
        ry < 0 ||
        rx + occupiedWidthMm > sheetWidthMm ||
        ry + occupiedHeightMm > sheetHeightMm
      ) {
        continue;
      }

      const rotation: NestingRotation = isRotated ? 90 : 0;
      const { xCm, yCm } = toKonvaPlacement(
        mmToCm(rx),
        mmToCm(ry),
        mmToCm(rect.originalWidthMm),
        mmToCm(rect.originalHeightMm),
        rotation,
      );

      placements.push({
        id: rect.id,
        xCm,
        yCm,
        rotation,
      });

      fittedIds.add(rect.id);
      fittedAreaMm2 += rect.originalWidthMm * rect.originalHeightMm;
      const bottomMm = ry + occupiedHeightMm;
      if (bottomMm > maxBottomMm) {
        maxBottomMm = bottomMm;
      }
    }
  }

  const unfittedIds = designs
    .filter((item) => !fittedIds.has(item.id))
    .map((item) => item.id);

  const sheetAreaMm2 = sheetWidthMm * sheetHeightMm;
  const utilizationPercent =
    sheetAreaMm2 > 0
      ? Math.min(100, Math.round((fittedAreaMm2 / sheetAreaMm2) * 1000) / 10)
      : 0;

  const usedHeightCm =
    placements.length > 0
      ? roundTwo(Math.min(sheetConfig.heightCm, mmToCm(maxBottomMm + paddingMm)))
      : 0;

  return {
    placements,
    unfittedCount: unfittedIds.length,
    unfittedIds,
    utilizationPercent,
    usedHeightCm,
    mode: 'fast-rect',
  };
}

export function computeBillableMeters(
  usedHeightCm: number,
  minBillableMeters: number,
): number {
  if (usedHeightCm <= 0) return minBillableMeters;
  const usedMeters = usedHeightCm / 100;
  const roundedHalf = Math.ceil(usedMeters * 2) / 2;
  return Math.max(minBillableMeters, roundedHalf);
}

export interface FillMeterResult {
  designs: DesignItem[];
  addedCount: number;
  usedHeightCm: number;
  targetMeters: 0.5 | 1.0;
}

/**
 * Iteratively adds copies of the selected designs using MaxRectsPacker until
 * filling as much of `targetMeters` (0.5 m or 1.0 m) as possible without
 * exceeding it.
 */
export function fillRemainingMeter(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
  targetMeters: 0.5 | 1.0,
  selectedDesignIds: string[],
): FillMeterResult {
  const targetHeightCm = targetMeters * 100;
  const targetConfig: SheetConfig = {
    ...sheetConfig,
    heightCm: targetHeightCm,
  };

  const selectedSet = new Set(selectedDesignIds);
  const templates: DesignItem[] = [];
  const seenGroups = new Set<string>();

  for (const item of designs) {
    const gid = item.groupId ?? item.id;
    if (
      (selectedSet.has(item.id) || selectedSet.has(gid)) &&
      !seenGroups.has(gid)
    ) {
      seenGroups.add(gid);
      templates.push(item);
    }
  }

  if (templates.length === 0) {
    return {
      designs,
      addedCount: 0,
      usedHeightCm: calculateUsedHeightCm(designs),
      targetMeters,
    };
  }

  // Start with current designs packed into the target height.
  const basePack = autoNestDesigns(targetConfig, designs);
  if (basePack.unfittedCount > 0) {
    return {
      designs,
      addedCount: 0,
      usedHeightCm: calculateUsedHeightCm(designs),
      targetMeters,
    };
  }

  let currentDesigns = applyPackPlacements(designs, basePack);
  let addedCount = 0;
  let templateIndex = 0;
  let consecutiveFailures = 0;
  const maxAdditions = 150;

  while (
    addedCount < maxAdditions &&
    consecutiveFailures < templates.length
  ) {
    const template = templates[templateIndex % templates.length];
    templateIndex++;

    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `fill-${Date.now()}-${addedCount}-${Math.random().toString(36).slice(2, 6)}`;

    const candidateCopy: DesignItem = {
      ...template,
      id: newId,
      groupId: template.groupId ?? template.id,
      xCm: 0,
      yCm: 0,
      isProcessingBg: false,
    };

    const trialDesigns = [...currentDesigns, candidateCopy];
    const packResult = autoNestDesigns(targetConfig, trialDesigns);

    if (packResult.unfittedCount === 0) {
      currentDesigns = applyPackPlacements(trialDesigns, packResult);
      addedCount++;
      consecutiveFailures = 0;
    } else {
      consecutiveFailures++;
    }
  }

  return {
    designs: currentDesigns,
    addedCount,
    usedHeightCm: calculateUsedHeightCm(currentDesigns),
    targetMeters,
  };
}

function applyPackPlacements(
  designs: DesignItem[],
  result: NestingResult,
): DesignItem[] {
  const map = new Map(result.placements.map((p) => [p.id, p]));
  return designs.map((item) => {
    const p = map.get(item.id);
    return p ? { ...item, xCm: p.xCm, yCm: p.yCm, rotation: p.rotation } : item;
  });
}
