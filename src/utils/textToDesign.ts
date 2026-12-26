import { autoTrim } from './autoTrim';
import { cmToPrintPx, PRINT_DPI, printPxToCm } from './units';

export interface PlayerEntry {
  name: string;
  number: string;
}

export interface TextToDesignOptions {
  text: string;
  fontFamily: string;
  fontSizeCm: number;
  maxWidthCm: number;
  fillColor: string;
  strokeColor?: string;
  strokeWidthMm?: number;
  uppercase?: boolean;
}

export interface CombinedJerseyOptions {
  name: string;
  number: string;
  fontFamily: string;
  nameHeightCm: number;
  numberHeightCm: number;
  maxWidthCm: number;
  gapCm: number;
  fillColor: string;
  strokeColor?: string;
  strokeWidthMm?: number;
  uppercase?: boolean;
}

export interface RenderedTextDesign {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  widthCm: number;
  heightCm: number;
}

export interface SportsFontOption {
  id: string;
  label: string;
  fontFamily: string;
}

export const DEFAULT_SPORTS_FONTS: SportsFontOption[] = [
  { id: 'anton', label: 'Anton (Clásica Deportiva)', fontFamily: '"Anton", Impact, sans-serif' },
  { id: 'bebas', label: 'Bebas Neue (Atlética)', fontFamily: '"Bebas Neue", Impact, sans-serif' },
  { id: 'oswald', label: 'Oswald Bold (Fútbol)', fontFamily: '"Oswald", Arial Black, sans-serif' },
  { id: 'teko', label: 'Teko Bold (Moderna)', fontFamily: '"Teko", Impact, sans-serif' },
  { id: 'blackops', label: 'Black Ops (Stencil)', fontFamily: '"Black Ops One", Impact, sans-serif' },
  { id: 'impact', label: 'Impact (Sistema Offline)', fontFamily: 'Impact, "Arial Black", sans-serif' },
];

const MM_PER_INCH = 25.4;

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function mmToPrintPx(mm: number): number {
  if (!Number.isFinite(mm) || mm <= 0) return 0;
  return (mm / MM_PER_INCH) * PRINT_DPI;
}

/**
 * Parses a multiline jersey roster where each line can separate name and number
 * using a comma, tab, semicolon, or the last space before a number token.
 * Examples: "MESSI, 10", "GARCIA 7", "DE LA CRUZ\t11", "10", "RODRIGUEZ".
 */
export function parsePlayerList(rawText: string): PlayerEntry[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const entries: PlayerEntry[] = [];

  for (const line of lines) {
    // 1. Comma, tab, or semicolon separator
    const sepMatch = line.split(/[,;\t]+/).map((part) => part.trim());
    if (sepMatch.length >= 2) {
      entries.push({
        name: sepMatch[0] ?? '',
        number: sepMatch[1] ?? '',
      });
      continue;
    }

    // 2. Single pure number token
    if (/^\d+[A-Za-z]?$/.test(line)) {
      entries.push({ name: '', number: line });
      continue;
    }

    // 3. Space-separated with trailing number token (e.g. "DE LA CRUZ 11" or "GARCIA 7")
    const lastSpaceIdx = line.lastIndexOf(' ');
    if (lastSpaceIdx > 0) {
      const left = line.slice(0, lastSpaceIdx).trim();
      const right = line.slice(lastSpaceIdx + 1).trim();
      if (/^\d+[A-Za-z]?$/.test(right)) {
        entries.push({ name: left, number: right });
        continue;
      }
      if (/^\d+[A-Za-z]?$/.test(left)) {
        entries.push({ name: right, number: left });
        continue;
      }
    }

    // 4. Name only
    entries.push({ name: line, number: '' });
  }

  return entries;
}

async function ensureFontLoaded(fontFamily: string, sizePx: number): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  try {
    await document.fonts.load(`700 ${Math.min(120, Math.round(sizePx))}px ${fontFamily}`);
  } catch {
    // Fallback gracefully if offline or system font
  }
}

function createTempCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo crear el contexto 2D para renderizar el texto.');
  }
  return { canvas, ctx };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo codificar el texto a PNG.'));
    }, 'image/png');
  });
}

function drawStyledTextLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontFamily: string,
  fontPx: number,
  centerX: number,
  centerY: number,
  maxWidthPx: number,
  fillColor: string,
  strokeColor: string | undefined,
  strokePx: number,
): void {
  ctx.save();
  ctx.font = `700 ${fontPx}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.miterLimit = 2;

  const measuredWidth = ctx.measureText(text).width;
  const effectiveMaxWidth = Math.max(10, maxWidthPx - strokePx * 2);
  const scaleX =
    measuredWidth > effectiveMaxWidth ? effectiveMaxWidth / measuredWidth : 1;

  ctx.translate(centerX, centerY);
  if (scaleX < 1) {
    ctx.scale(scaleX, 1);
  }

  if (strokeColor && strokePx > 0) {
    ctx.strokeStyle = strokeColor;
    // Double lineWidth because stroke is centered on path; fill covers the inner half.
    ctx.lineWidth = strokePx * 2;
    ctx.strokeText(text, 0, 0);
  }

  ctx.fillStyle = fillColor;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * Renders a single text string (name or number) at exact 300 DPI print
 * resolution, horizontally compressing if wider than `maxWidthCm`, and trims
 * empty transparent margins via `autoTrim`.
 */
export async function renderTextToDesign(
  options: TextToDesignOptions,
): Promise<RenderedTextDesign> {
  const rawText = options.text.trim();
  const displayText = options.uppercase ? rawText.toUpperCase() : rawText;

  if (!displayText) {
    throw new Error('El texto a renderizar está vacío.');
  }

  const targetHeightPx = Math.max(20, cmToPrintPx(options.fontSizeCm, PRINT_DPI));
  // Compensate font cap-height (~0.72–0.78 of em-square) so trimmed glyph height hits targetHeightPx closely.
  const fontPx = Math.round(targetHeightPx * 1.32);
  const maxWidthPx = Math.max(
    targetHeightPx,
    cmToPrintPx(options.maxWidthCm, PRINT_DPI),
  );
  const strokePx = mmToPrintPx(options.strokeWidthMm ?? 0);

  await ensureFontLoaded(options.fontFamily, fontPx);

  // Measure on scratch canvas first
  const { ctx: measureCtx } = createTempCanvas(16, 16);
  measureCtx.font = `700 ${fontPx}px ${options.fontFamily}`;
  const measuredW = measureCtx.measureText(displayText).width;

  const pad = Math.ceil(strokePx * 3 + fontPx * 0.35);
  const contentW = Math.min(measuredW, maxWidthPx);
  const canvasW = Math.ceil(contentW + pad * 2);
  const canvasH = Math.ceil(fontPx * 1.5 + pad * 2);

  const { canvas, ctx } = createTempCanvas(canvasW, canvasH);
  drawStyledTextLine(
    ctx,
    displayText,
    options.fontFamily,
    fontPx,
    canvasW / 2,
    canvasH / 2,
    maxWidthPx,
    options.fillColor,
    options.strokeColor,
    strokePx,
  );

  const rawBlob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  const trimmed = await autoTrim(rawBlob);

  return {
    blob: trimmed.blob,
    widthPx: trimmed.width,
    heightPx: trimmed.height,
    widthCm: roundTwo(Math.max(0.5, printPxToCm(trimmed.width, PRINT_DPI))),
    heightCm: roundTwo(Math.max(0.5, printPxToCm(trimmed.height, PRINT_DPI))),
  };
}

/**
 * Renders a combined jersey piece (Name on top + Number below) with configurable
 * vertical spacing (`gapCm`) at 300 DPI and trims transparent margins.
 */
export async function renderCombinedJerseyToDesign(
  options: CombinedJerseyOptions,
): Promise<RenderedTextDesign> {
  const nameText = (options.uppercase
    ? options.name.toUpperCase()
    : options.name
  ).trim();
  const numberText = (options.uppercase
    ? options.number.toUpperCase()
    : options.number
  ).trim();

  if (!nameText && !numberText) {
    throw new Error('La línea del jugador está vacía.');
  }

  if (!nameText) {
    return renderTextToDesign({
      text: numberText,
      fontFamily: options.fontFamily,
      fontSizeCm: options.numberHeightCm,
      maxWidthCm: options.maxWidthCm,
      fillColor: options.fillColor,
      strokeColor: options.strokeColor,
      strokeWidthMm: options.strokeWidthMm,
      uppercase: options.uppercase,
    });
  }

  if (!numberText) {
    return renderTextToDesign({
      text: nameText,
      fontFamily: options.fontFamily,
      fontSizeCm: options.nameHeightCm,
      maxWidthCm: options.maxWidthCm,
      fillColor: options.fillColor,
      strokeColor: options.strokeColor,
      strokeWidthMm: options.strokeWidthMm,
      uppercase: options.uppercase,
    });
  }

  const nameTargetPx = Math.max(20, cmToPrintPx(options.nameHeightCm, PRINT_DPI));
  const numberTargetPx = Math.max(
    20,
    cmToPrintPx(options.numberHeightCm, PRINT_DPI),
  );
  const gapPx = Math.max(0, cmToPrintPx(options.gapCm, PRINT_DPI));

  const nameFontPx = Math.round(nameTargetPx * 1.32);
  const numberFontPx = Math.round(numberTargetPx * 1.32);
  const maxWidthPx = Math.max(
    numberTargetPx,
    cmToPrintPx(options.maxWidthCm, PRINT_DPI),
  );
  const strokePx = mmToPrintPx(options.strokeWidthMm ?? 0);

  await ensureFontLoaded(options.fontFamily, numberFontPx);

  const pad = Math.ceil(strokePx * 3 + numberFontPx * 0.3);
  const canvasW = Math.ceil(maxWidthPx + pad * 2);
  const canvasH = Math.ceil(
    nameTargetPx + gapPx + numberTargetPx + pad * 2.5,
  );

  const { canvas, ctx } = createTempCanvas(canvasW, canvasH);

  const nameCenterY = pad + nameTargetPx * 0.55;
  const numberCenterY =
    pad + nameTargetPx + gapPx + numberTargetPx * 0.55;

  drawStyledTextLine(
    ctx,
    nameText,
    options.fontFamily,
    nameFontPx,
    canvasW / 2,
    nameCenterY,
    maxWidthPx,
    options.fillColor,
    options.strokeColor,
    strokePx,
  );

  drawStyledTextLine(
    ctx,
    numberText,
    options.fontFamily,
    numberFontPx,
    canvasW / 2,
    numberCenterY,
    maxWidthPx,
    options.fillColor,
    options.strokeColor,
    strokePx,
  );

  const rawBlob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  const trimmed = await autoTrim(rawBlob);

  return {
    blob: trimmed.blob,
    widthPx: trimmed.width,
    heightPx: trimmed.height,
    widthCm: roundTwo(Math.max(0.5, printPxToCm(trimmed.width, PRINT_DPI))),
    heightCm: roundTwo(Math.max(0.5, printPxToCm(trimmed.height, PRINT_DPI))),
  };
}
