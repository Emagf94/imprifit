import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Embedder-Policy': 'unsafe-none',
};

const aiModelsDevProxy = {
  '/ai-models': {
    target: 'https://staticimgly.com',
    changeOrigin: true,
    rewrite: (path: string) =>
      path.replace(/^\/ai-models/, '/@imgly/background-removal-data/1.7.0/dist'),
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        type: 'module',
      },
      includeAssets: [
        'logo-imprifit.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'apple-touch-icon.png',
      ],
      manifest: {
        id: '/',
        name: 'ImpriFit - Armado de Pliegos',
        short_name: 'ImpriFit',
        description:
          'Armado inteligente de pliegos (gang sheet builder) 100% local con IA de recorte de fondo',
        lang: 'es',
        display: 'standalone',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2}'],
        navigateFallbackDenylist: [/^\/ai-models\//],
        runtimeCaching: [
          {
            // Cache BiRefNet-lite & BiRefNet Full (.onnx, .json) from Hugging Face Hub & LFS CDNs
            urlPattern:
              /^https:\/\/(?:(?:[^/]+\.)?huggingface\.co|cdn-lfs(?:-[a-z0-9-]+)?\.hf\.co)\/.*(?:\.(?:onnx|json)|\/resolve\/)/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'imprifit-birefnet-models',
              expiration: {
                maxEntries: 256,
                maxAgeSeconds: ONE_YEAR_IN_SECONDS,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Let resilientAiFetch.ts own verified CacheStorage, retries & fallback
            urlPattern: /^\/ai-models\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/(?:[^/]+\.)?staticimgly\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /\.(?:onnx|wasm)(?:\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pliegolocal-ai-binaries',
              expiration: {
                maxEntries: 128,
                maxAgeSeconds: ONE_YEAR_IN_SECONDS,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /(?:model\.json|\.bin)(?:\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'imprifit-upscaler-weights',
              expiration: {
                maxEntries: 128,
                maxAgeSeconds: ONE_YEAR_IN_SECONDS,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
        ],
      },
    }),
  ],
  worker: {
    format: 'es',
  },
  build: {
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-tfjs',
              test: /node_modules[\\/](@tensorflow|upscaler|@upscalerjs)[\\/]/,
            },
            {
              name: 'vendor-konva',
              test: /node_modules[\\/](konva|react-konva)[\\/]/,
            },
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'vendor-firebase-firestore',
              test: /node_modules[\\/]@firebase[\\/]firestore[\\/]/,
            },
            {
              name: 'vendor-firebase-core',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
            },
            {
              name: 'vendor-libs',
              test: /node_modules[\\/](dexie|zustand|maxrects-packer|lucide-react)[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    headers: crossOriginIsolationHeaders,
    proxy: aiModelsDevProxy,
  },
  preview: {
    headers: crossOriginIsolationHeaders,
    proxy: aiModelsDevProxy,
  },
});
