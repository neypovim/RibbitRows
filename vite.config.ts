import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }

// GitHub Pages serves the app from /RibbitRows/. Set BASE_PATH=/ for a host with its own domain.
const base = process.env.BASE_PATH || '/RibbitRows/'

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        id: base,
        name: 'Ribbit Rows',
        short_name: 'Ribbit Rows',
        description: 'Track your progress on knitting and embroidery charts',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#e4f0d6',
        theme_color: '#2f6b3c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
})
