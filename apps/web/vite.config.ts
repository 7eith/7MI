import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createLogger, defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Pendant le démarrage/compilation du Core, l'app affiche un écran de
// chargement et réessaie : on n'inonde pas le terminal des erreurs proxy
// ECONNREFUSED attendues (les autres erreurs restent journalisées).
const logger = createLogger();
const logError = logger.error.bind(logger);
logger.error = (message, options) => {
  if (message.includes('http proxy error') && message.includes('ECONNREFUSED')) return;
  logError(message, options);
};

// Le thème Pioneer pèse plus lourd que l'app : il n'est ni préchargé ni mis en
// précache, seulement gardé en cache chez ceux qui l'activent.
const PIONEER_ASSETS = [
  '**/assets/pioneerVFD-*',
  '**/assets/PioneerShell-*',
  '**/assets/{vt323,share-tech-mono,iceland,silkscreen,barlow-condensed}-*',
];

export default defineConfig({
  customLogger: logger,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: '7MI — Music',
        short_name: '7MI',
        description: 'Personal music client for Navidrome',
        theme_color: '#090b0d',
        background_color: '#090b0d',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: PIONEER_ASSETS,
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern:
              /\/assets\/(pioneerVFD|PioneerShell|vt323|share-tech-mono|iceland|silkscreen|barlow-condensed)-/,
            handler: 'CacheFirst',
            options: {
              cacheName: '7mi-pioneer-theme',
              expiration: { maxEntries: 40, maxAgeSeconds: 90 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/api\/(requests\/)?cover\//,
            handler: 'CacheFirst',
            options: {
              cacheName: '7mi-artwork',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/api\/lyrics\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: '7mi-lyrics',
              expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/oel\/clips\//,
            handler: 'CacheFirst',
            options: {
              cacheName: '7mi-oel-clips',
              expiration: { maxEntries: 20, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/api\/stream\//,
            handler: 'CacheFirst',
            options: {
              cacheName: '7mi-audio',
              rangeRequests: true,
              expiration: { maxEntries: 12, maxAgeSeconds: 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200, 206] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: false,
      },
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '0.0.0.0',
  },
});
