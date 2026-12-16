import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

// `npm run build`          → dist/              (standalone, any static host)
// `npm run build:toolhub`  → ../tools/hishab/   (when this folder lives at toolhub/hishab/)
export default defineConfig(({ mode }) => {
  const toolhub = mode === 'toolhub';
  return {
    // Relative base: served from <site>/tools/hishab/ on GitHub Pages.
    base: './',
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    build: {
      outDir: toolhub ? '../tools/hishab' : 'dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          // GitHub Pages runs Jekyll, which silently drops files whose names start with "_".
          entryFileNames: 'assets/app-[hash].js',
          chunkFileNames: 'assets/chunk-[name]-[hash].js',
          assetFileNames: 'assets/asset-[name]-[hash][extname]',
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'privacy.html'],
        manifest: {
          name: 'Hishab — Finance Tracker',
          short_name: 'Hishab',
          description: 'Expenses, income, accounts, loans and investments — synced to your own Google Sheet.',
          theme_color: '#0f172a',
          background_color: '#0b1120',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/privacy\.html$/],
          // Toolhub's Hishab settings live outside this folder; keep them for offline starts.
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.endsWith('/js/hishab-config.js'),
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'hishab-config' },
            },
          ],
        },
      }),
    ],
    server: { port: 5173 },
  };
});
