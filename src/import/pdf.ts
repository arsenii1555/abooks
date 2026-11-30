/**
 * Розбір PDF.
 *  - PDF з текстовим шаром: відновлюємо абзаци й заголовки з розташування рядків на сторінці
 *    (у PDF немає «абзаців» — лише шматки тексту з координатами).
 *  - PDF-скан (лише картинки сторінок): зберігаємо як є і відкриваємо в режимі перегляду сторінок.
 */
import { chooseLanguage } from '../lib/language'
import { loadPdfJs } from '../lib/pdfjs'
import { assembleChapters } from './assemble'
import { escapeHtml } from './html'
import { ImportError, type ParsedBook, type RawTocEntry, type Section } from './model'
import { titleFromFileName } from './txt'

interface Line {
  text: string
  x: number
  y: number
  size: number
  width: number
}

interface TextItemLike {
  str: string
  transform: number[]
  width: number
  height: number
  hasEOL: boolean
}

const END_PUNCT = /[.!?…:;»"”)\]]$/
const STARTS_UPPER = /^[A-ZА-ЯІЇЄҐЁ0-9«"„“—–-]/

function median(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

/** Шматки тексту сторінки → рядки */
function toLines(items: TextItemLike[]): Line[] {
  const lines: Line[] = []
  let cur: Line | null = null
  const push = () => {
    if (cur && cur.text.trim()) lines.push({ ...cur, text: cur.text.replace(/\s+/g, ' ').trim() })
    cur = null
  }
  for (const it of items) {
    const [a, b, , d, x, y] = it.transform
    const size = Math.hypot(a, b) || Math.abs(d) || it.height || 10
    if (it.str) {
      if (cur && Math.abs(y - (cur as Line).y) <= size * 0.45) {
        const c = cur as Line
        const gap = x - (c.x + c.width)
        if (gap > size * 0.18 && !c.text.endsWith(' ') && !it.str.startsWith(' ')) c.text += ' '
        c.text += it.str
        c.width = Math.max(c.width, x + it.width - c.x)
        c.size = Math.max(c.size, size)
      } else {
        push()
        cur = { text: it.str, x, y, size, width: it.width }
      }
    }
    if (it.hasEOL) push()
  }
  push()
  return lines
}

/** «12», «- 12 -», «Сторінка 12» — номери сторінок */
const PAGE_NUMBER = /^[-–—\s]*(стор\.?|с\.|page|p\.)?\s*\d{1,4}\s*[-–—\s]*$/i

export async function parsePdf(buffer: ArrayBuffer, fileName: string): Promise<ParsedBook> {
  const pdfjs = await loadPdfJs()
  // Копія буфера: pdf.js передає дані у фоновий потік, а оригінал нам ще потрібен для збереження
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) })
  let pdf: Awaited<typeof task.promise>
  try {
    pdf = await task.promise
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new ImportError('Цей PDF захищено паролем.')
    throw new ImportError('Не вдалося відкрити PDF: файл пошкоджений.')
  }

  try {
    const meta = (await pdf.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string; Language?: string } | undefined
    const fromName = titleFromFileName(fileName)
    const title = meta?.Title?.trim() || fromName.title
    const author = meta?.Author?.trim() || fromName.author

    // 1. Рядки всіх сторінок
    const pages: Line[][] = []
    let chars = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const lines = toLines(content.items.filter((it) => 'str' in it) as unknown as TextItemLike[])
      chars += lines.reduce((a, l) => a + l.text.length, 0)
      pages.push(lines)
      page.cleanup()
    }

    // Обкладинка — зображення першої сторінки
    let cover: Blob | undefined
    try {
      const first = await pdf.getPage(1)
      const base = first.getViewport({ scale: 1 })
      const viewport = first.getViewport({ scale: 480 / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      // intent: 'print' — рендер без прив'язки до кадрів анімації (працює й у фоні); тайм-аут — на всяк випадок
      const render = first.render({ canvas, viewport, intent: 'print' })
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000))
      try {
        await Promise.race([render.promise, timeout])
      } catch (e) {
        render.cancel()
        throw e
      }
      cover = (await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))) ?? undefined
    } catch {
      /* без обкладинки — згенеруємо */
    }

    // 2. Скан без тексту → режим перегляду сторінок
    if (chars < pdf.numPages * 40) {
      return {
        title,
        author,
        language: chooseLanguage(meta?.Language, title),
        cover,
        images: new Map(),
        chapters: [{ html: '<p class="center">PDF-скан</p>', chars: 9 }],
        chapterTitles: [title],
        toc: [],
        totalChars: pdf.numPages,
        scanPages: pdf.numPages,
      }
    }

    // 3. Прибираємо колонтитули (рядки, що повторюються вгорі/внизу багатьох сторінок) і номери сторінок
    const norm = (s: string) => s.replace(/\d+/g, '#').toLowerCase()
    const counts = new Map<string, number>()
    for (const lines of pages) {
      for (const l of [lines[0], lines[lines.length - 1]]) if (l) counts.set(norm(l.text), (counts.get(norm(l.text)) ?? 0) + 1)
    }
    const repeated = (l: Line) => pages.length >= 4 && (counts.get(norm(l.text)) ?? 0) >= pages.length * 0.3
    const cleaned = pages.map((lines) =>
      lines.filter((l, i) => !PAGE_NUMBER.test(l.text) && !((i < 2 || i >= lines.length - 2) && repeated(l))),
    )

    // 4. Типовий розмір шрифту і міжрядковий крок
    const all = cleaned.flat()
    const bodySize = median(all.filter((l) => l.text.length > 30).map((l) => l.size)) || median(all.map((l) => l.size)) || 10
    const gaps: number[] = []
    for (const lines of cleaned) {
      for (let i = 1; i < lines.length; i++) {
        const g = lines[i - 1].y - lines[i].y
        if (g > 0 && Math.abs(lines[i].size - bodySize) < bodySize * 0.15) gaps.push(g)
      }
    }
    const lineGap = median(gaps) || bodySize * 1.3

    // 5. Рядки → абзаци й заголовки
    const blocks: { kind: 'p' | 'h'; text: string }[] = []
    let para = ''
    const flush = () => {
      if (para.trim()) blocks.push({ kind: 'p', text: para.trim() })
      para = ''
    }
    for (const lines of cleaned) {
      const left = median(lines.map((l) => l.x))
      const maxWidth = Math.max(1, ...lines.map((l) => l.width))
      // Новий аркуш: абзац продовжується, лише якщо попередній не закінчився крапкою
      if (para && (END_PUNCT.test(para) || (lines[0] && STARTS_UPPER.test(lines[0].text) && END_PUNCT.test(para)))) flush()
      let prev: Line | null = null
      for (const line of lines) {
        const heading = line.size >= bodySize * 1.25 && line.text.length < 120
        if (heading) {
          flush()
          const last = blocks[blocks.length - 1]
          if (last?.kind === 'h' && prev && prev.size >= bodySize * 1.25) last.text += ' ' + line.text
          else blocks.push({ kind: 'h', text: line.text })
          prev = line
          continue
        }
        if (prev && para) {
          const gap = prev.y - line.y
          const indented = line.x - left > bodySize * 0.8 && line.x - prev.x > bodySize * 0.5
          const shortEnd = prev.width < maxWidth * 0.75 && END_PUNCT.test(para)
          if (gap > lineGap * 1.5 || gap < -bodySize || indented || shortEnd) flush()
        }
        if (!para) para = line.text
        else if (/[-‐­]$/.test(para) && /^[a-zа-яіїєґё]/.test(line.text)) para = para.replace(/[-‐­]$/, '') + line.text
        else para += ' ' + line.text
        prev = line
      }
    }
    flush()

    // 6. Блоки → розділи (за заголовками) і зміст
    const sections: Section[] = []
    const toc: RawTocEntry[] = []
    let cur: Section = { blocks: [], chars: [], anchors: new Map() }
    for (const b of blocks) {
      if (b.kind === 'h') {
        if (cur.blocks.length > 3) {
          sections.push(cur)
          cur = { blocks: [], chars: [], anchors: new Map() }
        }
        const anchor = `__pdf${toc.length}`
        cur.anchors.set(anchor, cur.blocks.length)
        toc.push({ title: b.text.slice(0, 200), level: 0, section: sections.length, anchor })
        cur.blocks.push(`<h2>${escapeHtml(b.text)}</h2>`)
      } else {
        cur.blocks.push(`<p>${escapeHtml(b.text)}</p>`)
      }
      cur.chars.push(b.text.length)
    }
    if (cur.blocks.length) sections.push(cur)
    if (!sections.length) throw new ImportError('У PDF не знайдено тексту.')

    const sample = blocks
      .slice(0, 300)
      .map((b) => b.text)
      .join(' ')
    const assembled = assembleChapters(sections, toc, title)
    return { title, author, language: chooseLanguage(meta?.Language, sample), cover, images: new Map(), ...assembled }
  } finally {
    void task.destroy()
  }
}
