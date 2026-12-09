import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

/** Base path of the deployment, e.g. "/CuppaScore/" on GitHub Pages; "/" locally (README §14.3). */
function basePath(): string {
  const raw = process.env.BASE_PATH?.trim() || '/';
  const withLead = raw.startsWith('/') ? raw : `/${raw}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

const base = basePath();

export default defineConfig({
  base,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'CupLog',
        short_name: 'CupLog',
        description: 'Rate coffees and see at the shelf what to buy again and what to avoid.',
        // the bare base URL: a query or hash here (or left in Safari's address bar when adding the
        // icon) can make iOS install a plain bookmark that opens with Safari's controls
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1e1410',
        theme_color: '#1e1410',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Library', url: `${base}#/library`, icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Add a coffee', url: `${base}#/products/new`, icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // region catalogs (catalog/*.csv, F4) are precached so they load offline after the first visit
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,csv}'],
        navigateFallback: `${base}index.html`,
        runtimeCaching: [
          // the barcode reader's wasm (~1 MB, only when there's no native BarcodeDetector): cached on first scan;
          // file names are content-hashed, so cache-first is safe
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'wasm', expiration: { maxEntries: 4 } },
          },
        ],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION ?? 'dev'),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
});
