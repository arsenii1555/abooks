// Екрани-заставки iOS (apple-touch-startup-image): iPhone показує їх, поки запускається застосунок
// з початкового екрана. Без них — порожній білий екран. Світла й темна версії під тему телефона.
// Запуск: npm run splash  (лише якщо змінили logo.svg; результат — public/splash/ і блок у index.html)
import sharp from 'sharp'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public/splash')
mkdirSync(OUT, { recursive: true })

// [ширина, висота в CSS-пікселях, щільність, планшет?]
const DEVICES = [
  [440, 956, 3], // iPhone 16 Pro Max, 17 Pro Max
  [430, 932, 3], // iPhone 14 Pro Max, 15 Pro Max, 15 Plus, 16 Plus
  [428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [420, 912, 3], // iPhone Air
  [414, 896, 3], // iPhone XS Max, 11 Pro Max
  [414, 896, 2], // iPhone XR, 11
  [414, 736, 3], // iPhone 8 Plus
  [402, 874, 3], // iPhone 16 Pro, 17, 17 Pro
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [390, 844, 3], // iPhone 12, 13, 14, 16e
  [375, 812, 3], // iPhone X, XS, 11 Pro, 12 mini, 13 mini
  [375, 667, 2], // iPhone 8, SE (2-го і 3-го покоління)
  [320, 568, 2], // iPhone SE (1-го покоління)
  [1032, 1376, 2, true], // iPad Pro 13″
  [1024, 1366, 2, true], // iPad Pro 12,9″
  [834, 1210, 2, true], // iPad Pro 11″ (M4)
  [834, 1194, 2, true], // iPad Pro 11″
  [820, 1180, 2, true], // iPad Air 10,9″
  [810, 1080, 2, true], // iPad 10,2″
  [768, 1024, 2, true], // iPad mini / старші iPad
  [744, 1133, 2, true], // iPad mini 6
]

const THEMES = {
  light: '#ffffff',
  dark: '#000000',
}

const logo = readFileSync(resolve(ROOT, 'public/logo.svg'))

/** Іконка з заокругленими кутами, як на початковому екрані */
async function roundedIcon(size) {
  const r = Math.round(size * 0.225)
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`)
  return sharp(logo, { density: 600 })
    .resize(size, size)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
}

const links = []
for (const [w, h, dpr, tablet] of DEVICES) {
  const orientations = tablet ? ['portrait', 'landscape'] : ['portrait']
  for (const orientation of orientations) {
    const pw = (orientation === 'portrait' ? w : h) * dpr
    const ph = (orientation === 'portrait' ? h : w) * dpr
    const iconSize = Math.round(Math.min(pw, ph) * (tablet ? 0.16 : 0.26))
    const icon = await roundedIcon(iconSize)
    for (const [theme, bg] of Object.entries(THEMES)) {
      const name = `splash-${w}x${h}@${dpr}x-${orientation}-${theme}.png`
      await sharp({ create: { width: pw, height: ph, channels: 3, background: bg } })
        .composite([{ input: icon, left: Math.round((pw - iconSize) / 2), top: Math.round(ph * 0.44 - iconSize / 2) }])
        .png({ compressionLevel: 9, palette: true })
        .toFile(resolve(OUT, name))
      const media = `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: ${orientation}) and (prefers-color-scheme: ${theme})`
      links.push(`    <link rel="apple-touch-startup-image" media="${media}" href="/splash/${name}" />`)
    }
  }
}

// Вставляємо посилання в index.html між позначками
const htmlPath = resolve(ROOT, 'index.html')
const html = readFileSync(htmlPath, 'utf8')
const block = `<!-- splash:start (згенеровано scripts/generate-splash.mjs) -->\n${links.join('\n')}\n    <!-- splash:end -->`
const next = /<!-- splash:start[\s\S]*?<!-- splash:end -->/.test(html)
  ? html.replace(/<!-- splash:start[\s\S]*?<!-- splash:end -->/, block)
  : html.replace('<link rel="icon"', `${block}\n    <link rel="icon"`)
writeFileSync(htmlPath, next)
console.log(`✓ ${links.length} заставок у public/splash/, посилання додано в index.html`)
