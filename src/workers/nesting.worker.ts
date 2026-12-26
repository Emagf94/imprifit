import {
  cellsToCm,
  cmToCellsFloor,
  extractSilhouetteMask,
  NESTING_ROTATIONS,
  roundTwo,
  toKonvaPlacement,
  type NestingRotation,
  type PackedMask,
  type SilhouetteVariants,
} from '../utils/trueShapeBitmask';

export interface NestingWorkerDesignInput {
  id: string;
  imageBlob: Blob;
  widthCm: number;
  heightCm: number;
}

export interface NestingWorkerRequest {
  jobId: string;
  sheetWidthCm: number;
  sheetHeightCm: number;
  marginCm: number;
  designs: NestingWorkerDesignInput[];
  /** Maximum optimization time budget in milliseconds (after mask extraction). */
  timeBudgetMs?: number;
}

export type NestingWorkerResponse =
  | {
      type: 'progress';
      jobId: string;
      progress: number;
      phase: 'analyzing' | 'optimizing';
    }
  | {
      type: 'result';
      jobId: string;
      placements: Array<{
        id: string;
        xCm: number;
        yCm: number;
        rotation: NestingRotation;
      }>;
      unfittedIds: string[];
      unfittedCount: number;
      utilizationPercent: number;
      usedHeightCm: number;
    }
  | {
      type: 'error';
      jobId: string;
      message: string;
    };

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<NestingWorkerRequest>) => void) | null;
  postMessage: (message: NestingWorkerResponse) => void;
}

const workerScope = self as unknown as WorkerGlobalScopeLike;

interface PlacedCandidate {
  id: string;
  boxXCells: number;
  boxYCells: number;
  rotation: NestingRotation;
  originalWidthCm: number;
  originalHeightCm: number;
  opaqueAreaCells: number;
}

interface PackingSolution {
  placed: PlacedCandidate[];
  unfittedIds: string[];
  usedHeightCells: number;
  fittedCount: number;
  score: number;
}

/**
 * Checks whether `mask` can be placed at top-left cell (originX, originY)
 * inside the occupancy bitset `board` without overlapping any occupied bit.
 */
function canPlaceMask(
  board: Uint32Array,
  boardWordsPerRow: number,
  mask: PackedMask,
  originX: number,
  originY: number,
): boolean {
  const bitShift = originX & 31;
  const wordStart = originX >>> 5;
  const maskWordsPerRow = mask.wordsPerRow;
  const maskData = mask.data;
  const maskHeight = mask.height;

  if (bitShift === 0) {
    for (let my = 0; my < maskHeight; my++) {
      const boardRow = (originY + my) * boardWordsPerRow + wordStart;
      const maskRow = my * maskWordsPerRow;
      for (let w = 0; w < maskWordsPerRow; w++) {
        if ((board[boardRow + w] & maskData[maskRow + w]) !== 0) {
          return false;
        }
      }
    }
    return true;
  }

  const invShift = 32 - bitShift;
  for (let my = 0; my < maskHeight; my++) {
    const boardRow = (originY + my) * boardWordsPerRow + wordStart;
    const maskRow = my * maskWordsPerRow;
    for (let w = 0; w < maskWordsPerRow; w++) {
      const word = maskData[maskRow + w];
      if (word === 0) continue;
      if ((board[boardRow + w] & (word << bitShift)) !== 0) {
        return false;
      }
      if (
        word >>> invShift !== 0 &&
        boardRow + w + 1 < board.length &&
        (board[boardRow + w + 1] & (word >>> invShift)) !== 0
      ) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Writes `mask`'s set bits into `board` at top-left cell (originX, originY).
 */
function stampMask(
  board: Uint32Array,
  boardWordsPerRow: number,
  mask: PackedMask,
  originX: number,
  originY: number,
): void {
  const bitShift = originX & 31;
  const wordStart = originX >>> 5;
  const maskWordsPerRow = mask.wordsPerRow;
  const maskData = mask.data;
  const maskHeight = mask.height;

  if (bitShift === 0) {
    for (let my = 0; my < maskHeight; my++) {
      const boardRow = (originY + my) * boardWordsPerRow + wordStart;
      const maskRow = my * maskWordsPerRow;
      for (let w = 0; w < maskWordsPerRow; w++) {
        board[boardRow + w] |= maskData[maskRow + w];
      }
    }
    return;
  }

  const invShift = 32 - bitShift;
  for (let my = 0; my < maskHeight; my++) {
    const boardRow = (originY + my) * boardWordsPerRow + wordStart;
    const maskRow = my * maskWordsPerRow;
    for (let w = 0; w < maskWordsPerRow; w++) {
      const word = maskData[maskRow + w];
      if (word === 0) continue;
      board[boardRow + w] |= word << bitShift;
      if (word >>> invShift !== 0 && boardRow + w + 1 < board.length) {
        board[boardRow + w + 1] |= word >>> invShift;
      }
    }
  }
}

/**
 * Runs a single greedy Bottom-Left True-Shape pass for an ordered list of
 * silhouettes, testing all 4 rotations (0°, 90°, 180°, 270°) for each item
 * and picking the position that minimizes bottom edge (then top edge, then X).
 */
function runPackingPass(
  orderedItems: SilhouetteVariants[],
  boardWidthCells: number,
  boardHeightCells: number,
  borderCells: number,
  boardBuffer: Uint32Array,
  boardWordsPerRow: number,
  preferLeftFirst: boolean,
): PackingSolution {
  boardBuffer.fill(0);

  const placed: PlacedCandidate[] = [];
  const unfittedIds: string[] = [];
  let maxBottomCells = borderCells;

  // Step size balances precision vs speed when sheets have many items.
  const scanStep = orderedItems.length > 35 ? 2 : 1;

  for (let idx = 0; idx < orderedItems.length; idx++) {
    const item = orderedItems[idx];

    let bestRotation: NestingRotation | null = null;
    let bestX = -1;
    let bestY = -1;
    let bestScore = Infinity;

    for (let r = 0; r < NESTING_ROTATIONS.length; r++) {
      const rotation = NESTING_ROTATIONS[r];
      const mask = item.collisionMasks[rotation];

      const minValidX = borderCells;
      const maxValidX = boardWidthCells - borderCells - mask.width;
      const minValidY = borderCells;
      const maxValidY = boardHeightCells - borderCells - mask.height;

      if (maxValidX < minValidX || maxValidY < minValidY) {
        continue;
      }

      // Limit search horizon slightly above current skyline once we have a hit.
      let foundInRotation = false;

      if (preferLeftFirst) {
        for (let x = minValidX; x <= maxValidX; x += scanStep) {
          if (foundInRotation && x > bestX + mask.width) break;
          for (let y = minValidY; y <= maxValidY; y += scanStep) {
            const candidateBottom = y + mask.height;
            const newMaxBottom =
              candidateBottom > maxBottomCells
                ? candidateBottom
                : maxBottomCells;
            const score = newMaxBottom * 100000 + y * 50 + x;
            if (score >= bestScore) {
              break;
            }
            if (canPlaceMask(boardBuffer, boardWordsPerRow, mask, x, y)) {
              bestScore = score;
              bestRotation = rotation;
              bestX = x;
              bestY = y;
              foundInRotation = true;
              break;
            }
          }
        }
      } else {
        for (let y = minValidY; y <= maxValidY; y += scanStep) {
          const candidateBottom = y + mask.height;
          const newMaxBottom =
            candidateBottom > maxBottomCells
              ? candidateBottom
              : maxBottomCells;
          const rowMinPossibleScore = newMaxBottom * 100000 + y * 50;
          if (rowMinPossibleScore >= bestScore) {
            break;
          }

          for (let x = minValidX; x <= maxValidX; x += scanStep) {
            const score = rowMinPossibleScore + x;
            if (score >= bestScore) {
              break;
            }
            if (canPlaceMask(boardBuffer, boardWordsPerRow, mask, x, y)) {
              bestScore = score;
              bestRotation = rotation;
              bestX = x;
              bestY = y;
              foundInRotation = true;
              break;
            }
          }
          if (foundInRotation && bestY <= y) {
            // Keep scanning only if a lower row cannot beat bestScore; handled above.
          }
        }
      }
    }

    if (bestRotation !== null && bestX >= 0 && bestY >= 0) {
      const chosenMask = item.collisionMasks[bestRotation];
      stampMask(boardBuffer, boardWordsPerRow, chosenMask, bestX, bestY);

      const bottom = bestY + chosenMask.height;
      if (bottom > maxBottomCells) {
        maxBottomCells = bottom;
      }

      placed.push({
        id: item.id,
        boxXCells: bestX,
        boxYCells: bestY,
        rotation: bestRotation,
        originalWidthCm: item.originalWidthCm,
        originalHeightCm: item.originalHeightCm,
        opaqueAreaCells: item.opaqueAreaCells,
      });
    } else {
      unfittedIds.push(item.id);
    }
  }

  const usedHeightCells =
    placed.length > 0 ? Math.min(boardHeightCells, maxBottomCells + borderCells) : 0;

  // Higher fittedCount always wins; then lower usedHeightCells wins.
  const score = placed.length * 1_000_000 - usedHeightCells;

  return {
    placed,
    unfittedIds,
    usedHeightCells,
    fittedCount: placed.length,
    score,
  };
}

function emitProgress(
  jobId: string,
  progress: number,
  phase: 'analyzing' | 'optimizing',
): void {
  workerScope.postMessage({
    type: 'progress',
    jobId,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    phase,
  });
}

/**
 * Deterministic PRNG (Mulberry32) for reproducible local refinement swaps.
 */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

workerScope.onmessage = async (event: MessageEvent<NestingWorkerRequest>) => {
  const {
    jobId,
    sheetWidthCm,
    sheetHeightCm,
    marginCm,
    designs,
    timeBudgetMs = 1200,
  } = event.data;

  try {
    if (designs.length === 0) {
      workerScope.postMessage({
        type: 'result',
        jobId,
        placements: [],
        unfittedIds: [],
        unfittedCount: 0,
        utilizationPercent: 0,
        usedHeightCm: 0,
      });
      return;
    }

    emitProgress(jobId, 0, 'analyzing');

    // Phase 1: Extract silhouette bitmasks (0% -> 40% progress).
    const silhouettes: SilhouetteVariants[] = [];
    for (let i = 0; i < designs.length; i++) {
      const design = designs[i];
      const variant = await extractSilhouetteMask(
        design.id,
        design.imageBlob,
        design.widthCm,
        design.heightCm,
        marginCm,
      );
      silhouettes.push(variant);
      emitProgress(jobId, ((i + 1) / designs.length) * 40, 'analyzing');
    }

    const boardWidthCells = cmToCellsFloor(sheetWidthCm);
    const boardHeightCells = cmToCellsFloor(sheetHeightCm);
    const borderCells = marginCm > 0 ? Math.max(0, Math.round(marginCm * 5)) : 0;
    const boardWordsPerRow = Math.ceil(boardWidthCells / 32);
    const boardBuffer = new Uint32Array(boardWordsPerRow * boardHeightCells);

    // Phase 2: Multi-strategy deterministic passes + local refinement (40% -> 100%).
    const strategies: Array<{
      items: SilhouetteVariants[];
      leftFirst: boolean;
    }> = [
      {
        items: [...silhouettes].sort(
          (a, b) => b.opaqueAreaCells - a.opaqueAreaCells,
        ),
        leftFirst: false,
      },
      {
        items: [...silhouettes].sort(
          (a, b) =>
            Math.max(b.originalWidthCells, b.originalHeightCells) -
            Math.max(a.originalWidthCells, a.originalHeightCells),
        ),
        leftFirst: false,
      },
      {
        items: [...silhouettes].sort(
          (a, b) => b.originalHeightCells - a.originalHeightCells,
        ),
        leftFirst: true,
      },
      {
        items: [...silhouettes].sort(
          (a, b) =>
            b.originalWidthCells * b.originalHeightCells -
            a.originalWidthCells * a.originalHeightCells,
        ),
        leftFirst: false,
      },
    ];

    let bestSolution: PackingSolution | null = null;
    let bestOrder: SilhouetteVariants[] = strategies[0].items;
    const startTime = performance.now();

    for (let s = 0; s < strategies.length; s++) {
      const candidate = runPackingPass(
        strategies[s].items,
        boardWidthCells,
        boardHeightCells,
        borderCells,
        boardBuffer,
        boardWordsPerRow,
        strategies[s].leftFirst,
      );

      if (!bestSolution || candidate.score > bestSolution.score) {
        bestSolution = candidate;
        bestOrder = strategies[s].items;
      }

      emitProgress(jobId, 40 + ((s + 1) / strategies.length) * 30, 'optimizing');
    }

    // Local swap refinement while within time budget.
    if (silhouettes.length >= 2) {
      const rng = createSeededRandom(42 + silhouettes.length * 13);
      const deadline = startTime + timeBudgetMs;
      let attempts = 0;
      const maxAttempts = 24;

      while (performance.now() < deadline && attempts < maxAttempts) {
        attempts++;
        const mutated = [...bestOrder];
        const i = Math.floor(rng() * mutated.length);
        const j = Math.floor(rng() * mutated.length);
        if (i === j) continue;

        const tmp = mutated[i];
        mutated[i] = mutated[j];
        mutated[j] = tmp;

        const candidate = runPackingPass(
          mutated,
          boardWidthCells,
          boardHeightCells,
          borderCells,
          boardBuffer,
          boardWordsPerRow,
          false,
        );

        if (!bestSolution || candidate.score > bestSolution.score) {
          bestSolution = candidate;
          bestOrder = mutated;
        }

        const timeRatio = Math.min(
          1,
          (performance.now() - startTime) / timeBudgetMs,
        );
        emitProgress(jobId, 70 + timeRatio * 29, 'optimizing');
      }
    }

    emitProgress(jobId, 100, 'optimizing');

    const finalSolution = bestSolution ?? {
      placed: [],
      unfittedIds: silhouettes.map((s) => s.id),
      usedHeightCells: 0,
      fittedCount: 0,
      score: 0,
    };

    const placements = finalSolution.placed.map((item) => {
      const boxXCm = cellsToCm(item.boxXCells);
      const boxYCm = cellsToCm(item.boxYCells);
      const { xCm, yCm } = toKonvaPlacement(
        boxXCm,
        boxYCm,
        item.originalWidthCm,
        item.originalHeightCm,
        item.rotation,
      );

      return {
        id: item.id,
        xCm,
        yCm,
        rotation: item.rotation,
      };
    });

    const sheetAreaCm2 = sheetWidthCm * sheetHeightCm;
    const fittedBoxAreaCm2 = finalSolution.placed.reduce(
      (sum, item) => sum + item.originalWidthCm * item.originalHeightCm,
      0,
    );
    const utilizationPercent =
      sheetAreaCm2 > 0
        ? Math.min(
            100,
            Math.round((fittedBoxAreaCm2 / sheetAreaCm2) * 1000) / 10,
          )
        : 0;

    const usedHeightCm = roundTwo(
      Math.min(sheetHeightCm, cellsToCm(finalSolution.usedHeightCells)),
    );

    workerScope.postMessage({
      type: 'result',
      jobId,
      placements,
      unfittedIds: finalSolution.unfittedIds,
      unfittedCount: finalSolution.unfittedIds.length,
      utilizationPercent,
      usedHeightCm,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error inesperado en el motor de auto-acomodo.';
    workerScope.postMessage({
      type: 'error',
      jobId,
      message,
    });
  }
};
