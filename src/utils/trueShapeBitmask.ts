/**
 * Pure true-shape silhouette bitmask utilities for PliegoLocal.
 *
 * Uses a 2 mm/cell occupancy grid packed into Uint32Array words so 32 cells
 * are collision-tested per CPU bitwise operation inside the nesting Web Worker.
 * Compatible with OffscreenCanvas inside Workers (no DOM dependency).
 */

export const CELLS_PER_CM = 5; // 1 cell = 0.2 cm = 2 mm
export const CM_PER_CELL = 1 / CELLS_PER_CM;
export const DEFAULT_ALPHA_THRESHOLD = 10;

export type NestingRotation = 0 | 90 | 180 | 270;
export const NESTING_ROTATIONS: readonly NestingRotation[] = [0, 90, 180, 270];

export interface PackedMask {
  width: number;
  height: number;
  wordsPerRow: number;
  /** Row-major bitset packed in 32-bit unsigned integers (bit x % 32 of word x >>> 5). */
  data: Uint32Array;
  /** Number of set bits (occupied cells) in this mask. */
  areaCells: number;
  /** Exact top/left/bottom/right bounds of set bits (for tight placement). */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SilhouetteVariants {
  id: string;
  originalWidthCm: number;
  originalHeightCm: number;
  originalWidthCells: number;
  originalHeightCells: number;
  /** Number of opaque pixels before dilation (for sorting by true ink area). */
  opaqueAreaCells: number;
  /** Precomputed dilated bitmasks for collision checking at each rotation. */
  collisionMasks: Record<NestingRotation, PackedMask>;
}

/**
 * Computes Konva / Canvas2D top-left anchor coordinates (xCm, yCm) so a design
 * of (widthCm, heightCm) rotated clockwise by `rotation` around its top-left
 * corner occupies the axis-aligned bounding box starting at (boxXCm, boxYCm).
 */
export function toKonvaPlacement(
  boxXCm: number,
  boxYCm: number,
  widthCm: number,
  heightCm: number,
  rotation: NestingRotation,
): { xCm: number; yCm: number } {
  switch (rotation) {
    case 90:
      return {
        xCm: roundTwo(boxXCm + heightCm),
        yCm: roundTwo(boxYCm),
      };
    case 180:
      return {
        xCm: roundTwo(boxXCm + widthCm),
        yCm: roundTwo(boxYCm + heightCm),
      };
    case 270:
      return {
        xCm: roundTwo(boxXCm),
        yCm: roundTwo(boxYCm + widthCm),
      };
    case 0:
    default:
      return {
        xCm: roundTwo(boxXCm),
        yCm: roundTwo(boxYCm),
      };
  }
}

export function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function cmToCellsCeil(cm: number): number {
  return Math.max(1, Math.ceil(cm * CELLS_PER_CM));
}

export function cmToCellsFloor(cm: number): number {
  return Math.max(1, Math.floor(cm * CELLS_PER_CM));
}

export function cellsToCm(cells: number): number {
  return roundTwo(cells * CM_PER_CELL);
}

/**
 * Converts a raw 0/1 byte grid into a tightly packed Uint32Array bitmask.
 */
function packBinaryGrid(
  grid: Uint8Array,
  width: number,
  height: number,
): PackedMask {
  const wordsPerRow = Math.ceil(width / 32);
  const data = new Uint32Array(wordsPerRow * height);

  let areaCells = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const srcRow = y * width;
    const dstRow = y * wordsPerRow;
    for (let x = 0; x < width; x++) {
      if (grid[srcRow + x]) {
        data[dstRow + (x >>> 5)] |= 1 << (x & 31);
        areaCells++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }

  return {
    width,
    height,
    wordsPerRow,
    data,
    areaCells,
    minX,
    minY,
    maxX,
    maxY,
  };
}

/**
 * Applies a circular morphological dilation of radius `radiusCells` to a binary
 * grid so true-shape collision guarantees physical `marginCm` spacing around
 * curved contours. Uses a precomputed offset disk for speed.
 */
function dilateBinaryGrid(
  src: Uint8Array,
  width: number,
  height: number,
  radiusCells: number,
): Uint8Array {
  if (radiusCells <= 0) {
    return src;
  }

  // Generate half-radius disk offsets? We dilate by ceil(radiusCells / 2) on
  // each piece so two adjacent pieces together preserve >= marginCm spacing.
  const out = new Uint8Array(width * height);
  const r2 = radiusCells * radiusCells;
  const offsets: Array<[number, number]> = [];

  for (let dy = -radiusCells; dy <= radiusCells; dy++) {
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      if (dx * dx + dy * dy <= r2) {
        offsets.push([dx, dy]);
      }
    }
  }

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      if (!src[rowOffset + x]) continue;

      for (let i = 0; i < offsets.length; i++) {
        const nx = x + offsets[i][0];
        const ny = y + offsets[i][1];
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          out[ny * width + nx] = 1;
        }
      }
    }
  }

  return out;
}

/**
 * Rotates a binary grid clockwise by 0, 90, 180, or 270 degrees.
 */
function rotateBinaryGrid(
  src: Uint8Array,
  width: number,
  height: number,
  rotation: NestingRotation,
): { grid: Uint8Array; width: number; height: number } {
  if (rotation === 0) {
    return { grid: src, width, height };
  }

  if (rotation === 180) {
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const dstY = height - 1 - y;
      for (let x = 0; x < width; x++) {
        out[dstY * width + (width - 1 - x)] = src[y * width + x];
      }
    }
    return { grid: out, width, height };
  }

  // 90° and 270° swap width and height.
  const outWidth = height;
  const outHeight = width;
  const out = new Uint8Array(outWidth * outHeight);

  if (rotation === 90) {
    for (let y = 0; y < height; y++) {
      const dstX = height - 1 - y;
      for (let x = 0; x < width; x++) {
        const dstY = x;
        out[dstY * outWidth + dstX] = src[y * width + x];
      }
    }
  } else {
    // 270° clockwise == 90° counter-clockwise
    for (let y = 0; y < height; y++) {
      const dstX = y;
      for (let x = 0; x < width; x++) {
        const dstY = width - 1 - x;
        out[dstY * outWidth + dstX] = src[y * width + x];
      }
    }
  }

  return { grid: out, width: outWidth, height: outHeight };
}

/**
 * Extracts a silhouette occupancy grid from an image Blob using OffscreenCanvas,
 * applies half-margin dilation so adjacent pieces respect `marginCm`, and packs
 * all 4 exact rotation bitmasks (0°, 90°, 180°, 270°).
 */
export async function extractSilhouetteMask(
  id: string,
  imageBlob: Blob,
  widthCm: number,
  heightCm: number,
  marginCm: number,
  alphaThreshold: number = DEFAULT_ALPHA_THRESHOLD,
): Promise<SilhouetteVariants> {
  const widthCells = cmToCellsCeil(widthCm);
  const heightCells = cmToCellsCeil(heightCm);

  const bitmap = await createImageBitmap(imageBlob);
  let rawGrid: Uint8Array;
  let opaqueAreaCells = 0;

  try {
    const canvas = new OffscreenCanvas(widthCells, heightCells);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('No se pudo crear contexto 2D para extraer la silueta.');
    }

    ctx.clearRect(0, 0, widthCells, heightCells);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(bitmap, 0, 0, widthCells, heightCells);

    const { data } = ctx.getImageData(0, 0, widthCells, heightCells);
    rawGrid = new Uint8Array(widthCells * heightCells);

    for (let i = 0; i < rawGrid.length; i++) {
      if (data[i * 4 + 3] > alphaThreshold) {
        rawGrid[i] = 1;
        opaqueAreaCells++;
      }
    }

    // Fallback for completely transparent images: treat as solid box.
    if (opaqueAreaCells === 0) {
      rawGrid.fill(1);
      opaqueAreaCells = rawGrid.length;
    }
  } finally {
    bitmap.close();
  }

  // Dilate each piece by half the inter-item margin so any two pieces whose
  // dilated masks do not overlap maintain at least ~marginCm between them.
  const halfMarginCells =
    marginCm > 0 ? Math.ceil((marginCm * CELLS_PER_CM) / 2) : 0;

  const dilatedBase = dilateBinaryGrid(
    rawGrid,
    widthCells,
    heightCells,
    halfMarginCells,
  );

  const rot0 = rotateBinaryGrid(dilatedBase, widthCells, heightCells, 0);
  const rot90 = rotateBinaryGrid(dilatedBase, widthCells, heightCells, 90);
  const rot180 = rotateBinaryGrid(dilatedBase, widthCells, heightCells, 180);
  const rot270 = rotateBinaryGrid(dilatedBase, widthCells, heightCells, 270);

  return {
    id,
    originalWidthCm: widthCm,
    originalHeightCm: heightCm,
    originalWidthCells: widthCells,
    originalHeightCells: heightCells,
    opaqueAreaCells,
    collisionMasks: {
      0: packBinaryGrid(rot0.grid, rot0.width, rot0.height),
      90: packBinaryGrid(rot90.grid, rot90.width, rot90.height),
      180: packBinaryGrid(rot180.grid, rot180.width, rot180.height),
      270: packBinaryGrid(rot270.grid, rot270.width, rot270.height),
    },
  };
}
