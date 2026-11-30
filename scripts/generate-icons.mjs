// Генерує PNG-іконки застосунку з public/logo.svg.
// Запуск: npm run icons  (потрібно лише якщо ви змінили logo.svg)
import sharp from 'sharp'
import { readFile, mkdir } from 'node:fs/promises'

const svg = await readFile(new URL('../public/logo.svg', import.meta.url))
await mkdir(new URL('../public/icons/', import.meta.url), { recursive: true })

const targets = [
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/icon-maskable-512.png', 512], // для Android: важливе лише в центральному колі 80%
  ['public/apple-touch-icon.png', 180], // іконка на початковому екрані iPhone
]

for (const [file, size] of targets) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(file)
  console.log('✓', file)
}
