import { autoTrim } from './autoTrim';

export interface AlphaCheckReport {
  totalPixels: number;
  semiTransparentCount: number;
  semiTransparentPercent: number;
  hasIssue: boolean;
}

export interface PreflightImageResult {
  blob: Blob;
  width: number;
  height: number;
  newWidthCm?: number;
  newHeightCm?: number;
}

const INF = 1e12;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    img.src = src;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo generar el archivo PNG.'));
    }, 'image/png');
  });
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 1D squared Euclidean distance transform (Felzenszwalb & Huttenlocher, O(n)).
 */
function edt1d(
  f: Float64Array,
  n: number,
  out: Float64Array,
  v: Int32Array,
  z: Float64Array,
): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;

  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) {
      k++;
    }
    const dx = q - v[k];
    out[q] = dx * dx + f[v[k]];
  }
}

/**
 * Computes exact 2D squared Euclidean distance from every pixel to the nearest
 * foreground pixel (mask[i] === 1) in O(width * height) time.
 */
function computeSquaredDistanceField(
  mask: Uint8Array,
  width: number,
  height: number,
): Float64Array {
  const size = width * height;
  const dist = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    dist[i] = mask[i] ? 0 : INF;
  }

  const maxDim = Math.max(width, height);
  const f = new Float64Array(maxDim);
  const out = new Float64Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);

  // Columns
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      f[y] = dist[y * width + x];
    }
    edt1d(f, height, out, v, z);
    for (let y = 0; y < height; y++) {
      dist[y * width + x] = out[y];
    }
  }

  // Rows
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      f[x] = dist[rowOffset + x];
    }
    edt1d(f, width, out, v, z);
    for (let x = 0; x < width; x++) {
      dist[rowOffset + x] = out[x];
    }
  }

  return dist;
}

// ============================================================================
// 1. Alpha Check (Semi-transparency Detector & Cleaner)
// ============================================================================

/**
 * Inspects an image's ImageData and counts pixels with alpha in [1..254],
 * which cause white-underbase halos in DTF printing.
 */
export async function analyzeSemiTransparency(
  src: string,
): Promise<AlphaCheckReport> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo analizar los píxeles de la imagen.');
  }

  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const totalPixels = canvas.width * canvas.height;
  let semiTransparentCount = 0;

  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    if (a >= 1 && a <= 254) {
      semiTransparentCount++;
    }
  }

  canvas.width = 0;
  canvas.height = 0;

  const semiTransparentPercent =
    totalPixels > 0
      ? Math.round((semiTransparentCount / totalPixels) * 10000) / 100
      : 0;

  return {
    totalPixels,
    semiTransparentCount,
    semiTransparentPercent,
    hasIssue: semiTransparentCount > 0,
  };
}

/**
 * Generates a temporary preview Object URL highlighting all semi-transparent
 * pixels (1 <= alpha <= 254) in neon red-pink (#ff0055).
 */
export async function createSemiTransparencyPreviewUrl(
  src: string,
): Promise<string> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo generar la vista previa de semitransparencias.');
  }

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = imageData;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a >= 1 && a <= 254) {
      data[i] = 255; // #ff
      data[i + 1] = 0; // 00
      data[i + 2] = 85; // 55
      data[i + 3] = 255;
    } else if (a === 255) {
      // Slightly dim opaque pixels so #ff0055 warning pixels pop clearly
      data[i] = Math.round(data[i] * 0.72);
      data[i + 1] = Math.round(data[i + 1] * 0.72);
      data[i + 2] = Math.round(data[i + 2] * 0.72);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  return URL.createObjectURL(blob);
}

/**
 * Snaps every pixel's alpha channel to 0 (< threshold) or 255 (>= threshold),
 * eliminating DTF semi-transparent fringes.
 */
export async function applyAlphaThreshold(
  src: string,
  threshold: number = 128,
): Promise<PreflightImageResult> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo limpiar el canal alfa.');
  }

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = imageData;
  const clamped = Math.max(1, Math.min(254, Math.round(threshold)));

  for (let i = 3; i < data.length; i += 4) {
    data[i] = data[i] < clamped ? 0 : 255;
  }

  ctx.putImageData(imageData, 0, 0);
  const rawBlob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  const trimmed = await autoTrim(rawBlob);
  return {
    blob: trimmed.blob,
    width: trimmed.width,
    height: trimmed.height,
  };
}

// ============================================================================
// 2. Knockout Black + Halftone (for dark garments)
// ============================================================================

/**
 * Removes dark/black pixels into real transparency based on luminance
 * sensitivity. When `applyHalftone` is enabled, converts mid-dark transition
 * gradients into a crisp 45-degree circular halftone dot screen so DTF ink
 * breathes on dark shirts.
 */
export async function applyKnockoutBlack(
  src: string,
  sensitivity: number = 45,
  applyHalftone: boolean = false,
): Promise<PreflightImageResult> {
  const img = await loadImage(src);
  const width = img.naturalWidth;
  const height = img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo aplicar Knockout Black.');
  }

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, width, height);
  const { data } = imageData;

  const lowLuma = Math.max(4, sensitivity * 0.55);
  const highLuma = Math.min(220, sensitivity * 1.65);
  const range = Math.max(1, highLuma - lowLuma);

  // Halftone cell size scaled nicely to image dimensions (~35-45 LPI look at 300 DPI)
  const cellSize = Math.max(5, Math.min(14, Math.round(Math.min(width, height) / 140)));
  const cos45 = Math.SQRT1_2;
  const sin45 = Math.SQRT1_2;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const a = data[idx + 3];
      if (a === 0) continue;

      const luma =
        0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];

      if (luma <= lowLuma) {
        data[idx + 3] = 0;
        continue;
      }

      if (luma < highLuma) {
        const t = (luma - lowLuma) / range; // 0..1 ink coverage
        if (applyHalftone) {
          // 45-degree rotated halftone dot grid
          const rx = (x * cos45 - y * sin45) / cellSize;
          const ry = (x * sin45 + y * cos45) / cellSize;
          const u = rx - Math.floor(rx) - 0.5;
          const v = ry - Math.floor(ry) - 0.5;
          const distFromDotCenter = Math.hypot(u, v);
          const dotRadius = Math.sqrt(t / Math.PI) * 0.95;
          data[idx + 3] = distFromDotCenter <= dotRadius ? 255 : 0;
        } else {
          data[idx + 3] = Math.round(a * t);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  const rawBlob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  const trimmed = await autoTrim(rawBlob);
  return {
    blob: trimmed.blob,
    width: trimmed.width,
    height: trimmed.height,
  };
}

// ============================================================================
// 3. Sticker Die-Cut Outline + Vector SVG Cut Contour
// ============================================================================

/**
 * Draws a solid die-cut sticker border of `borderMm` millimeters around the
 * non-transparent silhouette using exact O(W*H) Euclidean distance dilation.
 */
export async function applyStickerOutline(
  src: string,
  widthCm: number,
  heightCm: number,
  borderMm: number,
  borderColor: string = '#ffffff',
): Promise<PreflightImageResult> {
  if (borderMm <= 0) {
    throw new Error('El borde del sticker debe ser mayor a 0 mm.');
  }

  const img = await loadImage(src);
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;

  const pxPerMm = origW / Math.max(1, widthCm * 10);
  const radiusPx = Math.max(1, Math.round(borderMm * pxPerMm));
  const pad = radiusPx + 2;

  const outW = origW + pad * 2;
  const outH = origH + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo generar el contorno de sticker.');
  }

  ctx.drawImage(img, pad, pad);
  const srcData = ctx.getImageData(0, 0, outW, outH).data;

  const mask = new Uint8Array(outW * outH);
  for (let i = 0; i < mask.length; i++) {
    if (srcData[i * 4 + 3] > 10) {
      mask[i] = 1;
    }
  }

  const sqDist = computeSquaredDistanceField(mask, outW, outH);
  const maxSqDist = radiusPx * radiusPx;
  const [br, bg, bb] = parseHexToRgb(borderColor);

  const outlineImageData = ctx.createImageData(outW, outH);
  const outBuf = outlineImageData.data;

  for (let i = 0; i < mask.length; i++) {
    if (sqDist[i] <= maxSqDist) {
      const p = i * 4;
      outBuf[p] = br;
      outBuf[p + 1] = bg;
      outBuf[p + 2] = bb;
      outBuf[p + 3] = 255;
    }
  }

  // Paint solid dilated sticker base, then composite the crisp original artwork on top.
  ctx.putImageData(outlineImageData, 0, 0);
  ctx.drawImage(img, pad, pad);

  const rawBlob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  const trimmed = await autoTrim(rawBlob);
  const newWidthCm = roundTwo((trimmed.width / origW) * widthCm);
  const newHeightCm = roundTwo((trimmed.height / origH) * heightCm);

  return {
    blob: trimmed.blob,
    width: trimmed.width,
    height: trimmed.height,
    newWidthCm,
    newHeightCm,
  };
}

/**
 * Simplifies a closed 2D polyline using Ramer-Douglas-Peucker so plotter SVG
 * paths are smooth and lightweight.
 */
function simplifyPolyline(
  points: Array<[number, number]>,
  epsilon: number,
): Array<[number, number]> {
  if (points.length <= 3) return points;

  let maxDist = 0;
  let splitIdx = 0;
  const [x1, y1] = points[0];
  const [x2, y2] = points[points.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const denom = Math.hypot(dx, dy) || 1;

  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const dist = Math.abs(dy * px - dx * py + x2 * y1 - y2 * x1) / denom;
    if (dist > maxDist) {
      maxDist = dist;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPolyline(points.slice(0, splitIdx + 1), epsilon);
    const right = simplifyPolyline(points.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [points[0], points[points.length - 1]];
}

/**
 * Traces the outer contour of a binary mask using Moore-Neighbor boundary tracing.
 */
function traceOuterContour(
  binary: Uint8Array,
  width: number,
  height: number,
): Array<[number, number]> {
  // Find first foreground pixel (top-most, left-most)
  let startX = -1;
  let startY = -1;
  for (let y = 1; y < height - 1 && startX === -1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (binary[y * width + x] === 1) {
        startX = x;
        startY = y;
        break;
      }
    }
  }

  if (startX === -1) return [];

  // 8-connected clockwise neighbors starting from West
  const dirs: ReadonlyArray<[number, number]> = [
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
  ];

  const contour: Array<[number, number]> = [[startX, startY]];
  let cx = startX;
  let cy = startY;
  let backtrackDir = 0; // entered from West
  const maxSteps = width * height;

  for (let step = 0; step < maxSteps; step++) {
    let found = false;
    for (let i = 0; i < 8; i++) {
      const d = (backtrackDir + i) % 8;
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (
        nx >= 0 &&
        nx < width &&
        ny >= 0 &&
        ny < height &&
        binary[ny * width + nx] === 1
      ) {
        cx = nx;
        cy = ny;
        backtrackDir = (d + 5) % 8;
        if (cx === startX && cy === startY) {
          return contour;
        }
        contour.push([cx, cy]);
        found = true;
        break;
      }
    }
    if (!found) break;
  }

  return contour;
}

/**
 * Generates and downloads a true-scale millimeter SVG cut contour (`<path>`)
 * ready for cutting plotters (Silhouette Cameo, Cricut, Roland).
 */
export async function exportCutContourSvg(
  src: string,
  widthCm: number,
  heightCm: number,
  borderMm: number,
  designName: string,
): Promise<void> {
  const img = await loadImage(src);

  const widthMm = widthCm * 10;
  const heightMm = heightCm * 10;
  const totalWidthMm = roundTwo(widthMm + borderMm * 2);
  const totalHeightMm = roundTwo(heightMm + borderMm * 2);

  // Work at ~4 px/mm (clamped to 900px max) for smooth, fast plotter contour tracing
  const maxSide = 900;
  const pxPerMm = Math.min(
    4,
    maxSide / Math.max(1, totalWidthMm, totalHeightMm),
  );
  const workW = Math.max(32, Math.ceil(totalWidthMm * pxPerMm));
  const workH = Math.max(32, Math.ceil(totalHeightMm * pxPerMm));
  const padPx = Math.ceil(borderMm * pxPerMm) + 2;

  const canvas = document.createElement('canvas');
  canvas.width = workW + 4;
  canvas.height = workH + 4;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo trazar el contorno SVG.');
  }

  ctx.drawImage(
    img,
    padPx,
    padPx,
    Math.max(1, Math.round(widthMm * pxPerMm)),
    Math.max(1, Math.round(heightMm * pxPerMm)),
  );

  const cw = canvas.width;
  const ch = canvas.height;
  const data = ctx.getImageData(0, 0, cw, ch).data;

  const mask = new Uint8Array(cw * ch);
  for (let i = 0; i < mask.length; i++) {
    if (data[i * 4 + 3] > 10) mask[i] = 1;
  }

  const radiusPx = Math.max(0, borderMm * pxPerMm);
  const dilated = new Uint8Array(cw * ch);

  if (radiusPx > 0.5) {
    const sqDist = computeSquaredDistanceField(mask, cw, ch);
    const maxSq = radiusPx * radiusPx;
    for (let i = 0; i < mask.length; i++) {
      if (sqDist[i] <= maxSq) dilated[i] = 1;
    }
  } else {
    dilated.set(mask);
  }

  canvas.width = 0;
  canvas.height = 0;

  const rawPoints = traceOuterContour(dilated, cw, ch);
  if (rawPoints.length < 3) {
    throw new Error('No se detectó una silueta válida para generar el SVG.');
  }

  const simplified = simplifyPolyline(rawPoints, 1.1);

  const mmPoints = simplified.map(([px, py]) => [
    roundTwo(Math.max(0, (px - 2) / pxPerMm)),
    roundTwo(Math.max(0, (py - 2) / pxPerMm)),
  ]);

  const pathData =
    mmPoints
      .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`)
      .join(' ') + ' Z';

  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidthMm}mm" height="${totalHeightMm}mm" viewBox="0 0 ${totalWidthMm} ${totalHeightMm}">
  <title>${designName} - CutContour (${borderMm}mm)</title>
  <path id="CutContour" d="${pathData}" fill="none" stroke="#ff0000" stroke-width="0.2" stroke-linejoin="round" stroke-linecap="round" />
</svg>`;

  const svgBlob = new Blob([svgContent], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(svgBlob);
  const safeName =
    designName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'sticker';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName}-corte-${borderMm}mm.svg`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
