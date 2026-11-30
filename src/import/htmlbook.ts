/**
 * Книжка з HTML: окремий .html-файл або результат перетворення DOCX (mammoth).
 * Розділи — за заголовками; картинки — лише вбудовані (data:), бо сусідніх файлів у нас немає.
 */
import { chooseLanguage } from '../lib/language'
import { assembleChapters, splitByHeadings } from './assemble'
import { extractSection } from './html'
import type { ParsedBook } from './model'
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
    cover,
    images,
    ...assembled,
  }
}
