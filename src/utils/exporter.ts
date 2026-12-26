import type { DesignItem, SheetConfig } from '../store/useSheetStore';
import { cmToPrintPx, PRINT_DPI } from './units';

export const MAX_SAFE_CANVAS_SIDE_PX = 16000;

export interface ExportValidationResult {
  valid: boolean;
  widthPx: number;
  heightPx: number;
  warningMessage?: string;
}

export interface ExportSheetResult {
  filename: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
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
      warningMessage: `El pliego a 300 DPI genera ${widthPx} × ${heightPx} px y supera el límite seguro del navegador (${MAX_SAFE_CANVAS_SIDE_PX} px por lado, aprox. ${maxCm} cm). Reduce el largo/ancho del pliego o divídelo en varios pliegos.`,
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

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Defer revocation slightly so the browser starts downloading cleanly.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders the full gang sheet onto a temporary 300 DPI <canvas> using each
 * design's full-resolution source image, converts it to a PNG Blob, and
 * triggers a local file download.
 */
export async function exportSheetToPng300Dpi(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
  onProgress?: (percent: number) => void,
): Promise<ExportSheetResult> {
  if (designs.length === 0) {
    throw new Error('No hay diseños en el pliego para exportar.');
  }

  const validation = validateExportDimensions(
    sheetConfig.widthCm,
    sheetConfig.heightCm,
  );
  if (!validation.valid) {
    throw new Error(
      validation.warningMessage ??
        'Las dimensiones del pliego exceden el límite permitido.',
    );
  }

  const { widthPx, heightPx } = validation;
  onProgress?.(5);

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

  if (sheetConfig.backgroundColor !== 'transparent') {
    ctx.fillStyle = sheetConfig.backgroundColor;
    ctx.fillRect(0, 0, widthPx, heightPx);
  }

  // Apply horizontal mirror transform for sublimation transfer when enabled.
  if (sheetConfig.mirrorExport) {
    ctx.translate(widthPx, 0);
    ctx.scale(-1, 1);
  }

  for (let i = 0; i < designs.length; i++) {
    const item = designs[i];
    const image = await loadImage(item.src);

    const xPx = cmToPrintPx(item.xCm, PRINT_DPI);
    const yPx = cmToPrintPx(item.yCm, PRINT_DPI);
    const itemWidthPx = cmToPrintPx(item.widthCm, PRINT_DPI);
    const itemHeightPx = cmToPrintPx(item.heightCm, PRINT_DPI);

    ctx.save();
    ctx.translate(xPx, yPx);
    if (item.rotation !== 0) {
      ctx.rotate((item.rotation * Math.PI) / 180);
    }
    ctx.drawImage(image, 0, 0, itemWidthPx, itemHeightPx);
    ctx.restore();

    const drawPercent = 10 + Math.round(((i + 1) / designs.length) * 70);
    onProgress?.(drawPercent);
  }

  onProgress?.(85);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) {
        resolve(result);
      } else {
        reject(
          new Error(
            'El navegador no pudo codificar el PNG de alta resolución (posible falta de memoria).',
          ),
        );
      }
    }, 'image/png');
  });

  // Release canvas memory immediately after encoding.
  canvas.width = 0;
  canvas.height = 0;

  const mirrorSuffix = sheetConfig.mirrorExport ? '-espejo' : '';
  const filename = `imprifit-${sheetConfig.widthCm}x${sheetConfig.heightCm}cm-300dpi${mirrorSuffix}.png`;
  triggerBlobDownload(blob, filename);
  onProgress?.(100);

  return {
    filename,
    widthPx,
    heightPx,
    sizeBytes: blob.size,
  };
}
