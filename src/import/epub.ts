/**
 * Розбір EPUB (2 і 3). EPUB — це ZIP-архів з XHTML-сторінками, OPF-файлом
 * (метадані + порядок читання) і змістом (nav.xhtml або toc.ncx).
 */
import { unzip, type Unzipped } from 'fflate'
import { chooseLanguage } from '../lib/language'
import { assembleChapters } from './assemble'
import { decodeMarkup } from './encoding'
import { extractSection } from './html'
import { ImportError, type ParsedBook, type RawTocEntry, type Section } from './model'
import { byLocal, childrenByLocal, dirname, fragmentOf, parseXhtml, parseXml, resolvePath, textOf } from './xml'

const OPS_NS = 'http://www.idpf.org/2007/ops'

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
}

function unzipAsync(data: Uint8Array): Promise<Unzipped> {
  return new Promise((resolve, reject) => unzip(data, (err, res) => (err ? reject(err) : resolve(res))))
}

function toBlob(data: Uint8Array, type: string): Blob {
  return new Blob([data as Uint8Array<ArrayBuffer>], { type })
}

interface ManifestItem {
  id: string
  path: string
  type: string
  props: string
}

export async function parseEpub(buffer: ArrayBuffer, fileName: string): Promise<ParsedBook> {
  let zip: Unzipped
  try {
    zip = await unzipAsync(new Uint8Array(buffer))
  } catch {
    throw new ImportError('Не вдалося відкрити EPUB: файл пошкоджений або це не EPUB.')
  }

  // Шляхи в архіві порівнюємо без урахування регістру — у «саморобних» EPUB це часта помилка
  const keys = new Map<string, string>()
  for (const k of Object.keys(zip)) keys.set(k.toLowerCase(), k)
  const realPath = (path: string) => keys.get(path.toLowerCase())
  const read = (path: string) => {
    const k = realPath(path)
    return k ? zip[k] : undefined
  }

  // 1. META-INF/container.xml → де лежить OPF
  const containerBytes = read('META-INF/container.xml')
  if (!containerBytes) throw new ImportError('Файл не схожий на EPUB (немає META-INF/container.xml).')
  const container = parseXml(decodeMarkup(containerBytes))
  const opfPath = byLocal(container, 'rootfile')[0]?.getAttribute('full-path')
  const opfBytes = opfPath ? read(opfPath) : undefined
  if (!opfPath || !opfBytes) throw new ImportError('У EPUB немає опису книжки (OPF).')
  const opf = parseXml(decodeMarkup(opfBytes))
  const opfDir = dirname(opfPath)

  // 2. Метадані
  const metadata = byLocal(opf, 'metadata')[0]
  const baseName = fileName.replace(/\.epub$/i, '')
  const title = textOf(byLocal(metadata, 'title')[0]) || baseName
  const creators = byLocal(metadata, 'creator')
  const authors = creators.filter((c) => {
    const role = c.getAttributeNS('http://www.idpf.org/2007/opf', 'role') ?? c.getAttribute('opf:role')
    return !role || role === 'aut'
  })
  const author = (authors.length ? authors : creators).map((c) => textOf(c)).filter(Boolean).join(', ') || 'Невідомий автор'
  const metaLang = textOf(byLocal(metadata, 'language')[0])
  const descriptionRaw = byLocal(metadata, 'description')[0]?.textContent ?? ''
  const description = descriptionRaw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || undefined
  const yearMatch = /\d{4}/.exec(textOf(byLocal(metadata, 'date')[0]))
  const year = yearMatch ? Number(yearMatch[0]) : undefined

  // 3. Маніфест: усі файли книжки
  const manifest = new Map<string, ManifestItem>()
  const byPath = new Map<string, ManifestItem>()
  for (const item of byLocal(opf, 'item')) {
    const id = item.getAttribute('id') ?? ''
    const href = item.getAttribute('href')
    if (!href) continue
    const entry: ManifestItem = {
      id,
      path: resolvePath(opfDir, href),
      type: item.getAttribute('media-type') ?? '',
      props: item.getAttribute('properties') ?? '',
    }
    manifest.set(id, entry)
    byPath.set(entry.path.toLowerCase(), entry)
  }

  const mimeOf = (path: string) => {
    const t = byPath.get(path.toLowerCase())?.type
    if (t && t.startsWith('image/')) return t
    return IMAGE_TYPES[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
  }

  // 4. Порядок читання (spine)
  const spineEl = byLocal(opf, 'spine')[0]
  const spine = byLocal(spineEl, 'itemref')
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => manifest.get(ref.getAttribute('idref') ?? ''))
    .filter((it): it is ManifestItem => !!it && /x?html|xml/.test(it.type || 'html'))
  if (!spine.length) throw new ImportError('У EPUB не знайдено тексту.')

  // 5. Сторінки → секції внутрішнього формату
  const images = new Map<string, Blob>()
  const sections: Section[] = []
  const sectionByPath = new Map<string, number>()

  for (const item of spine) {
    const bytes = read(item.path)
    if (!bytes) continue
    const doc = parseXhtml(decodeMarkup(bytes))
    const body = byLocal(doc, 'body')[0] ?? doc.documentElement
    const dir = dirname(item.path)
    const section = extractSection(body, {
      resolveImage: (src) => {
        if (/^(data|https?):/i.test(src)) return null
        const path = resolvePath(dir, src)
        const real = realPath(path)
        if (!real) return null
        if (!images.has(real)) images.set(real, toBlob(zip[real], mimeOf(real)))
        return real
      },
    })
    sectionByPath.set(item.path.toLowerCase(), sections.length)
    sections.push(section)
  }

  // 6. Зміст: EPUB 3 (nav) або EPUB 2 (NCX)
  const rawToc: RawTocEntry[] = []
  const addToc = (title: string, level: number, base: string, href: string | null) => {
    if (!href || !title) return
    const section = sectionByPath.get(resolvePath(base, href).toLowerCase())
    if (section === undefined) return
    rawToc.push({ title, level, section, anchor: fragmentOf(href) })
  }

  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'))
  const navBytes = navItem ? read(navItem.path) : undefined
  if (navItem && navBytes) {
    const navDoc = parseXhtml(decodeMarkup(navBytes))
    const navs = byLocal(navDoc, 'nav')
    const tocNav =
      navs.find((n) => (n.getAttributeNS(OPS_NS, 'type') ?? n.getAttribute('epub:type') ?? '').includes('toc')) ?? navs[0]
    const base = dirname(navItem.path)
    const walkOl = (ol: Element | undefined, level: number) => {
      for (const li of childrenByLocal(ol, 'li')) {
        const link = childrenByLocal(li, 'a')[0] ?? childrenByLocal(li, 'span')[0]
        addToc(textOf(link), level, base, link?.getAttribute('href') ?? null)
        walkOl(childrenByLocal(li, 'ol')[0], level + 1)
      }
    }
    walkOl(byLocal(tocNav, 'ol')[0], 0)
  }
  if (!rawToc.length) {
    const ncxItem = manifest.get(spineEl?.getAttribute('toc') ?? '') ?? [...manifest.values()].find((m) => m.type.includes('ncx'))
    const ncxBytes = ncxItem ? read(ncxItem.path) : undefined
    if (ncxItem && ncxBytes) {
      const ncx = parseXml(decodeMarkup(ncxBytes))
      const base = dirname(ncxItem.path)
      const walkNav = (parent: Element | undefined, level: number) => {
        for (const point of childrenByLocal(parent, 'navpoint')) {
          const label = textOf(byLocal(childrenByLocal(point, 'navlabel')[0], 'text')[0])
          const src = childrenByLocal(point, 'content')[0]?.getAttribute('src') ?? null
          addToc(label, level, base, src)
          walkNav(point, level + 1)
        }
      }
      walkNav(byLocal(ncx, 'navMap')[0], 0)
    }
  }

  // 7. Обкладинка
  let coverPath: string | undefined
  const coverMetaId = byLocal(metadata, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content')
  const coverItem =
    [...manifest.values()].find((m) => m.props.split(/\s+/).includes('cover-image')) ??
    (coverMetaId ? manifest.get(coverMetaId) : undefined) ??
    [...manifest.values()].find((m) => m.type.startsWith('image/') && /cover/i.test(m.id + m.path))
  if (coverItem && realPath(coverItem.path)) coverPath = realPath(coverItem.path)
  if (!coverPath && images.size) coverPath = images.keys().next().value
  const cover = coverPath ? (images.get(coverPath) ?? toBlob(zip[coverPath], mimeOf(coverPath))) : undefined

  // 8. Мова: метадані, перевірені за текстом
  const sample = sections
    .flatMap((s) => s.blocks)
    .slice(0, 400)
    .join(' ')
    .replace(/<[^>]+>/g, ' ')
  const language = chooseLanguage(metaLang, sample)

  const assembled = assembleChapters(sections, rawToc, title)
  return { title, author, language, description, year, cover, images, ...assembled }
}
