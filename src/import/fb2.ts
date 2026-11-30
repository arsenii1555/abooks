/**
 * Розбір FB2 і FB2.ZIP — популярного формату українських і російських електронних книжок.
 * FB2 — це XML: опис книжки (<description>), текст (<body> з <section>) і картинки (<binary>, base64).
 * Елементи FB2 перетворюємо на звичайний HTML, а далі — спільний перетворювач html.ts.
 */
import { unzip, type Unzipped } from 'fflate'
import { chooseLanguage } from '../lib/language'
import { assembleChapters } from './assemble'
import { decodeMarkup } from './encoding'
import { extractSection } from './html'
import { ImportError, type ParsedBook, type RawTocEntry, type Section } from './model'
import { byLocal, childrenByLocal, hasParseError, parseXml, textOf } from './xml'

const XLINK = 'http://www.w3.org/1999/xlink'

/** Посилання на картинку: атрибут l:href / xlink:href у будь-якому просторі імен */
function hrefOf(el: Element): string | null {
  const ns = el.getAttributeNS(XLINK, 'href')
  if (ns) return ns
  for (const a of Array.from(el.attributes)) if (a.localName === 'href') return a.value
  return null
}

function base64ToBlob(b64: string, type: string): Blob | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type })
  } catch {
    return null
  }
}

function personName(el: Element | undefined): string {
  if (!el) return ''
  const part = (n: string) => textOf(childrenByLocal(el, n)[0])
  const full = [part('first-name'), part('middle-name'), part('last-name')].filter(Boolean).join(' ')
  return full || part('nickname')
}

/** Розбирає XML, за потреби виправляючи типові помилки «саморобних» FB2 (неекрановані &) */
function parseFb2Xml(text: string): Document {
  let doc = parseXml(text)
  if (!hasParseError(doc)) return doc
  const fixed = text.replace(/&(?!#?[a-zA-Z0-9]+;)/g, '&amp;')
  doc = parseXml(fixed)
  if (!hasParseError(doc)) return doc
  throw new ImportError('FB2-файл пошкоджений: не вдалося прочитати його структуру.')
}

export async function fb2FromZip(buffer: ArrayBuffer): Promise<Uint8Array> {
  const zip = await new Promise<Unzipped>((resolve, reject) =>
    unzip(new Uint8Array(buffer), (err, res) => (err ? reject(err) : resolve(res))),
  )
  const name = Object.keys(zip).find((k) => /\.fb2$/i.test(k))
  if (!name) throw new ImportError('У ZIP-архіві немає FB2-файлу.')
  return zip[name]
}

export function parseFb2(bytes: Uint8Array, fileName: string): ParsedBook {
  const doc = parseFb2Xml(decodeMarkup(bytes))

  // Картинки
  const images = new Map<string, Blob>()
  const binaries = new Map<string, Element>()
  for (const b of byLocal(doc, 'binary')) {
    const id = b.getAttribute('id')
    if (id) binaries.set(id, b)
  }
  const resolveImage = (src: string): string | null => {
    const id = src.replace(/^#/, '')
    const key = `fb2:${id}`
    if (images.has(key)) return key
    const bin = binaries.get(id)
    if (!bin) return null
    const blob = base64ToBlob(bin.textContent ?? '', bin.getAttribute('content-type') ?? 'image/jpeg')
    if (!blob) return null
    images.set(key, blob)
    return key
  }

  // Опис книжки
  const info = byLocal(doc, 'title-info')[0]
  const title = textOf(childrenByLocal(info, 'book-title')[0]) || fileName.replace(/\.fb2(\.zip)?$/i, '')
  const author = childrenByLocal(info, 'author').map(personName).filter(Boolean).join(', ') || 'Невідомий автор'
  const metaLang = textOf(childrenByLocal(info, 'lang')[0])
  const description = textOf(childrenByLocal(info, 'annotation')[0]) || undefined
  const yearText = textOf(childrenByLocal(info, 'date')[0]) || textOf(byLocal(doc, 'year')[0])
  const yearMatch = /\d{4}/.exec(yearText)
  const coverImage = byLocal(childrenByLocal(info, 'coverpage')[0], 'image')[0]
  const coverKey = coverImage ? resolveImage(hrefOf(coverImage) ?? '') : null

  // FB2 → HTML
  const html = document.implementation.createHTMLDocument('')
  let headingId = 0
  const tocTitles = new Map<string, { title: string; level: number }>()

  const convert = (node: Node, depth: number): Node | null => {
    if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
      return html.createTextNode(node.nodeValue ?? '')
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null
    const el = node as Element
    const name = el.localName.toLowerCase()
    const make = (tag: string, cls?: string) => {
      const out = html.createElement(tag)
      if (cls) out.className = cls
      el.childNodes.forEach((c) => {
        const conv = convert(c, name === 'section' ? depth + 1 : depth)
        if (conv) out.appendChild(conv)
      })
      return out
    }
    switch (name) {
      case 'section':
        return make('div')
      case 'title': {
        // Заголовок: абзаци всередині — через перенос рядка
        const level = Math.min(Math.max(depth, 1), 3)
        const h = html.createElement(`h${level}`)
        const parts = childrenByLocal(el, 'p')
        const items = parts.length ? parts : [el]
        items.forEach((p, i) => {
          if (i) h.appendChild(html.createElement('br'))
          p.childNodes.forEach((c) => {
            const conv = convert(c, depth)
            if (conv) h.appendChild(conv)
          })
        })
        const text = items.map((p) => textOf(p)).filter(Boolean).join('. ')
        if (text) {
          const id = `__fb2h${headingId++}`
          h.id = id
          tocTitles.set(id, { title: text, level: Math.max(0, depth - 2) })
        }
        return h
      }
      case 'subtitle':
        return make('p', 'center')
      case 'p':
      case 'v':
        return make('p')
      case 'epigraph':
        return make('div', 'epigraph')
      case 'poem':
      case 'stanza':
        return make('div', 'poem')
      case 'cite':
        return make('blockquote')
      case 'text-author':
        return make('p', 'right')
      case 'empty-line':
        return null
      case 'image': {
        const img = html.createElement('img')
        img.setAttribute('src', hrefOf(el) ?? '')
        return img
      }
      case 'emphasis':
        return make('em')
      case 'strong':
        return make('strong')
      case 'strikethrough':
        return make('s')
      case 'sup':
      case 'sub':
      case 'code':
        return make(name)
      case 'table':
      case 'tr':
      case 'td':
      case 'th':
        return make(name)
      case 'a':
        return make('span')
      case 'annotation':
        return make('div')
      default:
        return make('span')
    }
  }

  const sections: Section[] = []
  const rawToc: RawTocEntry[] = []
  const addSection = (nodes: Element[], depth: number, withToc = true) => {
    const before = headingId
    const container = html.createElement('div')
    for (const n of nodes) {
      const conv = convert(n, depth)
      if (conv) container.appendChild(conv)
    }
    const section = extractSection(container, { resolveImage })
    if (!section.blocks.length) return
    // Заголовки цієї секції → зміст
    for (let i = before; withToc && i < headingId; i++) {
      const id = `__fb2h${i}`
      const t = tocTitles.get(id)
      if (t && section.anchors.has(id)) rawToc.push({ title: t.title, level: t.level, section: sections.length, anchor: id })
    }
    sections.push(section)
  }

  const bodies = byLocal(doc, 'body')
  const main = bodies.find((b) => !b.getAttribute('name')) ?? bodies[0]
  if (!main) throw new ImportError('У FB2 немає тексту.')

  // Вступ (назва, епіграф) — до першої секції; далі кожна секція верхнього рівня — окремий розділ
  const children = Array.from(main.children)
  const intro = children.filter((c) => c.localName !== 'section')
  if (intro.length) addSection(intro, 1)
  for (const s of children.filter((c) => c.localName === 'section')) addSection([s], 1)

  // Примітки (окреме <body name="notes">)
  for (const notes of bodies.filter((b) => b !== main)) {
    const before = sections.length
    addSection(Array.from(notes.children), 2, false)
    if (sections.length > before) rawToc.push({ title: 'Примітки', level: 0, section: before })
  }

  const sample = sections
    .flatMap((s) => s.blocks)
    .slice(0, 400)
    .join(' ')
    .replace(/<[^>]+>/g, ' ')
  const assembled = assembleChapters(sections, rawToc, title)
  return {
    title,
    author,
    language: chooseLanguage(metaLang, sample),
    description,
    year: yearMatch ? Number(yearMatch[0]) : undefined,
    cover: coverKey ? images.get(coverKey) : undefined,
    images,
    ...assembled,
  }
}
