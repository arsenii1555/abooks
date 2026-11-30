// Спільні помічники для скриптів каталогу (Node.js, без браузера).
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const CATALOG_DIR = resolve(ROOT, 'catalog')
export const CATALOG_FILE = resolve(CATALOG_DIR, 'catalog.json')

export const REQUIRED = ['id', 'title', 'author', 'year', 'language', 'description', 'tags', 'pages', 'file', 'cover', 'addedAt']
export const OPTIONAL = ['originalLanguage', 'translator', 'color', 'updatedAt']

export function readCatalog() {
  return JSON.parse(readFileSync(CATALOG_FILE, 'utf8'))
}

/** Розпаковує EPUB (лише потрібні файли) */
export function unzipEpub(path, filter) {
  return unzipSync(new Uint8Array(readFileSync(path)), filter ? { filter } : undefined)
}

const decodeEntities = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')

export const stripTags = (s) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

/** Перший тег <prefix:name> з текстом */
function tag(xml, name) {
  const m = new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml)
  return m ? stripTags(m[1]) : ''
}

/** Метадані EPUB: назва, автор, мова, опис, рік, обкладинка, приблизна кількість сторінок */
export function inspectEpub(path) {
  const zip = unzipEpub(path)
  const get = (name) => {
    const key = Object.keys(zip).find((k) => k.toLowerCase() === name.toLowerCase())
    return key ? zip[key] : undefined
  }
  const container = get('META-INF/container.xml')
  if (!container) throw new Error('це не EPUB (немає META-INF/container.xml)')
  const opfPath = /full-path="([^"]+)"/.exec(strFromU8(container))?.[1]
  const opfBytes = opfPath && get(opfPath)
  if (!opfBytes) throw new Error('у EPUB немає OPF-файлу з описом книжки')
  const opf = strFromU8(opfBytes)
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''
  const resolvePath = (href) => {
    const parts = []
    for (const p of (base + decodeURIComponent(href.split('#')[0])).split('/')) {
      if (p === '..') parts.pop()
      else if (p && p !== '.') parts.push(p)
    }
    return parts.join('/')
  }

  const items = [...opf.matchAll(/<(?:\w+:)?item\b([^>]*)\/?>/gi)].map((m) => {
    const attr = (n) => new RegExp(`\\b${n}="([^"]*)"`).exec(m[1])?.[1] ?? ''
    return { id: attr('id'), href: attr('href'), type: attr('media-type'), props: attr('properties') }
  })
  const coverId = /<meta[^>]*name="cover"[^>]*content="([^"]+)"/i.exec(opf)?.[1] ?? /<meta[^>]*content="([^"]+)"[^>]*name="cover"/i.exec(opf)?.[1]
  const coverItem =
    items.find((i) => i.props.split(/\s+/).includes('cover-image')) ??
    items.find((i) => i.id === coverId) ??
    items.find((i) => i.type.startsWith('image/') && /cover/i.test(i.id + i.href))
  const cover = coverItem ? get(resolvePath(coverItem.href)) : undefined

  // Текст для оцінки кількості сторінок (≈ 1800 символів на друковану сторінку)
  const spine = [...opf.matchAll(/<(?:\w+:)?itemref\b[^>]*idref="([^"]+)"/gi)].map((m) => m[1])
  let chars = 0
  for (const id of spine) {
    const item = items.find((i) => i.id === id)
    const bytes = item && get(resolvePath(item.href))
    if (bytes) chars += stripTags(strFromU8(bytes).replace(/<head[\s\S]*?<\/head>/i, '')).length
  }

  const year = /\d{4}/.exec(tag(opf, 'date'))?.[0]
  return {
    title: tag(opf, 'title'),
    author: [...opf.matchAll(/<(?:\w+:)?creator\b[^>]*>([\s\S]*?)<\/(?:\w+:)?creator>/gi)].map((m) => stripTags(m[1])).filter(Boolean).join(', '),
    language: (tag(opf, 'language').toLowerCase().split(/[-_]/)[0] || '').slice(0, 3),
    description: tag(opf, 'description'),
    year: year ? Number(year) : null,
    cover,
    coverType: coverItem?.type,
    pages: Math.max(1, Math.round(chars / 1800)),
    chars,
  }
}
