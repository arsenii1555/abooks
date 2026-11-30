/**
 * Перетворення HTML/XHTML будь-якої книжки у внутрішній формат ABooks.
 *
 * Результат — «плаский» список блоків без вкладеності:
 *   <p>, <h1>-<h3>, <pre>, <figure><img></figure>, <hr>
 * Усередині блоків лишаються тільки прості теги: em, strong, sup, sub, s, u, small, code, br, img.
 * Усі стилі, скрипти, шрифти й зайві атрибути джерела відкидаються — за вигляд відповідає читалка.
 *
 * Завдяки пласкій структурі точна позиція в тексті — це просто
 * (номер блоку, номер символу в блоці), і вона не залежить від шрифту чи розміру екрана.
 */
import { isSceneBreak } from './headings'
import type { Section } from './model'

const SKIP = new Set([
  'script', 'style', 'head', 'title', 'meta', 'link', 'noscript', 'template', 'iframe', 'object',
  'embed', 'video', 'audio', 'canvas', 'button', 'input', 'select', 'textarea', 'form', 'map', 'area', 'math',
])

/** Блоки, що містять лише рядковий текст */
const LEAF_BLOCKS = new Set([
  'p', 'li', 'dt', 'dd', 'td', 'th', 'pre', 'figcaption', 'caption', 'summary', 'legend', 'address',
])

const HEADINGS: Record<string, string> = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3' }

/** Контейнери, які ми «розгортаємо», забираючи їхні блоки */
const CONTAINERS = new Set([
  'html', 'body', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'blockquote', 'ul', 'ol',
  'dl', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'figure', 'center', 'nav', 'hgroup', 'details', 'fieldset',
  'dialog', 'menu',
])

const XLINK = 'http://www.w3.org/1999/xlink'

/** Контекст оформлення, що успадковується від контейнерів */
interface Ctx {
  quote?: boolean
  poem?: boolean
  epigraph?: boolean
  center?: boolean
}

export interface ExtractOptions {
  /** Перетворює src зображення на ключ ресурсу (або null, якщо картинки немає) */
  resolveImage?: (src: string) => string | null
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;')
}

function nameOf(el: Element): string {
  return el.localName.toLowerCase()
}

function isBlockName(n: string): boolean {
  return LEAF_BLOCKS.has(n) || CONTAINERS.has(n) || n in HEADINGS || n === 'hr'
}

function hasBlockDescendant(el: Element): boolean {
  for (const c of Array.from(el.children)) {
    if (isBlockName(nameOf(c)) || hasBlockDescendant(c)) return true
  }
  return false
}

function hasText(n: Node): boolean {
  if (n.nodeType === Node.TEXT_NODE || n.nodeType === Node.CDATA_SECTION_NODE) {
    return /\S/.test(n.nodeValue ?? '')
  }
  if (n.nodeType === Node.ELEMENT_NODE) {
    const name = nameOf(n as Element)
    if (name === 'img' || name === 'image' || name === 'svg') return true
    return Array.from(n.childNodes).some(hasText)
  }
  return false
}

function attrs(el: Element) {
  return {
    cls: (el.getAttribute('class') ?? '').toLowerCase(),
    style: (el.getAttribute('style') ?? '').toLowerCase().replace(/\s+/g, ''),
    align: (el.getAttribute('align') ?? '').toLowerCase(),
  }
}

/** Рядковий тег, у який перетворюємо елемент джерела (або null — просто «розгорнути») */
function inlineTag(el: Element, name: string): { open: string; close: string } | null {
  const simple = (t: string) => ({ open: t, close: t })
  switch (name) {
    case 'em':
    case 'i':
    case 'cite':
    case 'dfn':
    case 'var':
    case 'emphasis':
      return simple('em')
    case 'strong':
    case 'b':
      return simple('strong')
    case 'sup':
    case 'sub':
    case 'u':
    case 'small':
    case 'code':
      return simple(name)
    case 's':
    case 'strike':
    case 'del':
    case 'strikethrough':
      return simple('s')
    case 'tt':
    case 'kbd':
    case 'samp':
      return simple('code')
    case 'span':
    case 'font': {
      const { cls, style } = attrs(el)
      if (style.includes('font-style:italic') || /\b(italic|ital|emph)\b/.test(cls)) return simple('em')
      if (/font-weight:(bold|[6-9]00)/.test(style) || /\b(bold|strong)\b/.test(cls)) return simple('strong')
      if (style.includes('small-caps') || /\b(sc|smallcaps|small-caps)\b/.test(cls)) {
        return { open: 'span class="sc"', close: 'span' }
      }
      return null
    }
    default:
      return null
  }
}

export function extractSection(root: Element, opts: ExtractOptions = {}): Section {
  const out: Section = { blocks: [], chars: [], anchors: new Map() }

  const emit = (html: string, chars: number) => {
    out.blocks.push(html)
    out.chars.push(chars)
  }

  /** Запам'ятовує id елемента як «якір» на наступний блок */
  const noteId = (el: Element) => {
    const id = el.getAttribute('id')
    if (id && !out.anchors.has(id)) out.anchors.set(id, out.blocks.length)
  }

  const imageKey = (el: Element): string | null => {
    if (!opts.resolveImage) return null
    let target: Element | undefined = el
    if (nameOf(el) === 'svg') target = el.getElementsByTagNameNS('*', 'image')[0]
    if (!target) return null
    const src =
      nameOf(target) === 'img'
        ? target.getAttribute('src')
        : target.getAttributeNS(XLINK, 'href') ?? target.getAttribute('xlink:href') ?? target.getAttribute('href')
    return src ? opts.resolveImage(src) : null
  }

  /**
   * Серіалізує рядковий вміст блоку: схлопує пробіли так само, як це робить браузер,
   * і рахує символи — щоб позиція в тексті збігалася з тим, що побачить читалка.
   */
  const serializeInline = (nodes: ArrayLike<Node>, pre: boolean) => {
    const tokens: string[] = []
    let chars = 0
    let text = ''
    let lastSpace = true
    let lastTextToken = -1

    const pushText = (raw: string) => {
      let s = raw.replace(/[­﻿​]/g, '')
      if (!pre) {
        s = s.replace(/[\t\n\r\f ]+/g, ' ')
        if (lastSpace && s.startsWith(' ')) s = s.slice(1)
      }
      if (!s) return
      lastSpace = /\s$/.test(s)
      chars += s.length
      if (text.length < 300) text += s
      tokens.push(escapeHtml(s))
      lastTextToken = tokens.length - 1
    }

    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
        pushText(node.nodeValue ?? '')
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const el = node as Element
      const name = nameOf(el)
      noteId(el)
      if (SKIP.has(name)) return
      if (name === 'br') {
        tokens.push('<br>')
        lastSpace = true
        return
      }
      if (name === 'img' || name === 'image' || name === 'svg') {
        const key = imageKey(el)
        if (key) tokens.push(`<img class="inline" data-res="${escapeAttr(key)}" alt="">`)
        return
      }
      const tag = inlineTag(el, name)
      if (tag) tokens.push(`<${tag.open}>`)
      el.childNodes.forEach(visit)
      if (tag) tokens.push(`</${tag.close}>`)
    }

    Array.from(nodes).forEach(visit)

    // Прибираємо кінцевий пробіл, як це робить браузер
    if (!pre && lastSpace && lastTextToken >= 0 && tokens[lastTextToken].endsWith(' ')) {
      tokens[lastTextToken] = tokens[lastTextToken].slice(0, -1)
      chars--
    }
    return { html: tokens.join(''), chars, text: text.trim() }
  }

  const blockClasses = (el: Element | null, name: string, ctx: Ctx): string => {
    const a = el ? attrs(el) : { cls: '', style: '', align: '' }
    const list: string[] = []
    if (ctx.quote) list.push('quote')
    if (ctx.poem || /poem|verse|stanza|stih/.test(a.cls)) list.push('poem')
    if (ctx.epigraph || /epigraph/.test(a.cls)) list.push('epigraph')
    if (ctx.center || a.align === 'center' || a.style.includes('text-align:center') || /\bcent(er|re)/.test(a.cls)) {
      list.push('center')
    } else if (a.align === 'right' || a.style.includes('text-align:right') || /\bright\b/.test(a.cls)) {
      list.push('right')
    }
    if (name === 'li') list.push('li')
    if (/no-?indent|noind/.test(a.cls)) list.push('noindent')
    return list.join(' ')
  }

  const childCtx = (el: Element, name: string, ctx: Ctx): Ctx => {
    const a = attrs(el)
    return {
      quote: ctx.quote || name === 'blockquote',
      poem: ctx.poem || /poem|verse|stanza/.test(a.cls),
      epigraph: ctx.epigraph || /epigraph/.test(a.cls),
      center: ctx.center || name === 'center' || a.align === 'center' || a.style.includes('text-align:center'),
    }
  }

  /** Виводить блок тексту (абзац, заголовок…) */
  const emitText = (nodes: ArrayLike<Node>, name: string, el: Element | null, ctx: Ctx) => {
    const isPre = name === 'pre'
    const r = serializeInline(nodes, isPre)
    const hasImg = r.html.includes('<img')
    if (r.chars === 0 && !hasImg) return // порожні абзаци-«відступи» не потрібні
    if (!hasImg && !HEADINGS[name] && r.chars <= 60 && isSceneBreak(r.text)) {
      emit('<hr>', 0)
      return
    }
    if (r.chars === 0 && hasImg) {
      // Абзац лише з картинкою — це ілюстрація
      emit(`<figure>${r.html.replace(/ class="inline"/g, '')}</figure>`, 0)
      return
    }
    const tag = HEADINGS[name] ?? (isPre ? 'pre' : 'p')
    const cls = HEADINGS[name] ? '' : blockClasses(el, name, ctx)
    emit(`<${tag}${cls ? ` class="${cls}"` : ''}>${r.html}</${tag}>`, r.chars)
    if (HEADINGS[name] && !out.title && r.text) out.title = r.text.slice(0, 200)
  }

  const walk = (container: Element, ctx: Ctx) => {
    let buffer: Node[] = []
    const flush = () => {
      if (!buffer.length) return
      const nodes = buffer
      buffer = []
      if (nodes.some(hasText)) emitText(nodes, 'p', null, ctx)
    }

    for (const child of Array.from(container.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) {
        buffer.push(child)
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const el = child as Element
      const name = nameOf(el)
      if (SKIP.has(name)) continue

      if (name === 'br') {
        buffer.push(el)
      } else if (name === 'hr') {
        flush()
        noteId(el)
        emit('<hr>', 0)
      } else if (name === 'img' || name === 'image' || name === 'svg') {
        if (buffer.some(hasText)) {
          buffer.push(el) // картинка посеред тексту
        } else {
          flush()
          noteId(el)
          const key = imageKey(el)
          if (key) emit(`<figure><img data-res="${escapeAttr(key)}" alt=""></figure>`, 0)
        }
      } else if (name in HEADINGS || LEAF_BLOCKS.has(name)) {
        flush()
        if (hasBlockDescendant(el)) {
          noteId(el)
          walk(el, childCtx(el, name, ctx))
        } else {
          noteId(el)
          emitText(el.childNodes, name, el, ctx)
        }
      } else if (CONTAINERS.has(name) || hasBlockDescendant(el)) {
        flush()
        noteId(el)
        walk(el, childCtx(el, name, ctx))
      } else {
        buffer.push(el) // рядковий елемент: span, a, em…
      }
    }
    flush()
  }

  walk(root, {})
  return out
}
