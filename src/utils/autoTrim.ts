export const DEFAULT_ALPHA_THRESHOLD = 10;

export interface CropBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AutoTrimResult {
  blob: Blob;
  width: number;
  height: number;
  cropBounds: CropBounds;
  originalWidth: number;
  originalHeight: number;
}

/**
 * Draws an ImageBitmap or Blob onto an OffscreenCanvas, finds the tightest
 * bounding box containing pixels with alpha > alphaThreshold (default 10),
 * crops out surrounding transparent padding, and returns a PNG Blob with
 * its exact trimmed dimensions.
 */
export async function autoTrim(
  input: ImageBitmap | Blob,
  alphaThreshold: number = DEFAULT_ALPHA_THRESHOLD,
): Promise<AutoTrimResult> {
  const shouldCloseBitmap = input instanceof Blob;
  const bitmap = input instanceof Blob ? await createImageBitmap(input) : input;

  try {
    const { width, height } = bitmap;

    if (width <= 0 || height <= 0) {
      throw new Error('La imagen proporcionada tiene dimensiones inválidas.');
    }

    const sourceCanvas = new OffscreenCanvas(width, height);
    const sourceCtx = sourceCanvas.getContext('2d', {
      willReadFrequently: true,
    });

    if (!sourceCtx) {
      throw new Error('No se pudo inicializar el contexto 2D de OffscreenCanvas.');
    }

    sourceCtx.drawImage(bitmap, 0, 0);
    const { data } = sourceCtx.getImageData(0, 0, width, height);

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        const alpha = data[rowOffset + x * 4 + 3];
        if (alpha > alphaThreshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    // Fully transparent image fallback: return original dimensions without failing.
    if (maxX < minX || maxY < minY) {
      const blob = await sourceCanvas.convertToBlob({ type: 'image/png' });
      return {
        blob,
        width,
        height,
        cropBounds: { x: 0, y: 0, width, height },
        originalWidth: width,
        originalHeight: height,
      };
    }

    const cropWidth = maxX - minX + 1;
    const cropHeight = maxY - minY + 1;

    // Avoid allocating a second canvas when no padding needs to be removed.
    if (minX === 0 && minY === 0 && cropWidth === width && cropHeight === height) {
      const blob = await sourceCanvas.convertToBlob({ type: 'image/png' });
      return {
        blob,
        width,
        height,
        cropBounds: { x: 0, y: 0, width, height },
        originalWidth: width,
        originalHeight: height,
      };
    }

    const trimmedCanvas = new OffscreenCanvas(cropWidth, cropHeight);
    const trimmedCtx = trimmedCanvas.getContext('2d');

    if (!trimmedCtx) {
      throw new Error('No se pudo crear el contexto 2D para el recorte final.');
    }

    trimmedCtx.drawImage(
      sourceCanvas,
      minX,
      minY,
      cropWidth,
      cropHeight,
      0,
      0,
      cropWidth,
      cropHeight,
    );

    const blob = await trimmedCanvas.convertToBlob({ type: 'image/png' });

    return {
      blob,
      width: cropWidth,
      height: cropHeight,
      cropBounds: {
        x: minX,
        y: minY,
        width: cropWidth,
        height: cropHeight,
      },
      originalWidth: width,
      originalHeight: height,
    };
  } finally {
    if (shouldCloseBitmap) {
      bitmap.close();
    }
  }
}
