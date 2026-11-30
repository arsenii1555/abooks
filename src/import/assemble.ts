/**
 * Збирає секції джерела в розділи читалки:
 *  - дуже довгі секції ділить на частини (iPhone швидше верстає ~40 тис. символів, ніж 2 млн);
 *  - прив'язує зміст до (розділ, блок);
 *  - підбирає назву для верхнього рядка кожного розділу.
 */
import type { TocEntry } from '../db/types'
import type { RawTocEntry, Section } from './model'

const TARGET_CHARS = 40_000

export interface Assembled {
  chapters: { html: string; chars: number }[]
  chapterTitles: string[]
  toc: TocEntry[]
  totalChars: number
}

export function assembleChapters(sections: Section[], rawToc: RawTocEntry[], bookTitle: string): Assembled {
  const chapters: { html: string; chars: number }[] = []
  /** Для кожної секції: номер блоку → [розділ, блок у розділі] */
  const blockMap: Array<Array<[number, number]>> = []
  /** Перший розділ кожної секції */
  const sectionStart: number[] = []
  /** Назва секції (перший заголовок) для кожного розділу */
  const sectionTitleOfChapter: (string | undefined)[] = []

  sections.forEach((sec, si) => {
    sectionStart[si] = chapters.length
    const map: Array<[number, number]> = []
    const total = sec.chars.reduce((a, b) => a + b, 0)
    const parts = total > TARGET_CHARS * 1.3 ? Math.ceil(total / TARGET_CHARS) : 1
    const target = total / parts

    let cur: string[] = []
    let curChars = 0
    const push = () => {
      chapters.push({ html: cur.join(''), chars: curChars })
      sectionTitleOfChapter.push(sec.title)
      cur = []
      curChars = 0
    }

    sec.blocks.forEach((block, bi) => {
      const lastIsHeading = cur.length > 0 && /^<h\d/.test(cur[cur.length - 1])
      if (parts > 1 && curChars >= target && !lastIsHeading) push()
      map[bi] = [chapters.length, cur.length]
      cur.push(block)
      curChars += sec.chars[bi]
    })
    if (cur.length) push()
    blockMap[si] = map
  })

  if (chapters.length === 0) {
    chapters.push({ html: '<p class="center">Порожня книжка</p>', chars: 15 })
    sectionTitleOfChapter.push(undefined)
  }
  const last = chapters.length - 1

  const toc: TocEntry[] = []
  for (const e of rawToc) {
    if (!e.title || e.section < 0 || e.section >= sections.length) continue
    let chapter = Math.min(sectionStart[e.section] ?? last, last)
    let block = 0
    if (e.anchor) {
      const bi = sections[e.section].anchors.get(e.anchor)
      const mapped = bi !== undefined ? blockMap[e.section][bi] : undefined
      if (mapped) [chapter, block] = mapped
    }
    toc.push({ title: e.title, level: e.level, chapter, block })
  }

  // Назва для кожного розділу: останній пункт змісту, що починається не пізніше початку розділу
  const sorted = [...toc].sort((a, b) => a.chapter - b.chapter || a.block - b.block)
  const chapterTitles: string[] = []
  let ti = -1
  for (let c = 0; c < chapters.length; c++) {
    while (ti + 1 < sorted.length && (sorted[ti + 1].chapter < c || (sorted[ti + 1].chapter === c && sorted[ti + 1].block === 0))) {
      ti++
    }
    chapterTitles.push((ti >= 0 ? sorted[ti].title : sectionTitleOfChapter[c]) ?? sectionTitleOfChapter[c] ?? bookTitle)
  }

  return {
    chapters,
    chapterTitles,
    toc,
    totalChars: chapters.reduce((a, c) => a + c.chars, 0),
  }
}

/**
 * Ділить одну велику секцію (напр. з DOCX чи HTML) на розділи за заголовками
 * верхнього рівня і будує з них зміст.
 */
export function splitByHeadings(section: Section): { sections: Section[]; toc: RawTocEntry[] } {
  const levelOf = (html: string) => (/^<h1/.test(html) ? 1 : /^<h2/.test(html) ? 2 : /^<h3/.test(html) ? 3 : 0)
  const present = new Set(section.blocks.map(levelOf).filter(Boolean))
  if (!present.size) return { sections: [section], toc: [] }
  const top = Math.min(...present)
  const sections: Section[] = []
  const toc: RawTocEntry[] = []
  let cur: Section = { blocks: [], chars: [], anchors: new Map() }
  let offset = 0
  const blockToSection: { s: number; b: number }[] = []

  section.blocks.forEach((html, i) => {
    const level = levelOf(html)
    if (level === top && cur.blocks.length) {
      sections.push(cur)
      cur = { blocks: [], chars: [], anchors: new Map() }
      offset = i
    }
    if (level && level <= top + 1) {
      const title = html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
      if (title) {
        const anchor = `__h${i}`
        cur.anchors.set(anchor, i - offset)
        toc.push({ title: title.slice(0, 200), level: level - top, section: sections.length, anchor })
      }
      if (level === top && !cur.title) cur.title = title
    }
    blockToSection[i] = { s: sections.length, b: cur.blocks.length }
    cur.blocks.push(html)
    cur.chars.push(section.chars[i])
  })
  if (cur.blocks.length) sections.push(cur)

  // Переносимо «якорі» вихідної секції (id елементів) у нові секції
  for (const [id, bi] of section.anchors) {
    const m = blockToSection[bi]
    if (m) sections[m.s].anchors.set(id, m.b)
  }
  return { sections, toc }
}
