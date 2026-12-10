import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Mismo criterio que PORT en apps/api/src/server.ts: configurable por env
// (API_PORT=...) en vez de un puerto fijo, porque ya pasó que 4000 estaba
// ocupado en otro dispositivo — acá también default a 5000.
const apiPort = process.env.API_PORT ?? '5000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // PWA instalable (ícono propio en pantalla de inicio, sin barra del
    // navegador) — `registerType: 'autoUpdate'` para no meter un prompt de
    // "hay una versión nueva" (la app es de un solo usuario, no hace falta
    // esa UX). `navigateFallback` apunta a index.html porque el router es
    // HashRouter (ver main.tsx): todo lo que importa para el ruteo va
    // después del "#", así que cualquier ruta real que el service worker
    // intercepte siempre es, en los hechos, la misma página.
    //
    // `injectRegister: false`: el script que el plugin inyecta solo por su
    // cuenta (`registerSW.js`) apenas registra el service worker — nunca
    // revisa si hay una versión nueva ni recarga la página cuando la hay.
    // Para que "autoUpdate" realmente actualice la app instalada (en vez de
    // quedarse pegada en una versión vieja para siempre, que es justo lo
    // que pasó probando esto en un celular real) hace falta llamar a
    // `registerSW({ immediate: true })` del módulo virtual a mano — ver
    // main.tsx.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Evolving Mind',
        short_name: 'Evolving Mind',
        description: 'Reconstrucción personal a través de hábitos, identidad y coherencia diaria.',
        lang: 'es',
        theme_color: '#070B1F',
        background_color: '#070B1F',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
      },
    }),
  ],
  server: {
    proxy: {
      '/api': {
        target: `http://localhost:${apiPort}`,
        changeOrigin: true,
      },
    },
  },
})
