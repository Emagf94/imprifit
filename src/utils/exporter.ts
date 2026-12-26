import JSZip from 'jszip';
import type {
  DesignFilters,
  DesignItem,
  SheetConfig,
} from '../store/useSheetStore';
import {
  calculateUsedHeightCm,
  getDesignBoundingBoxCm,
} from './nesting';
import { cmToPrintPx, PRINT_DPI } from './units';

export const MAX_SAFE_CANVAS_SIDE_PX = 16000;

export interface ExportValidationResult {
  valid: boolean;
  widthPx: number;
  heightPx: number;
  warningMessage?: string;
}

export interface ExportProgressUpdate {
  percent: number;
  stageText: string;
}

export type MultiSheetExportMode = 'zip' | 'sequential';

export interface ExportSheetResult {
  filename: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
  totalCopies: number;
  sheetCount: number;
  usedLengthM: number;
  mirrored: boolean;
  modalityLabel: string;
  providerSummaryText: string;
  /** Ready-to-download Object URL so the user can manually re-trigger download if blocked. */
  downloadUrl?: string;
}

/**
 * Computes final 300 DPI pixel dimensions and checks browser canvas safety limits.
 */
export function validateExportDimensions(
  widthCm: number,
  heightCm: number,
): ExportValidationResult {
  const widthPx = cmToPrintPx(widthCm, PRINT_DPI);
  const heightPx = cmToPrintPx(heightCm, PRINT_DPI);

  if (widthPx <= 0 || heightPx <= 0) {
    return {
      valid: false,
      widthPx,
      heightPx,
      warningMessage: 'Las dimensiones del pliego deben ser mayores a 0 cm.',
    };
  }

  if (
    widthPx > MAX_SAFE_CANVAS_SIDE_PX ||
    heightPx > MAX_SAFE_CANVAS_SIDE_PX
  ) {
    const maxCm = Math.floor((MAX_SAFE_CANVAS_SIDE_PX / PRINT_DPI) * 2.54);
    return {
      valid: false,
      widthPx,
      heightPx,
      warningMessage: `El pliego a 300 DPI genera ${widthPx} × ${heightPx} px y supera el límite seguro del navegador (${MAX_SAFE_CANVAS_SIDE_PX} px por lado, aprox. ${maxCm} cm). Reduce el largo/ancho del pliego o activa la auto-división (Máx. pliego = 100 cm).`,
    };
  }

  return { valid: true, widthPx, heightPx };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('No se pudo cargar una de las imágenes del pliego.'));
    img.src = src;
  });
}

async function loadDesignImageResilient(
  item: DesignItem,
): Promise<HTMLImageElement> {
  try {
    return await loadImage(item.src);
  } catch {
    if (item.originalSrc && item.originalSrc !== item.src) {
      try {
        return await loadImage(item.originalSrc);
      } catch {
        // Fall through to descriptive error
      }
    }
    throw new Error(
      `No se pudo leer la imagen "${item.name}". Vuelve a subirla o recarga el proyecto.`,
    );
  }
}

function buildCanvasFilterString(filters?: DesignFilters): string {
  if (!filters) return 'none';
  const b = filters.brightness ?? 100;
  const c = filters.contrast ?? 100;
  const s = filters.saturation ?? 100;
  if (b === 100 && c === 100 && s === 100) return 'none';
  return `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
}

function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  return url;
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

/**
 * Draws subtle corner crop marks and 3mm orderTag micro-labels in the dead
 * margin around each design at 300 DPI.
 */
function drawCutGuidesAndLabels300Dpi(
  ctx: CanvasRenderingContext2D,
  designs: DesignItem[],
  sheetConfig: SheetConfig,
): void {
  const isDarkPreview =
    sheetConfig.backgroundColor === '#09090b' ||
    sheetConfig.backgroundColor === '#3f3f46';
  const guideColor = isDarkPreview ? '#d4d4d8' : '#52525b';
  const padPx = cmToPrintPx(0.12, PRINT_DPI);
  const armPx = cmToPrintPx(0.35, PRINT_DPI);
  const labelFontPx = Math.max(18, cmToPrintPx(0.3, PRINT_DPI)); // ~3 mm height at 300 DPI

  ctx.save();
  ctx.filter = 'none';
  ctx.strokeStyle = guideColor;
  ctx.fillStyle = guideColor;
  ctx.lineWidth = 2;
  ctx.font = `600 ${labelFontPx}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'top';

  for (const item of designs) {
    const box = getDesignBoundingBoxCm(item);
    const x1 = cmToPrintPx(box.minX, PRINT_DPI) - padPx;
    const y1 = cmToPrintPx(box.minY, PRINT_DPI) - padPx;
    const x2 = cmToPrintPx(box.maxX, PRINT_DPI) + padPx;
    const y2 = cmToPrintPx(box.maxY, PRINT_DPI) + padPx;

    // 4 subtle corner L-marks
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x1, y1 + armPx);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + armPx, y1);
    // Top-right
    ctx.moveTo(x2 - armPx, y1);
    ctx.lineTo(x2, y1);
    ctx.lineTo(x2, y1 + armPx);
    // Bottom-left
    ctx.moveTo(x1, y2 - armPx);
    ctx.lineTo(x1, y2);
    ctx.lineTo(x1 + armPx, y2);
    // Bottom-right
    ctx.moveTo(x2 - armPx, y2);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, y2 - armPx);
    ctx.stroke();

    if (item.orderTag) {
      ctx.fillText(
        `Pedido: ${item.orderTag}`,
        cmToPrintPx(box.minX, PRINT_DPI),
        cmToPrintPx(box.maxY + 0.08, PRINT_DPI),
      );
    }
  }

  ctx.restore();
}

async function renderSingleSheetBlob(
  sheetConfig: SheetConfig,
  sheetDesigns: DesignItem[],
  sheetHeightCm: number,
  onDesignStep?: (done: number, total: number) => void,
): Promise<{ blob: Blob; widthPx: number; heightPx: number }> {
  const validation = validateExportDimensions(
    sheetConfig.widthCm,
    sheetHeightCm,
  );
  if (!validation.valid) {
    throw new Error(
      validation.warningMessage ??
        'Las dimensiones del pliego exceden el límite permitido.',
    );
  }

  const { widthPx, heightPx } = validation;
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      'No se pudo crear el contexto 2D del canvas de exportación.',
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, widthPx, heightPx);

  if (sheetConfig.mirrorExport) {
    ctx.translate(widthPx, 0);
    ctx.scale(-1, 1);
  }

  for (let i = 0; i < sheetDesigns.length; i++) {
    const item = sheetDesigns[i];
    const image = await loadDesignImageResilient(item);

    const xPx = cmToPrintPx(item.xCm, PRINT_DPI);
    const yPx = cmToPrintPx(item.yCm, PRINT_DPI);
    const itemWidthPx = cmToPrintPx(item.widthCm, PRINT_DPI);
    const itemHeightPx = cmToPrintPx(item.heightCm, PRINT_DPI);

    ctx.save();
    const filterStr = buildCanvasFilterString(item.filters);
    if (filterStr !== 'none' && 'filter' in ctx) {
      ctx.filter = filterStr;
    }
    ctx.translate(xPx, yPx);
    if (item.rotation !== 0) {
      ctx.rotate((item.rotation * Math.PI) / 180);
    }
    ctx.drawImage(image, 0, 0, itemWidthPx, itemHeightPx);
    ctx.restore();

    onDesignStep?.(i + 1, sheetDesigns.length);
  }

  if (sheetConfig.printCutGuidesAndLabels) {
    drawCutGuidesAndLabels300Dpi(ctx, sheetDesigns, sheetConfig);
  }

  await nextAnimationFrame();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result && result.size > 0) resolve(result);
      else
        reject(
          new Error(
            `El navegador no pudo generar el PNG de ${widthPx} × ${heightPx} px (límite de memoria del equipo). Reduce el largo del pliego o activa "Máx/pliego" en 80–100 cm para dividirlo automáticamente.`,
          ),
        );
    }, 'image/png');
  });

  canvas.width = 0;
  canvas.height = 0;

  return { blob, widthPx, heightPx };
}

/**
 * Exports either a single 300 DPI PNG or multiple sheets (packaged into a `.zip`
 * with JSZip or downloaded sequentially as individual PNGs).
 */
export async function exportSheetToPng300Dpi(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
  onProgress?: (update: ExportProgressUpdate) => void,
  multiMode: MultiSheetExportMode = 'zip',
): Promise<ExportSheetResult> {
  if (designs.length === 0) {
    throw new Error('No hay diseños en el pliego para exportar.');
  }

  // Group designs by sheetIndex
  const sheetMap = new Map<number, DesignItem[]>();
  for (const item of designs) {
    const idx = item.sheetIndex ?? 0;
    const list = sheetMap.get(idx);
    if (list) list.push(item);
    else sheetMap.set(idx, [item]);
  }

  const sortedSheetIndices = Array.from(sheetMap.keys()).sort((a, b) => a - b);
  const sheetCount = sortedSheetIndices.length;
  const mirrorSuffix = sheetConfig.mirrorExport ? '-espejo' : '';

  let totalSizeBytes = 0;
  let lastWidthPx = 0;
  let lastHeightPx = 0;
  let totalUsedLengthCm = 0;
  let globalProcessed = 0;
  const totalDesigns = designs.length;

  const renderedSheets: Array<{ filename: string; blob: Blob }> = [];

  for (let s = 0; s < sortedSheetIndices.length; s++) {
    const sheetIdx = sortedSheetIndices[s];
    const sheetDesigns = sheetMap.get(sheetIdx) ?? [];
    const usedCm = calculateUsedHeightCm(sheetDesigns);
    const targetHeightCm =
      sheetConfig.maxSheetLengthCm > 0
        ? Math.min(
            sheetConfig.maxSheetLengthCm,
            Math.max(usedCm + sheetConfig.marginCm, sheetConfig.heightCm),
          )
        : sheetConfig.heightCm;

    totalUsedLengthCm += Math.max(usedCm, targetHeightCm);

    onProgress?.({
      percent: Math.min(85, 5 + Math.round((globalProcessed / totalDesigns) * 75)),
      stageText:
        sheetCount > 1
          ? `Pliego ${s + 1}/${sheetCount} · Preparando diseños...`
          : `Preparando diseños ${globalProcessed}/${totalDesigns}...`,
    });

    const rendered = await renderSingleSheetBlob(
      sheetConfig,
      sheetDesigns,
      targetHeightCm,
      (done) => {
        const current = globalProcessed + done;
        onProgress?.({
          percent: Math.min(85, 5 + Math.round((current / totalDesigns) * 75)),
          stageText:
            sheetCount > 1
              ? `Pliego ${s + 1}/${sheetCount} · Preparando diseños ${done}/${sheetDesigns.length}...`
              : `Preparando diseños ${current}/${totalDesigns}...`,
        });
      },
    );

    globalProcessed += sheetDesigns.length;
    lastWidthPx = rendered.widthPx;
    lastHeightPx = rendered.heightPx;
    totalSizeBytes += rendered.blob.size;

    const sheetTag = sheetCount > 1 ? `-pliego${s + 1}` : '';
    const sheetFilename = `imprifit${sheetTag}-${sheetConfig.widthCm}x${Math.round(targetHeightCm)}cm-300dpi${mirrorSuffix}.png`;
    renderedSheets.push({ filename: sheetFilename, blob: rendered.blob });
  }

  let finalFilename: string;
  let downloadUrl: string | undefined;

  if (renderedSheets.length === 1) {
    onProgress?.({ percent: 94, stageText: 'Generando PNG a 300 DPI...' });
    finalFilename = renderedSheets[0].filename;
    downloadUrl = triggerBlobDownload(renderedSheets[0].blob, finalFilename);
  } else if (multiMode === 'zip') {
    onProgress?.({
      percent: 92,
      stageText: `Empaquetando ${renderedSheets.length} pliegos en .ZIP...`,
    });
    const zip = new JSZip();
    for (const sheet of renderedSheets) {
      zip.file(sheet.filename, sheet.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    totalSizeBytes = zipBlob.size;
    finalFilename = `imprifit-${renderedSheets.length}-pliegos-300dpi${mirrorSuffix}.zip`;
    downloadUrl = triggerBlobDownload(zipBlob, finalFilename);
  } else {
    onProgress?.({
      percent: 94,
      stageText: `Descargando ${renderedSheets.length} pliegos PNG...`,
    });
    for (const sheet of renderedSheets) {
      const u = triggerBlobDownload(sheet.blob, sheet.filename);
      window.setTimeout(() => URL.revokeObjectURL(u), 60_000);
    }
    finalFilename = `${renderedSheets.length} archivos PNG (${renderedSheets[0].filename}...)`;
  }

  onProgress?.({ percent: 100, stageText: '¡Listo para imprimir!' });

  const lengthM = totalUsedLengthCm / 100;
  const formattedLengthM = lengthM.toFixed(2).replace('.', ',');
  const modalityLabel =
    sheetConfig.modality === 'sublimation'
      ? 'Sublimación'
      : sheetConfig.modality === 'uv'
        ? 'DTF UV'
        : 'DTF';
  const mirrorNote = sheetConfig.mirrorExport ? ' (Espejo)' : '';

  const providerSummaryText =
    sheetCount > 1
      ? `${modalityLabel}${mirrorNote}: ${sheetCount} pliegos de ${sheetConfig.widthCm} cm (total ${formattedLengthM} m) | ${sheetCount} archivos PNG a 300 dpi · ${designs.length} copias`
      : `${modalityLabel}${mirrorNote}: rollo de ${sheetConfig.widthCm} cm × ${formattedLengthM} m | 1 archivo PNG a 300 dpi · ${designs.length} copias`;

  return {
    filename: finalFilename,
    widthPx: lastWidthPx,
    heightPx: lastHeightPx,
    sizeBytes: totalSizeBytes,
    totalCopies: designs.length,
    sheetCount,
    usedLengthM: lengthM,
    mirrored: Boolean(sheetConfig.mirrorExport),
    modalityLabel,
    providerSummaryText,
    downloadUrl,
  };
}
