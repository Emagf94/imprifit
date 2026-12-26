import {
  AutoModel,
  AutoProcessor,
  RawImage,
  env,
  type PreTrainedModel,
  type Processor,
} from '@huggingface/transformers';
import {
  BG_REMOVAL_MODELS,
  type BgRemovalExecutionBackend,
  type BgRemovalModelKey,
} from '../store/useSheetStore';
import { autoTrim, type CropBounds } from './autoTrim';

// Use remote Hugging Face Hub + browser CacheStorage (plus Workbox CacheFirst)
env.allowLocalModels = false;
env.useBrowserCache = true;

const LOW_MEM_FALLBACK_MODEL_ID = 'briaai/RMBG-1.4';

export type BiRefNetPhase = 'downloading' | 'processing';

export interface BiRefNetCutoutResult {
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  cropBounds: CropBounds;
  backend: BgRemovalExecutionBackend;
}

interface ProgressCallbackInfo {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

type LoadedModelTag = BgRemovalModelKey | 'rmbg-fallback';

let currentModelKey: LoadedModelTag | null = null;
let currentModel: PreTrainedModel | null = null;
let currentProcessor: Processor | null = null;
let currentBackend: BgRemovalExecutionBackend | null = null;
let cachedWebGpuSupport: boolean | null = null;
let webGpuFailedAtRuntime = false;
let wasmBiRefNetOom = false;

/**
 * BiRefNet ONNX shaders require at least 17 storage buffers per shader stage.
 * GPUs capped at 8 or 16 (common on Windows D3D12) will fail at OrtRun().
 */
const MIN_BIREFNET_STORAGE_BUFFERS = 18;

/**
 * Probes whether the current browser/device has a WebGPU adapter capable of
 * running BiRefNet ONNX shaders (requires >= 18 storage buffers per stage).
 */
export async function detectWebGpuSupport(): Promise<boolean> {
  if (webGpuFailedAtRuntime) return false;
  if (cachedWebGpuSupport !== null) return cachedWebGpuSupport;
  if (typeof navigator === 'undefined') {
    cachedWebGpuSupport = false;
    return false;
  }

  const gpuNav = navigator as Navigator & {
    gpu?: {
      requestAdapter: () => Promise<{
        limits?: { maxStorageBuffersPerShaderStage?: number };
      } | null>;
    };
  };

  if (!gpuNav.gpu || typeof gpuNav.gpu.requestAdapter !== 'function') {
    cachedWebGpuSupport = false;
    return false;
  }

  try {
    const adapter = await gpuNav.gpu.requestAdapter();
    if (!adapter) {
      cachedWebGpuSupport = false;
      return false;
    }

    const maxBuffers = adapter.limits?.maxStorageBuffersPerShaderStage ?? 0;
    cachedWebGpuSupport = maxBuffers >= MIN_BIREFNET_STORAGE_BUFFERS;
    return cachedWebGpuSupport;
  } catch {
    cachedWebGpuSupport = false;
    return false;
  }
}

/**
 * Releases any previously loaded BiRefNet ONNX model from RAM/VRAM.
 */
export async function disposeCurrentBiRefNetModel(): Promise<void> {
  if (currentModel) {
    try {
      await currentModel.dispose();
    } catch {
      // Ignore disposal errors on already-released sessions
    }
  }
  currentModel = null;
  currentProcessor = null;
  currentModelKey = null;
  currentBackend = null;
}

function createDownloadProgressTracker(
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
) {
  const fileTotals = new Map<string, { loaded: number; total: number }>();

  return (info: ProgressCallbackInfo) => {
    if (info.status === 'progress' && info.file) {
      if (
        typeof info.loaded === 'number' &&
        typeof info.total === 'number' &&
        info.total > 0
      ) {
        fileTotals.set(info.file, { loaded: info.loaded, total: info.total });
        let sumLoaded = 0;
        let sumTotal = 0;
        for (const entry of fileTotals.values()) {
          sumLoaded += entry.loaded;
          sumTotal += entry.total;
        }
        const pct = sumTotal > 0 ? Math.round((sumLoaded / sumTotal) * 100) : 0;
        onProgress?.(Math.max(1, Math.min(99, pct)), 'downloading');
      } else if (typeof info.progress === 'number') {
        onProgress?.(
          Math.max(1, Math.min(99, Math.round(info.progress))),
          'downloading',
        );
      }
    } else if (info.status === 'initiate' && info.file?.endsWith('.onnx')) {
      onProgress?.(2, 'downloading');
    }
  };
}

/**
 * Loads the ultra-lightweight 42 MB q8 studio matting model (briaai/RMBG-1.4)
 * when a CPU/WASM32 device exceeds its 2 GB linear memory ceiling with BiRefNet.
 */
async function loadRmbgFallbackModel(
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
  onBackendDetected?: (backend: BgRemovalExecutionBackend) => void,
): Promise<{
  model: PreTrainedModel;
  processor: Processor;
  backend: BgRemovalExecutionBackend;
}> {
  if (
    currentModel &&
    currentProcessor &&
    currentModelKey === 'rmbg-fallback' &&
    currentBackend
  ) {
    onBackendDetected?.(currentBackend);
    return {
      model: currentModel,
      processor: currentProcessor,
      backend: currentBackend,
    };
  }

  if (currentModel) {
    await disposeCurrentBiRefNetModel();
  }

  const progressCallback = createDownloadProgressTracker(onProgress);
  onBackendDetected?.('wasm');

  const loadedModel = await AutoModel.from_pretrained(
    LOW_MEM_FALLBACK_MODEL_ID,
    {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: progressCallback,
      session_options: {
        enableCpuMemArena: false,
        enableMemPattern: false,
        executionMode: 'sequential',
      },
    },
  );

  const loadedProcessor = await AutoProcessor.from_pretrained(
    LOW_MEM_FALLBACK_MODEL_ID,
    { progress_callback: progressCallback },
  );

  currentModel = loadedModel;
  currentProcessor = loadedProcessor;
  currentModelKey = 'rmbg-fallback';
  currentBackend = 'wasm';
  onBackendDetected?.('wasm');

  return {
    model: loadedModel,
    processor: loadedProcessor,
    backend: 'wasm',
  };
}

async function loadBiRefNetModel(
  modelKey: BgRemovalModelKey,
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
  onBackendDetected?: (backend: BgRemovalExecutionBackend) => void,
): Promise<{
  model: PreTrainedModel;
  processor: Processor;
  backend: BgRemovalExecutionBackend;
  isRmbgFallback: boolean;
}> {
  const hasWebGpu = await detectWebGpuSupport();

  // If this CPU/WASM32 device previously hit std::bad_alloc with BiRefNet, go straight to RMBG-1.4 q8.
  if (!hasWebGpu && wasmBiRefNetOom) {
    const rmbg = await loadRmbgFallbackModel(onProgress, onBackendDetected);
    return { ...rmbg, isRmbgFallback: true };
  }

  if (
    currentModel &&
    currentProcessor &&
    currentModelKey === modelKey &&
    currentBackend
  ) {
    onBackendDetected?.(currentBackend);
    return {
      model: currentModel,
      processor: currentProcessor,
      backend: currentBackend,
      isRmbgFallback: false,
    };
  }

  // Explicitly dispose previous model when switching between 'lite' and 'full'
  if (currentModel && currentModelKey !== modelKey) {
    await disposeCurrentBiRefNetModel();
  }

  const spec = BG_REMOVAL_MODELS[modelKey];
  const progressCallback = createDownloadProgressTracker(onProgress);

  // Attempt WebGPU fp16 first when available, then low-memory WASM fp16, then WASM fp32.
  const attempts: Array<{
    device: BgRemovalExecutionBackend;
    dtype: 'fp16' | 'fp32';
  }> = hasWebGpu
    ? [
        { device: 'webgpu', dtype: 'fp16' },
        { device: 'wasm', dtype: 'fp16' },
        { device: 'wasm', dtype: 'fp32' },
      ]
    : [
        { device: 'wasm', dtype: 'fp16' },
        { device: 'wasm', dtype: 'fp32' },
      ];

  let loadedModel: PreTrainedModel | null = null;
  let chosenBackend: BgRemovalExecutionBackend = hasWebGpu ? 'webgpu' : 'wasm';
  let lastError: unknown = null;

  for (const attempt of attempts) {
    try {
      onBackendDetected?.(attempt.device);
      loadedModel = await AutoModel.from_pretrained(spec.modelId, {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: progressCallback,
        ...(attempt.device === 'wasm'
          ? {
              session_options: {
                enableCpuMemArena: false,
                enableMemPattern: false,
                executionMode: 'sequential',
              },
            }
          : {}),
      });
      chosenBackend = attempt.device;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!loadedModel) {
    // If BiRefNet couldn't even load into WASM32 memory, fall back cleanly to 42 MB RMBG-1.4 q8.
    const msg = lastError instanceof Error ? lastError.message : String(lastError);
    if (/bad_alloc|out of memory|oom|allocation|memory/i.test(msg)) {
      wasmBiRefNetOom = true;
      const rmbg = await loadRmbgFallbackModel(onProgress, onBackendDetected);
      return { ...rmbg, isRmbgFallback: true };
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(
          `No se pudo cargar el modelo ${spec.shortLabel}. Verifica tu conexión o memoria disponible.`,
        );
  }

  const loadedProcessor = await AutoProcessor.from_pretrained(spec.modelId, {
    progress_callback: progressCallback,
  });

  currentModel = loadedModel;
  currentProcessor = loadedProcessor;
  currentModelKey = modelKey;
  currentBackend = chosenBackend;
  onBackendDetected?.(chosenBackend);

  return {
    model: loadedModel,
    processor: loadedProcessor,
    backend: chosenBackend,
    isRmbgFallback: false,
  };
}

/**
 * Preloads the requested BiRefNet model into browser CacheStorage for offline use.
 */
export async function preloadBiRefNetModel(
  modelKey: BgRemovalModelKey,
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
  onBackendDetected?: (backend: BgRemovalExecutionBackend) => void,
): Promise<BgRemovalExecutionBackend> {
  const { backend } = await loadBiRefNetModel(
    modelKey,
    onProgress,
    onBackendDetected,
  );
  return backend;
}

/**
 * Applies a single-channel uint8 alpha matte onto the original image at its
 * full native resolution using smooth high-quality scaling in OffscreenCanvas
 * (or HTMLCanvasElement fallback), preserving 100% of original RGB sharpness.
 */
async function compositeMaskAtNativeResolution(
  imageBlob: Blob,
  maskData: Uint8Array | Uint8ClampedArray,
  maskWidth: number,
  maskHeight: number,
): Promise<Blob> {
  const bitmap = await createImageBitmap(imageBlob);
  try {
    const nativeW = bitmap.width;
    const nativeH = bitmap.height;

    const createCanvas = (w: number, h: number) => {
      if (typeof OffscreenCanvas !== 'undefined') {
        const c = new OffscreenCanvas(w, h);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (ctx) return { canvas: c, ctx, isOffscreen: true as const };
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('No se pudo crear el contexto 2D para aplicar la máscara.');
      }
      return { canvas: c, ctx, isOffscreen: false as const };
    };

    // 1. Paint raw 1024x1024 alpha mask into a small canvas
    const smallMask = createCanvas(maskWidth, maskHeight);
    const smallImgData = smallMask.ctx.createImageData(maskWidth, maskHeight);
    const dst = smallImgData.data;
    for (let i = 0, p = 0; i < maskData.length; i++, p += 4) {
      dst[p] = 255;
      dst[p + 1] = 255;
      dst[p + 2] = 255;
      dst[p + 3] = maskData[i];
    }
    smallMask.ctx.putImageData(smallImgData, 0, 0);

    // 2. Draw original full-resolution image and clip with smoothly scaled alpha mask
    const out = createCanvas(nativeW, nativeH);
    out.ctx.imageSmoothingEnabled = true;
    out.ctx.imageSmoothingQuality = 'high';
    out.ctx.drawImage(bitmap, 0, 0, nativeW, nativeH);

    out.ctx.globalCompositeOperation = 'destination-in';
    out.ctx.imageSmoothingEnabled = true;
    out.ctx.imageSmoothingQuality = 'high';
    out.ctx.drawImage(smallMask.canvas, 0, 0, nativeW, nativeH);
    out.ctx.globalCompositeOperation = 'source-over';

    if (out.isOffscreen) {
      return await out.canvas.convertToBlob({ type: 'image/png' });
    }
    return await new Promise<Blob>((resolve, reject) => {
      out.canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo exportar el PNG recortado.'));
      }, 'image/png');
    });
  } finally {
    bitmap.close();
  }
}

/**
 * Executes BiRefNet background removal at full native image resolution,
 * composites the predicted alpha matte smoothly via OffscreenCanvas,
 * and trims surrounding transparent padding via autoTrim.
 */
export async function runBiRefNetCutout(
  imageBlob: Blob,
  modelKey: BgRemovalModelKey,
  onProgress?: (progress: number, phase: BiRefNetPhase) => void,
  onBackendDetected?: (backend: BgRemovalExecutionBackend) => void,
): Promise<BiRefNetCutoutResult> {
  const { model, processor, backend, isRmbgFallback } = await loadBiRefNetModel(
    modelKey,
    onProgress,
    onBackendDetected,
  );

  onProgress?.(20, 'processing');

  // Read original image for preprocessor
  const image = await RawImage.fromBlob(imageBlob);
  const { pixel_values } = await processor(image);

  onProgress?.(45, 'processing');

  type MaskTensorLike = {
    0?: {
      sigmoid: () => {
        mul: (v: number) => {
          to: (dtype: 'uint8') => {
            data: Uint8Array | Uint8ClampedArray;
            dims: number[];
          };
        };
      };
      mul: (v: number) => {
        to: (dtype: 'uint8') => {
          data: Uint8Array | Uint8ClampedArray;
          dims: number[];
        };
      };
    };
  };

  type ModelOutputs = Record<string, MaskTensorLike>;

  let activeBackend = backend;
  let usedRmbgFallback = isRmbgFallback;
  let outputs: ModelOutputs;

  const runRmbgSafeFallback = async (): Promise<ModelOutputs> => {
    wasmBiRefNetOom = true;
    await disposeCurrentBiRefNetModel();
    onProgress?.(10, 'downloading');
    const rmbg = await loadRmbgFallbackModel(onProgress, onBackendDetected);
    activeBackend = rmbg.backend;
    usedRmbgFallback = true;
    const rmbgInputs = await rmbg.processor(image);
    onProgress?.(60, 'processing');
    return (await rmbg.model({ input: rmbgInputs.pixel_values })) as ModelOutputs;
  };

  try {
    outputs = (
      usedRmbgFallback
        ? await model({ input: pixel_values })
        : await model({ input_image: pixel_values })
    ) as ModelOutputs;
  } catch (inferenceErr) {
    const errMsg =
      inferenceErr instanceof Error
        ? inferenceErr.message
        : String(inferenceErr);

    if (activeBackend === 'webgpu') {
      webGpuFailedAtRuntime = true;
      cachedWebGpuSupport = false;
      await disposeCurrentBiRefNetModel();
      onBackendDetected?.('wasm');
      onProgress?.(30, 'processing');

      try {
        const wasmLoaded = await loadBiRefNetModel(
          modelKey,
          onProgress,
          onBackendDetected,
        );
        activeBackend = wasmLoaded.backend;
        usedRmbgFallback = wasmLoaded.isRmbgFallback;
        const wasmInputs = await wasmLoaded.processor(image);
        onProgress?.(55, 'processing');
        outputs = (
          usedRmbgFallback
            ? await wasmLoaded.model({ input: wasmInputs.pixel_values })
            : await wasmLoaded.model({ input_image: wasmInputs.pixel_values })
        ) as ModelOutputs;
      } catch (wasmErr) {
        const wasmMsg =
          wasmErr instanceof Error ? wasmErr.message : String(wasmErr);
        if (
          !usedRmbgFallback &&
          /bad_alloc|out of memory|oom|allocation|memory/i.test(wasmMsg)
        ) {
          outputs = await runRmbgSafeFallback();
        } else {
          throw wasmErr;
        }
      }
    } else if (
      !usedRmbgFallback &&
      /bad_alloc|out of memory|oom|allocation|memory/i.test(errMsg)
    ) {
      // WASM32 hit its 2 GB heap limit running BiRefNet -> seamlessly switch to 42 MB RMBG-1.4 q8
      outputs = await runRmbgSafeFallback();
    } else {
      throw inferenceErr;
    }
  }

  onProgress?.(78, 'processing');

  const outputTensor = usedRmbgFallback
    ? (outputs.output ?? Object.values(outputs)[0])
    : (outputs.output_image ?? Object.values(outputs)[0]);
  if (!outputTensor || !outputTensor[0]) {
    throw new Error('El modelo IA no devolvió una máscara de segmentación válida.');
  }

  // RMBG-1.4 outputs [0, 1] probabilities directly; BiRefNet outputs logits requiring sigmoid().
  const maskTensor = usedRmbgFallback
    ? outputTensor[0].mul(255).to('uint8')
    : outputTensor[0].sigmoid().mul(255).to('uint8');
  const dims = maskTensor.dims;
  const maskHeight = dims[dims.length - 2] ?? 1024;
  const maskWidth = dims[dims.length - 1] ?? 1024;

  onProgress?.(88, 'processing');

  // Smoothly upscale mask and composite onto original image at full native resolution
  const maskedBlob = await compositeMaskAtNativeResolution(
    imageBlob,
    maskTensor.data,
    maskWidth,
    maskHeight,
  );

  onProgress?.(94, 'processing');

  const trimmed = await autoTrim(maskedBlob);

  onProgress?.(100, 'processing');

  return {
    blob: trimmed.blob,
    width: trimmed.width,
    height: trimmed.height,
    originalWidth: trimmed.originalWidth,
    originalHeight: trimmed.originalHeight,
    cropBounds: trimmed.cropBounds,
    backend: activeBackend,
  };
}

export function formatBiRefNetError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Error desconocido al recortar el fondo con BiRefNet.';

  if (
    typeof navigator !== 'undefined' &&
    navigator.onLine === false &&
    /fetch|network|download|huggingface|onnx|load/i.test(raw)
  ) {
    return 'Sin conexión a internet para descargar el modelo BiRefNet por primera vez. Conéctate una vez para guardarlo en tu equipo y luego funcionará 100% offline.';
  }

  if (/out of memory|oom|allocation|memory/i.test(raw)) {
    return 'Memoria insuficiente para BiRefNet Full en este equipo. Cambia a "Estándar / Rápido (BiRefNet-lite)" e inténtalo de nuevo.';
  }

  if (/failed to fetch|networkerror|load failed|abort/i.test(raw)) {
    return 'No se pudo descargar el modelo BiRefNet por una interrupción de red. Verifica tu conexión e inténtalo nuevamente.';
  }

  return raw;
}
