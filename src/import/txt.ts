/**
 * Розбір звичайного текстового файлу (TXT).
 * Визначаємо кодування, абзаци й заголовки розділів («Розділ 1», «Глава II», «Chapter 3»…).
 */
import { detectLanguage } from '../lib/language'
import { assembleChapters } from './assemble'
import { decodeText } from './encoding'
import { escapeHtml } from './html'
import type { ParsedBook, RawTocEntry, Section } from './model'

const HEADING_WORDS =
  /^(розділ|глава|частина|часть|книга|том|пролог|епілог|эпилог|передмова|предисловие|вступ|введение|післямова|послесловие|chapter|part|book|prologue|epilogue|preface|introduction)(?=$|[\s.:,—–-])/i

function isHeading(p: string): boolean {
  if (p.length > 80) return false
  if (HEADING_WORDS.test(p)) return true
  // «IV», «IV.», «12», «12.» — номер розділу окремим рядком
  return /^([IVXLCDM]{1,7}|\d{1,3})\.?$/.test(p)
}

function isSceneBreak(p: string): boolean {
  return /^[\s*•·~_=#-]{3,}$/.test(p) && /[*•·~_=#-]/.test(p)
}

/** «Автор - Назва.txt» → { author, title } */
export function titleFromFileName(fileName: string): { title: string; author: string } {
  const base = fileName.replace(/\.(txt|fb2|html?|epub|docx|pdf|zip)$/gi, '').replace(/_/g, ' ').trim()
  const m = /^(.+?)\s+[-—–]\s+(.+)$/.exec(base)
  if (m) return { author: m[1].trim(), title: m[2].trim() }
  return { title: base || 'Без назви', author: 'Невідомий автор' }
}

/** Ділить текст на абзаци з урахуванням різних «стилів» TXT-файлів */
function splitParagraphs(text: string): string[] {
  const lines = text.split('\n')
  const nonEmpty = lines.filter((l) => l.trim())
  const blank = lines.length - nonEmpty.length
  const out: string[] = []

  // Абзаци розділені порожніми рядками (рядки всередині абзацу можуть бути перенесені)
  if (blank > lines.length * 0.15) {
    let cur: string[] = []
    for (const line of lines) {
      if (line.trim()) cur.push(line.trim())
      else if (cur.length) {
        out.push(cur.join(' '))
        cur = []
      }
    }
    if (cur.length) out.push(cur.join(' '))
    return out
  }

  // Старий формат: рядки перенесені на ~70 символів, абзац починається з відступу
  const indented = nonEmpty.filter((l) => /^\s{2,}|^\t/.test(l)).length
  const avgLen = nonEmpty.reduce((a, l) => a + l.length, 0) / Math.max(1, nonEmpty.length)
  if (indented > nonEmpty.length * 0.05 && indented < nonEmpty.length * 0.7 && avgLen < 90) {
    let cur: string[] = []
    for (const line of lines) {
      if (!line.trim()) {
        if (cur.length) out.push(cur.join(' '))
        cur = []
      } else if (/^\s{2,}|^\t/.test(line) && cur.length) {
        out.push(cur.join(' '))
        cur = [line.trim()]
      } else {
        cur.push(line.trim())
      }
    }
    if (cur.length) out.push(cur.join(' '))
    return out
  }

  // Кожен рядок — окремий абзац
  return nonEmpty.map((l) => l.trim())
}

export function parseTxt(buffer: ArrayBuffer, fileName: string): ParsedBook {
  const text = decodeText(new Uint8Array(buffer)).replace(/\r\n?/g, '\n').replace(/­/g, '')
  const { title, author } = titleFromFileName(fileName)
  const paragraphs = splitParagraphs(text)

  const sections: Section[] = []
  const rawToc: RawTocEntry[] = []
  let cur: Section = { blocks: [], chars: [], anchors: new Map() }
  const pushSection = () => {
    if (cur.blocks.length) sections.push(cur)
  }

  for (const raw of paragraphs) {
    const p = raw.replace(/\s+/g, ' ').trim()
    if (!p) continue
    if (isSceneBreak(p)) {
      cur.blocks.push('<hr>')
      cur.chars.push(0)
    } else if (isHeading(p)) {
      pushSection()
      cur = { title: p, blocks: [], chars: [], anchors: new Map() }
      rawToc.push({ title: p, level: 0, section: sections.length })
      cur.blocks.push(`<h2>${escapeHtml(p)}</h2>`)
      cur.chars.push(p.length)
    } else {
      cur.blocks.push(`<p>${escapeHtml(p)}</p>`)
      cur.chars.push(p.length)
    }
  }
  pushSection()

  const assembled = assembleChapters(sections, rawToc, title)
  return {
    title,
    author,
    language: detectLanguage(text.slice(0, 30000)),
    images: new Map(),
    ...assembled,
  }
}
