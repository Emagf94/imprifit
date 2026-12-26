/**
 * Bulletproof fetch layer for @imgly/background-removal ONNX/WASM model assets.
 *
 * Solves every common cause of "Failed to fetch" on client devices:
 * 1. Uses a same-origin Netlify proxy (`/ai-models/`) first so corporate
 *    firewalls, antivirus web shields, adblockers, and strict CORS/tracking
 *    protection never block third-party `staticimgly.com` requests.
 * 2. Automatically falls back to `https://staticimgly.com/...` if the proxy
 *    is unavailable (e.g., custom hosting or local preview without proxy).
 * 3. Limits concurrent 4 MB chunk downloads (max 3 at a time) instead of
 *    blasting 22+ parallel sockets simultaneously.
 * 4. Reads full ArrayBuffer inside the retry loop (catching mid-stream TCP
 *    resets), verifies exact Content-Length & non-HTML response, and retries
 *    up to 4 times with exponential backoff.
 * 5. Persists verified chunks in CacheStorage (`imprifit-ai-models-v2`) under
 *    a canonical key so every subsequent run works 100% offline.
 */

export const AI_MODEL_VERSION = '1.7.0';
export const AI_MODEL_CACHE_NAME = 'imprifit-ai-models-v2';
export const DIRECT_CDN_BASE = `https://staticimgly.com/@imgly/background-removal-data/${AI_MODEL_VERSION}/dist/`;

const MAX_CONCURRENT_DOWNLOADS = 3;
const MAX_RETRY_ROUNDS = 4;
const PER_CHUNK_TIMEOUT_MS = 45_000;

let activeDownloads = 0;
const downloadWaiters: Array<() => void> = [];

function acquireDownloadSlot(): Promise<void> {
  if (activeDownloads < MAX_CONCURRENT_DOWNLOADS) {
    activeDownloads += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    downloadWaiters.push(() => {
      activeDownloads += 1;
      resolve();
    });
  });
}

function releaseDownloadSlot(): void {
  activeDownloads = Math.max(0, activeDownloads - 1);
  const next = downloadWaiters.shift();
  if (next) next();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getAiModelPublicPath(): string {
  if (
    typeof self !== 'undefined' &&
    self.location &&
    /^https?:$/i.test(self.location.protocol)
  ) {
    return `${self.location.origin}/ai-models/`;
  }
  return DIRECT_CDN_BASE;
}

function extractAiAssetRelativePath(urlString: string): string | null {
  try {
    const parsed = new URL(urlString, self.location?.href);
    if (parsed.pathname.startsWith('/ai-models/')) {
      return parsed.pathname.slice('/ai-models/'.length);
    }
    if (parsed.hostname.endsWith('staticimgly.com')) {
      const marker = '/dist/';
      const idx = parsed.pathname.indexOf(marker);
      if (idx !== -1) {
        return parsed.pathname.slice(idx + marker.length);
      }
    }
  } catch {
    // Not a valid URL
  }
  return null;
}

function getCanonicalCacheUrl(relativePath: string): string {
  const origin =
    typeof self !== 'undefined' &&
    self.location &&
    /^https?:$/i.test(self.location.protocol)
      ? self.location.origin
      : 'https://imprifit.local';
  return `${origin}/__imprifit_ai_cache__/${AI_MODEL_VERSION}/${relativePath}`;
}

function getCandidateUrls(relativePath: string): string[] {
  const urls: string[] = [];
  if (
    typeof self !== 'undefined' &&
    self.location &&
    /^https?:$/i.test(self.location.protocol)
  ) {
    urls.push(`${self.location.origin}/ai-models/${relativePath}`);
  }
  urls.push(`${DIRECT_CDN_BASE}${relativePath}`);
  return urls;
}

async function readFromVerifiedCache(
  cacheKey: string,
): Promise<Response | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(AI_MODEL_CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (!cached) return null;

    const contentType = (cached.headers.get('content-type') ?? '').toLowerCase();
    if (cached.status !== 200 || contentType.includes('text/html')) {
      await cache.delete(cacheKey);
      return null;
    }

    const buffer = await cached.arrayBuffer();
    if (buffer.byteLength === 0) {
      await cache.delete(cacheKey);
      return null;
    }

    const expectedLen = Number(cached.headers.get('content-length') ?? '0');
    if (expectedLen > 0 && buffer.byteLength !== expectedLen) {
      await cache.delete(cacheKey);
      return null;
    }

    return new Response(buffer, {
      status: 200,
      headers: {
        'content-type':
          cached.headers.get('content-type') ?? 'application/octet-stream',
        'content-length': String(buffer.byteLength),
      },
    });
  } catch {
    return null;
  }
}

async function writeToVerifiedCache(
  cacheKey: string,
  buffer: ArrayBuffer,
  contentType: string,
): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(AI_MODEL_CACHE_NAME);
    const toStore = new Response(buffer.slice(0), {
      status: 200,
      headers: {
        'content-type': contentType,
        'content-length': String(buffer.byteLength),
      },
    });
    await cache.put(cacheKey, toStore);
  } catch {
    // Storage quota or private browsing mode: ignore cache write error
  }
}

async function fetchAssetWithRetries(
  nativeFetch: typeof fetch,
  relativePath: string,
): Promise<Response> {
  const cacheKey = getCanonicalCacheUrl(relativePath);

  // 1. Check permanent verified CacheStorage first (instant, 100% offline).
  const cached = await readFromVerifiedCache(cacheKey);
  if (cached) {
    return cached;
  }

  // 2. Download with concurrency throttling, multi-origin fallback & retries.
  await acquireDownloadSlot();
  try {
    // Re-check cache in case a sibling call finished while we waited in queue.
    const cachedAfterWait = await readFromVerifiedCache(cacheKey);
    if (cachedAfterWait) {
      return cachedAfterWait;
    }

    const candidates = getCandidateUrls(relativePath);
    let lastError: Error = new Error(
      `No se pudo descargar el recurso IA (${relativePath}).`,
    );

    for (let round = 0; round < MAX_RETRY_ROUNDS; round++) {
      if (round > 0) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          break;
        }
        await sleep(450 * Math.pow(2, round - 1));
      }

      for (const candidateUrl of candidates) {
        const controller = new AbortController();
        const timeoutId = setTimeout(
          () => controller.abort(),
          PER_CHUNK_TIMEOUT_MS,
        );

        try {
          const isSameOrigin =
            typeof self !== 'undefined' &&
            self.location &&
            candidateUrl.startsWith(self.location.origin);

          const resp = await nativeFetch(candidateUrl, {
            method: 'GET',
            mode: isSameOrigin ? 'same-origin' : 'cors',
            credentials: 'omit',
            cache: 'no-store',
            signal: controller.signal,
          });

          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} en ${candidateUrl}`);
          }

          const contentType = (
            resp.headers.get('content-type') ?? 'application/octet-stream'
          ).toLowerCase();

          // Reject SPA index.html fallbacks (200 OK text/html) so they never break JSON/WASM.
          if (contentType.includes('text/html')) {
            throw new Error(
              `Respuesta HTML inesperada en ${candidateUrl} (fallback SPA).`,
            );
          }

          if (relativePath.endsWith('.json')) {
            const text = await resp.text();
            JSON.parse(text); // Validate JSON integrity before caching
            const encoded = new TextEncoder().encode(text);
            const buffer = encoded.buffer.slice(
              encoded.byteOffset,
              encoded.byteOffset + encoded.byteLength,
            );
            await writeToVerifiedCache(cacheKey, buffer, 'application/json');
            return new Response(buffer, {
              status: 200,
              headers: {
                'content-type': 'application/json',
                'content-length': String(buffer.byteLength),
              },
            });
          }

          // Read full binary body inside the retry loop so mid-stream disconnects retry cleanly.
          const buffer = await resp.arrayBuffer();
          if (buffer.byteLength === 0) {
            throw new Error(`Archivo vacío recibido desde ${candidateUrl}`);
          }

          const expectedLen = Number(resp.headers.get('content-length') ?? '0');
          if (expectedLen > 0 && buffer.byteLength !== expectedLen) {
            throw new Error(
              `Descarga incompleta (${buffer.byteLength}/${expectedLen} bytes)`,
            );
          }

          await writeToVerifiedCache(cacheKey, buffer, contentType);
          return new Response(buffer, {
            status: 200,
            headers: {
              'content-type': contentType,
              'content-length': String(buffer.byteLength),
            },
          });
        } catch (err) {
          lastError =
            err instanceof Error ? err : new Error(String(err));
        } finally {
          clearTimeout(timeoutId);
        }
      }
    }

    throw lastError;
  } finally {
    releaseDownloadSlot();
  }
}

let fetchPatched = false;

/**
 * Installs the resilient fetch interceptor on the current global scope
 * (Web Worker or Window). Safe to call multiple times (idempotent).
 */
export function installResilientAiFetch(): void {
  if (fetchPatched || typeof globalThis.fetch !== 'function') return;
  fetchPatched = true;

  const nativeFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const urlString =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const method = (
      init?.method ??
      (typeof input === 'object' && 'method' in input ? input.method : 'GET')
    ).toUpperCase();

    if (method === 'GET') {
      const relativePath = extractAiAssetRelativePath(urlString);
      if (relativePath) {
        return fetchAssetWithRetries(nativeFetch, relativePath);
      }
    }

    return nativeFetch(input, init);
  };
}
