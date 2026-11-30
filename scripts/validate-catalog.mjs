// Перевірка каталогу ABooks перед публікацією.
// Запуск: npm run catalog:check   (у GitHub Actions — автоматично перед кожною публікацією)
//
// Перевіряє: catalog.json читається; у кожної книжки заповнені обов'язкові поля;
// немає повторів id; файли EPUB і обкладинки на місці; EPUB справді є EPUB.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { CATALOG_DIR, CATALOG_FILE, OPTIONAL, REQUIRED, readCatalog, unzipEpub } from './catalog-lib.mjs'

const errors = []
const warnings = []
const err = (where, msg) => errors.push(`✗ ${where}: ${msg}`)
const warn = (where, msg) => warnings.push(`! ${where}: ${msg}`)

if (!existsSync(CATALOG_FILE)) {
  console.error('✗ Немає файлу catalog/catalog.json')
  process.exit(1)
}

let catalog
try {
  catalog = readCatalog()
} catch (e) {
  console.error(`✗ catalog.json — помилка в JSON: ${e.message}`)
  console.error('  Порада: перевірте коми між записами й лапки навколо тексту.')
  process.exit(1)
}

if (!Array.isArray(catalog.books)) {
  console.error('✗ У catalog.json має бути поле "books" — список книжок [ ... ]')
  process.exit(1)
}

const ids = new Map()
const usedFiles = new Set()
const thisYear = new Date().getFullYear()

catalog.books.forEach((b, i) => {
  const where = `книжка №${i + 1}${b?.title ? ` («${b.title}»)` : ''}`
  if (!b || typeof b !== 'object') return err(where, 'запис має бути об’єктом { ... }')

  for (const f of REQUIRED) {
    if (b[f] === undefined || b[f] === null || b[f] === '') err(where, `не заповнено обов'язкове поле "${f}"`)
  }
  for (const f of Object.keys(b)) {
    if (!REQUIRED.includes(f) && !OPTIONAL.includes(f)) warn(where, `невідоме поле "${f}" (можливо, помилка в назві?)`)
  }

  if (typeof b.id === 'string') {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(b.id)) err(where, `id "${b.id}" — лише малі латинські літери, цифри й дефіси`)
    if (ids.has(b.id)) err(where, `id "${b.id}" повторюється (уже є в книжці №${ids.get(b.id) + 1})`)
    ids.set(b.id, i)
  }
  for (const f of ['title', 'author', 'description']) {
    if (b[f] !== undefined && typeof b[f] !== 'string') err(where, `"${f}" має бути текстом у лапках`)
  }
  if (b.year !== undefined && (!Number.isInteger(b.year) || b.year < -3000 || b.year > thisYear + 1)) {
    err(where, `"year" має бути роком числом, напр. 1869 (зараз: ${JSON.stringify(b.year)})`)
  }
  for (const f of ['language', 'originalLanguage']) {
    if (b[f] !== undefined && !/^[a-z]{2}$/.test(b[f])) err(where, `"${f}" — код мови з двох літер: "uk", "ru", "en"… (зараз: ${JSON.stringify(b[f])})`)
  }
  if (b.tags !== undefined && (!Array.isArray(b.tags) || b.tags.some((t) => typeof t !== 'string'))) {
    err(where, '"tags" — список тексту, напр. ["роман", "класика"]')
  }
  if (b.pages !== undefined && (!Number.isInteger(b.pages) || b.pages < 1)) err(where, '"pages" — ціле число більше 0')
  for (const f of ['addedAt', 'updatedAt']) {
    if (b[f] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(b[f])) err(where, `"${f}" — дата у форматі РРРР-ММ-ДД, напр. "2026-11-30"`)
  }
  if (b.color !== undefined && !/^#[0-9a-f]{6}$/i.test(b.color)) err(where, '"color" — колір у форматі "#a1b2c3"')

  // Файл книжки
  if (typeof b.file === 'string') {
    const path = resolve(CATALOG_DIR, b.file)
    usedFiles.add(path)
    if (!b.file.toLowerCase().endsWith('.epub')) err(where, `"file" має бути .epub (зараз: ${b.file})`)
    if (!existsSync(path)) err(where, `файл не знайдено: catalog/${b.file}`)
    else {
      const size = statSync(path).size
      if (size > 50 * 1024 * 1024) err(where, `файл завеликий (${Math.round(size / 1048576)} МБ, максимум 50 МБ)`)
      try {
        const zip = unzipEpub(path, (f) => f.name === 'META-INF/container.xml' || f.name === 'mimetype')
        if (!zip['META-INF/container.xml']) err(where, `catalog/${b.file} — не схожий на EPUB (немає META-INF/container.xml)`)
      } catch {
        err(where, `catalog/${b.file} — пошкоджений файл (не відкривається як EPUB/ZIP)`)
      }
    }
  }

  // Обкладинка
  if (typeof b.cover === 'string') {
    const path = resolve(CATALOG_DIR, b.cover)
    usedFiles.add(path)
    if (!/\.(jpe?g|png|webp)$/i.test(b.cover)) err(where, `"cover" — картинка .jpg, .png або .webp (зараз: ${b.cover})`)
    if (!existsSync(path)) err(where, `обкладинку не знайдено: catalog/${b.cover}`)
    else if (statSync(path).size > 2 * 1024 * 1024) warn(where, 'обкладинка більша за 2 МБ — краще зменшити (npm run catalog:add робить це сам)')
  }
})

// Файли, на які ніхто не посилається
for (const dir of ['books', 'covers']) {
  const full = resolve(CATALOG_DIR, dir)
  if (!existsSync(full)) continue
  for (const name of readdirSync(full)) {
    if (name.startsWith('.')) continue
    if (!usedFiles.has(resolve(full, name))) warn(`catalog/${dir}/${name}`, 'файл не згадано в catalog.json')
  }
}

for (const w of warnings) console.warn(w)
if (errors.length) {
  for (const e of errors) console.error(e)
  console.error(`\nКаталог має помилки: ${errors.length}. Виправте їх і запустіть перевірку ще раз.`)
  process.exit(1)
}
const n = catalog.books.length
const word = n % 10 === 1 && n % 100 !== 11 ? 'книжка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'книжки' : 'книжок'
console.log(`✓ Каталог у порядку: ${n} ${word}${warnings.length ? `, попереджень: ${warnings.length}` : ''}.`)
