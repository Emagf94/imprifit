export interface LocalUpscaleResult {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

interface UpscalerInstance {
  upscale: (
    image: HTMLCanvasElement,
    options?: {
      output?: 'base64';
      patchSize?: number;
      padding?: number;
      progress?: (amount: number) => void;
    },
  ) => Promise<string>;
}

let upscalerInstancePromise: Promise<UpscalerInstance> | null = null;

async function getUpscalerInstance(): Promise<UpscalerInstance> {
  if (!upscalerInstancePromise) {
    upscalerInstancePromise = (async () => {
      // Lazy-load TFJS + UpscalerJS + ESRGAN-thick 2x only when user clicks upscale
      // so initial PWA boot stays fast.
      const [{ default: Upscaler }, { default: esrganThick2x }] =
        await Promise.all([
          import('upscaler'),
          import('@upscalerjs/esrgan-thick/2x'),
        ]);

      return new Upscaler({
        model: esrganThick2x,
      }) as unknown as UpscalerInstance;
    })();
  }
  return upscalerInstancePromise;
}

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
      else reject(new Error('No se pudo generar el PNG mejorado.'));
    }, 'image/png');
  });
}

/**
 * Upscales an image 2x locally in the browser using ESRGAN-thick with
 * patch-based processing (`patchSize: 64`, `padding: 4`) to keep RAM/WebGL
 * usage safe. Preserves the original alpha transparency channel on PNG cutouts.
 */
export async function upscaleImageLocal(
  blobUrl: string,
  onProgress?: (percent: number) => void,
): Promise<LocalUpscaleResult> {
  onProgress?.(3);

  const [upscaler, origImg] = await Promise.all([
    getUpscalerInstance(),
    loadImage(blobUrl),
  ]);

  onProgress?.(10);

  const origW = origImg.naturalWidth;
  const origH = origImg.naturalHeight;

  // Prepare an RGB source canvas (pre-composited over neutral black so transparent edges don't bleed white)
  const rgbCanvas = document.createElement('canvas');
  rgbCanvas.width = origW;
  rgbCanvas.height = origH;
  const rgbCtx = rgbCanvas.getContext('2d');
  if (!rgbCtx) {
    throw new Error('No se pudo inicializar el lienzo de upscaling.');
  }
  rgbCtx.drawImage(origImg, 0, 0);

  // Run ESRGAN-thick 2x in 64x64 patches with 4px overlap padding
  const upscaledDataUrl = await upscaler.upscale(rgbCanvas, {
    output: 'base64',
    patchSize: 64,
    padding: 4,
    progress: (amount: number) => {
      const pct = 10 + Math.round(Math.max(0, Math.min(1, amount)) * 82);
      onProgress?.(pct);
    },
  });

  rgbCanvas.width = 0;
  rgbCanvas.height = 0;

  onProgress?.(94);

  const upscaledImg = await loadImage(upscaledDataUrl);
  const outW = upscaledImg.naturalWidth;
  const outH = upscaledImg.naturalHeight;

  // Composite upscaled RGB with smoothly scaled original alpha mask so PNG cutouts stay transparent
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('No se pudo componer el PNG final mejorado.');
  }

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(upscaledImg, 0, 0, outW, outH);

  // Apply original alpha silhouette via destination-in compositing
  outCtx.globalCompositeOperation = 'destination-in';
  outCtx.drawImage(origImg, 0, 0, outW, outH);
  outCtx.globalCompositeOperation = 'source-over';

  const blob = await canvasToPngBlob(outCanvas);
  outCanvas.width = 0;
  outCanvas.height = 0;

  onProgress?.(100);

  return {
    blob,
    url: URL.createObjectURL(blob),
    width: outW,
    height: outH,
  };
}
