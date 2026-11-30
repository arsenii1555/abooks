/**
 * Книжка з HTML: окремий .html-файл або результат перетворення DOCX (mammoth).
 * Розділи — за заголовками; картинки — лише вбудовані (data:), бо сусідніх файлів у нас немає.
 */
import { chooseLanguage } from '../lib/language'
import { assembleChapters, splitByHeadings } from './assemble'
import { headingKind, looksLikePersonName, translatorFrom } from './headings'
import { extractSection } from './html'
import type { ParsedBook, Section } from './model'
import { titleFromFileName } from './txt'

export function dataUrlToBlob(src: string): Blob | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(src)
  if (!m) return null
  try {
    const type = m[1] || 'application/octet-stream'
    if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type })
    const bin = atob(m[3].replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type })
  } catch {
    return null
  }
}

interface HtmlMeta {
  fileName: string
  title?: string
  author?: string
  lang?: string
  description?: string
}

export function bookFromHtml(htmlText: string, meta: HtmlMeta): ParsedBook {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html')
  const images = new Map<string, Blob>()
  let n = 0
  let firstImageBlock: number | null = null
  const section = extractSection(doc.body, {
    resolveImage: (src) => {
      if (!src.startsWith('data:')) return null
      const blob = dataUrlToBlob(src)
      if (!blob || !blob.type.startsWith('image/')) return null
      const key = `img:${n++}`
      images.set(key, blob)
      return key
    },
  })
  section.blocks.forEach((b, i) => {
    if (firstImageBlock === null && b.startsWith('<figure>')) firstImageBlock = i
  })

  const translator = promoteHeadings(section, meta.title)
  const { sections, toc } = splitByHeadings(section)
  const fromName = titleFromFileName(meta.fileName)
  const title =
    meta.title?.trim() ||
    doc.querySelector('title')?.textContent?.trim() ||
    sections[0]?.title ||
    fromName.title
  const author =
    meta.author?.trim() ||
    doc.querySelector('meta[name="author" i]')?.getAttribute('content')?.trim() ||
    fromName.author
  const sample = section.blocks
    .slice(0, 400)
    .join(' ')
    .replace(/<[^>]+>/g, ' ')

  // Якщо книжка починається з картинки — це, найімовірніше, обкладинка
  let cover: Blob | undefined
  if (firstImageBlock !== null && firstImageBlock < 3) {
    const key = /data-res="([^"]+)"/.exec(section.blocks[firstImageBlock])?.[1]
    if (key) cover = images.get(key)
  }

  const assembled = assembleChapters(sections, toc, title)
  return {
    title,
    author,
    language: chooseLanguage(meta.lang || doc.documentElement.getAttribute('lang'), sample),
    description: meta.description,
    translator,
    cover,
    images,
    ...assembled,
  }
}

const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()

/**
 * Документ без стилів заголовків (типово для DOCX з бібліотек): абзаци «Частина перша»,
 * «ІV», «Розділ 3» перетворюємо на справжні заголовки — з них будуються розділи і зміст.
 * Короткі титульні рядки на початку (назва, автор, «Роман», епіграф) — по центру;
 * якщо перший рядок — назва книжки, він стає великою назвою, а ім'я під ним — автором.
 * Повертає перекладача, якщо на титулі є рядок «(Переклад …)».
 */
function promoteHeadings(section: Section, bookTitle?: string): string | undefined {
  const blocks = section.blocks
  const hasRealHeadings = blocks.some((b) => /^<h[1-3]/.test(b))
  if (!hasRealHeadings) {
    const kinds = blocks.map((b) => (/^<p[\s>]/.test(b) ? headingKind(plainText(b)) : null))
    // Заголовків має бути кілька, інакше це, найімовірніше, звичайний текст
    if (kinds.filter(Boolean).length >= 2) {
      const hasParts = kinds.includes('part')
      kinds.forEach((kind, i) => {
        if (!kind) return
        const inner = blocks[i].replace(/^<p[^>]*>/, '').replace(/<\/p>$/, '')
        const tag = kind === 'part' || !hasParts ? 'h2' : 'h3'
        blocks[i] = `<${tag}>${inner}</${tag}>`
      })
    }
  }

  let translator: string | undefined
  const sameText = (a: string, b?: string) => !!b && a.toLocaleLowerCase('uk') === b.trim().toLocaleLowerCase('uk')
  for (let i = 0; i < blocks.length && i < 16; i++) {
    const b = blocks[i]
    if (/^<h[1-3]/.test(b) || b.startsWith('<figure')) break
    if (b === '<hr>' || !b.startsWith('<p')) continue
    const text = plainText(b)
    if (text.length > 80) break
    translator ??= translatorFrom(text) ?? undefined
    const role =
      i === 0 && sameText(text, bookTitle)
        ? 'front-title'
        : i === 1 && blocks[0].includes('front-title') && looksLikePersonName(text)
          ? 'front-author'
          : ''
    blocks[i] = addClass(b, /class="[^"]*center/.test(b) ? role : `center ${role}`.trim())
  }
  return translator
}

function addClass(block: string, cls: string): string {
  if (!cls) return block
  return /^<p class="/.test(block) ? block.replace(/^<p class="/, `<p class="${cls} `) : block.replace(/^<p>/, `<p class="${cls}">`)
}
