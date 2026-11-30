/**
 * Перетворення між точкою тексту (блок + символ) і місцем у DOM.
 * Використовується для виділень, пошуку, закладок і тапів по тексту.
 */
import type { TextPoint } from '../db/types'

export interface BlockPoint {
  block: number
  offset: number
}

export function comparePoints(a: TextPoint, b: TextPoint): number {
  return a.chapter - b.chapter || a.block - b.block || a.offset - b.offset
}

/** Місце в DOM (вузол + зсув) → точка тексту відносно розділу `content` */
export function domToBlockPoint(content: HTMLElement, node: Node, offset: number): BlockPoint | null {
  let blockEl: Node | null = node
  while (blockEl && blockEl.parentNode !== content) blockEl = blockEl.parentNode
  if (!blockEl || blockEl === content) return null
  const block = Array.prototype.indexOf.call(content.children, blockEl)
  if (block < 0) return null
  const range = document.createRange()
  range.setStart(blockEl, 0)
  try {
    range.setEnd(node, offset)
  } catch {
    return { block, offset: 0 }
  }
  return { block, offset: range.toString().length }
}

/** Точка тексту → місце в DOM */
export function blockPointToDom(content: HTMLElement, p: BlockPoint): { node: Node; offset: number } | null {
  const el = content.children[p.block]
  if (!el) return null
  let rest = p.offset
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let last: Text | null = null
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (rest <= n.length) return { node: n, offset: rest }
    rest -= n.length
    last = n
  }
  return last ? { node: last, offset: last.length } : { node: el, offset: 0 }
}

export function makeRange(content: HTMLElement, start: BlockPoint, end: BlockPoint): Range | null {
  const a = blockPointToDom(content, start)
  const b = blockPointToDom(content, end)
  if (!a || !b) return null
  try {
    const range = document.createRange()
    range.setStart(a.node, a.offset)
    range.setEnd(b.node, b.offset)
    return range
  } catch {
    return null
  }
}

/** Символ під пальцем (Safari/Chrome — caretRangeFromPoint, Firefox — caretPositionFromPoint) */
export function caretFromPoint(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    return p ? { node: p.offsetNode, offset: p.offset } : null
  }
  const r = document.caretRangeFromPoint?.(x, y)
  return r ? { node: r.startContainer, offset: r.startOffset } : null
}

/**
 * Пошук без урахування регістру і ё/е, ґ/г, ї/і. Перетворення зберігає довжину рядка,
 * тож позиція знайденого збігається з позицією в оригінальному тексті.
 */
export function foldForSearch(s: string): string {
  let out = ''
  for (const ch of s) {
    let c = ch.toLowerCase()
    if (c.length !== ch.length) c = ch
    if (c === 'ё') c = 'е'
    else if (c === 'ґ') c = 'г'
    else if (c === 'ї') c = 'і'
    out += c
  }
  return out
}

/** Тексти блоків розділу (без тегів) */
export function blockTexts(html: string): string[] {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  return Array.from(tpl.content.children, (el) => el.textContent ?? '')
}
