import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// На GitHub Pages сайт живе за адресою https://<користувач>.github.io/<репозиторій>/,
// тому всі шляхи мають починатися з /<репозиторій>/. GitHub Actions передає цей шлях
// у змінній BASE_PATH (див. .github/workflows/deploy.yml). Локально це просто "/".
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  // pdf.js — великий, але завантажується лише для PDF, тож попередження про розмір не потрібне
  build: { chunkSizeWarningLimit: 800 },
  define: {
    // Версія застосунку з package.json — показуємо її в «Профілі».
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  plugins: [
    react(),
    VitePWA({
      // «prompt»: нова версія не перезавантажує сторінку сама (щоб не перервати читання),
      // а показує підказку «Оновити». Реєстрацію робимо самі в UpdatePrompt.tsx.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'ABooks',
        short_name: 'ABooks',
        description: 'Читалка книжок для друзів',
        lang: 'uk',
        dir: 'ltr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Усе, що потрібно для запуску без інтернету, кешується при встановленні.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2,webmanifest}'],
        // pdf.js (для PDF) — великий файл; дозволяємо його кешувати для роботи офлайн
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Папку каталогу (етап 3) не кладемо в precache — книжки завантажуються окремо.
        globIgnores: ['catalog/**'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
