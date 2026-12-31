import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Live-Map römischer Sehenswürdigkeiten in Deutschland',
        short_name: 'Römer-Map DE',
        description:
          'Interaktive Karte mit 87 römischen Sehenswürdigkeiten, Kastellen, Thermen & Museen in Deutschland inklusive Limes-Verlauf und Routenoptimierer.',
        theme_color: '#1c1917',
        background_color: '#e9e2d3',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        lang: 'de-DE',
        icons: [
          {
            src: '/icon.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          },
          {
            src: '/icon.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        // Nur statische App-Dateien cachen – Firebase-API & Kartenkacheln bleiben live
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        navigateFallback: '/index.html'
      }
    })
  ]
});
