import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

/** The Android app has no use for Google's web sign-in script or Toolhub's config file (see .env.android). */
function stripWebOnly(): Plugin {
  return {
    name: 'fairshare-strip-web-only',
    transformIndexHtml: (html) => html.replace(/^\s*<script[^>]*\bdata-web-only\b[^>]*><\/script>\s*$/gm, ''),
  };
}

// `vite build` makes the website (committed to toolhub/tools/fairshare for GitHub Pages);
// `vite build --mode android` makes the Android app's copy (frontend/dist-android, packed by Capacitor).
export default defineConfig(({ mode }) => {
  const android = mode === 'android';
  return {
    // Relative base: the build is served from <site>/tools/fairshare/ on GitHub Pages, and from the app's files on Android.
    base: './',
    resolve: {
      alias: { '@shared': fileURLToPath(new URL('../shared', import.meta.url)) },
    },
    server: { port: 5173, fs: { allow: ['..'] } },
    build: {
      // Toolhub is deployed straight from the branch (no CI build), so the website build is committed.
      outDir: android ? 'dist-android' : '../../tools/fairshare',
      emptyOutDir: true,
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
      // The app's files are on the phone already, so it needs no service worker.
      android
        ? stripWebOnly()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg'],
            workbox: {
              // The app works offline: keep its fonts too, and Toolhub's FairShare settings (outside this folder).
              globPatterns: ['**/*.{js,css,html,svg,woff2}'],
              runtimeCaching: [
                {
                  urlPattern: ({ url }) => url.pathname.endsWith('/js/fairshare-config.js'),
                  handler: 'StaleWhileRevalidate',
                  options: { cacheName: 'fairshare-config' },
                },
              ],
            },
            manifest: {
              name: 'FairShare',
              short_name: 'FairShare',
              description: 'Split shared expenses with friends — free.',
              theme_color: '#059669',
              background_color: '#ffffff',
              display: 'standalone',
              start_url: './',
              scope: './',
              icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
            },
          }),
    ],
  };
});
