// Додає книжку в Каталог ABooks однією командою.
//
//   npm run catalog:add -- "D:\Книжки\Тіні забутих предків.epub"
//   npm run catalog:add -- book.epub --tags "повість, класика" --year 1911 --id kotsiubynskyi-tini
//
// Що робить: читає назву, автора, мову, опис і обкладинку з EPUB → копіює файл у catalog/books/,
// зменшує обкладинку в catalog/covers/ (або малює просту, якщо її немає) → дописує запис у catalog.json.
// Після цього перевірте запис у catalog.json (опис, теги), запустіть npm run catalog:check і опублікуйте.
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import sharp from 'sharp'
import { CATALOG_DIR, CATALOG_FILE, inspectEpub, readCatalog } from './catalog-lib.mjs'

// ---- Аргументи командного рядка
const args = process.argv.slice(2)
const source = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'))
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
if (!source || !existsSync(source)) {
  console.error('Вкажіть шлях до EPUB: npm run catalog:add -- "шлях\\до\\книжки.epub"')
  process.exit(1)
}

// ---- Транслітерація для id (українська офіційна + російські літери)
const TR = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch',
  ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ё: 'e', ы: 'y', э: 'e', ъ: '', "'": '', '’': '', 'ʼ': '',
}
const slug = (s) =>
  [...s.toLowerCase()]
    .map((c) => TR[c] ?? c)
    .join('')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

let meta
try {
  meta = inspectEpub(source)
} catch (e) {
  console.error(`✗ Не вдалося прочитати EPUB: ${e.message}`)
  process.exit(1)
}

const catalog = existsSync(CATALOG_FILE) ? readCatalog() : { version: 1, books: [] }
const title = meta.title || basename(source).replace(/\.epub$/i, '')
const author = meta.author || 'Невідомий автор'
const lastName = author.split(',')[0].trim().split(/\s+/).pop() ?? ''
let id = opt('id') || slug(`${lastName} ${title}`) || `book-${Date.now()}`
if (catalog.books.some((b) => b.id === id)) {
  let n = 2
  while (catalog.books.some((b) => b.id === `${id}-${n}`)) n++
  id = `${id}-${n}`
}

// ---- Файли
const file = `books/${id}.epub`
const cover = `covers/${id}.jpg`
copyFileSync(source, resolve(CATALOG_DIR, file))

let image
if (meta.cover) {
  image = sharp(Buffer.from(meta.cover))
} else {
  console.warn('! В EPUB немає обкладинки — малюю просту з назвою й автором.')
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  image = sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4a7a"/><stop offset="1" stop-color="#1f2a44"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><text x="300" y="380" font-family="Georgia, serif" font-size="46" fill="#f4efe4" text-anchor="middle">${esc(title).slice(0, 40)}</text><text x="300" y="800" font-family="Georgia, serif" font-size="26" fill="#f4efe4" text-anchor="middle" letter-spacing="3">${esc(author.toUpperCase()).slice(0, 40)}</text></svg>`,
    ),
  )
}
const coverPath = resolve(CATALOG_DIR, cover)
await image.resize({ width: 600, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(coverPath)
const { dominant } = await sharp(coverPath).stats()
const color = '#' + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('')

// ---- Запис у catalog.json
const today = new Date().toISOString().slice(0, 10)
const tags = (opt('tags') ?? '')
  .split(',')
  .map((t) => t.trim())
  .filter(Boolean)
const year = opt('year') ? Number(opt('year')) : meta.year
const entry = {
  id,
  title,
  author,
  year: year ?? new Date().getFullYear(),
  language: opt('language') || (/^[a-z]{2}$/.test(meta.language) ? meta.language : 'uk'),
  description: meta.description || 'Опис з’явиться згодом.',
  tags,
  pages: meta.pages,
  file,
  cover,
  addedAt: today,
  color,
}
if (opt('translator')) entry.translator = opt('translator')
if (opt('original')) entry.originalLanguage = opt('original')

catalog.books.push(entry)
writeFileSync(CATALOG_FILE, JSON.stringify(catalog, null, 2) + '\n')

console.log(`✓ Додано «${title}» — ${author}`)
console.log(`  id: ${id} · мова: ${entry.language} · рік: ${entry.year} · ≈${entry.pages} с.`)
console.log(`  файл: catalog/${file}`)
console.log(`  обкладинка: catalog/${cover}`)
if (!year) console.warn('! Рік не знайдено в EPUB — поставлено поточний. Виправте "year" у catalog.json.')
if (!meta.description) console.warn('! Опису немає — допишіть "description" у catalog.json.')
if (!tags.length) console.warn('! Теги порожні — можна додати, напр. "tags": ["роман", "класика"].')
console.log('\nДалі: перевірте запис у catalog/catalog.json, потім npm run catalog:check і опублікуйте (див. docs/CATALOG.md).')
