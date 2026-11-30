/**
 * Посторінкова верстка розділу через CSS-колонки.
 *
 * Розділ — це один довгий блок тексту, який браузер розкладає в колонки шириною
 * з екран. Сторінка N — це просто зсув на N ширин екрана.
 *
 * Позиція в тексті зберігається не як «сторінка 15», а як (блок, символ):
 * після зміни шрифту чи повороту екрана ми знаходимо, на якій сторінці тепер
 * цей символ, — і читач опиняється рівно там, де був.
 */

export interface BlockPoint {
  block: number
  offset: number
}

/** Ширина «кроку» сторінки: ширина колонки + проміжок = ширина області читання */
export interface PageGeometry {
  step: number
}

/** Номер сторінки (колонки), на якій лежить прямокутник */
function columnOf(rect: DOMRect, originLeft: number, step: number): number {
  return Math.floor((rect.left - originLeft + 1) / step)
}

/**
 * Початок розділу на екрані й крок сторінки в екранних пікселях.
 * Якщо читалка зараз анімується зі збільшенням/зменшенням (scale), getBoundingClientRect
 * повертає «стиснуті» розміри — тому крок теж масштабуємо, інакше номер сторінки зсунеться.
 */
function frame(content: HTMLElement, geo: PageGeometry): { origin: number; step: number } {
  const r = content.getBoundingClientRect()
  const scale = content.offsetWidth ? r.width / content.offsetWidth : 1
  return { origin: r.left, step: geo.step * scale }
}

function firstRect(el: Element): DOMRect | null {
  const rects = el.getClientRects()
  return rects.length ? rects[0] : null
}

/** Останній рядок блоку (через Range — так надійно в усіх браузерах, навіть коли блок розірваний між сторінками) */
function lastRect(el: Element): DOMRect | null {
  const range = document.createRange()
  range.selectNodeContents(el)
  const rects = range.getClientRects()
  if (rects.length) return rects[rects.length - 1]
  const own = el.getClientRects()
  return own.length ? own[own.length - 1] : null
}

/** Прямокутник одного символу (null, якщо символ «невидимий», напр. пробіл у кінці рядка) */
function charRect(node: Text, i: number): DOMRect | null {
  const range = document.createRange()
  range.setStart(node, i)
  range.setEnd(node, Math.min(node.length, i + 1))
  const rects = range.getClientRects()
  for (const r of Array.from(rects)) if (r.width > 0 || r.height > 0) return r
  return null
}

function textNodes(el: Element): Text[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const out: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text)
  return out
}

/** Скільки сторінок займає розділ */
export function countPages(content: HTMLElement, geo: PageGeometry): number {
  const last = content.lastElementChild
  if (!last) return 1
  const range = document.createRange()
  range.selectNodeContents(last)
  const rects = range.getClientRects()
  const rect = rects.length ? rects[rects.length - 1] : last.getBoundingClientRect()
  const f = frame(content, geo)
  return Math.max(1, columnOf(rect, f.origin, f.step) + 1)
}

/** Кількість символів перед кожним блоком розділу (для % прогресу) */
export function blockStarts(content: HTMLElement): number[] {
  const starts: number[] = []
  let acc = 0
  for (const el of Array.from(content.children)) {
    starts.push(acc)
    acc += el.textContent?.length ?? 0
  }
  starts.push(acc)
  return starts
}

/** Перший символ, видимий на сторінці `page` */
export function pointAtPage(content: HTMLElement, page: number, geo: PageGeometry): BlockPoint {
  const blocks = content.children
  const n = blocks.length
  if (!n || page <= 0) return { block: 0, offset: 0 }
  const f = frame(content, geo)
  const col = (r: DOMRect | null) => (r ? columnOf(r, f.origin, f.step) : -1)

  // Двійковий пошук першого блоку, що закінчується на цій сторінці або пізніше.
  // (Сторінка може починатися з кінця абзацу, який почався на попередній.)
  let lo = 0
  let hi = n - 1
  let found = n - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (col(lastRect(blocks[mid])) >= page) {
      found = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  const el = blocks[found]
  if (col(firstRect(el)) >= page) return { block: found, offset: 0 }

  // Блок почався на попередній сторінці — шукаємо перший символ на цій
  let offset = 0
  for (const node of textNodes(el)) {
    const lastRect = charRect(node, node.length - 1)
    if (!lastRect || col(lastRect) < page) {
      offset += node.length
      continue
    }
    let a = 0
    let b = node.length - 1
    while (a < b) {
      const m = (a + b) >> 1
      // Невидимі символи (пробіли на зламі рядка) пропускаємо вперед
      let k = m
      let r = charRect(node, k)
      while (!r && k < b) r = charRect(node, ++k)
      if (r && col(r) >= page) b = m
      else a = m + 1
    }
    return { block: found, offset: offset + a }
  }
  // Не знайшли (рідкісний випадок) — наступний блок
  return { block: Math.min(found + 1, n - 1), offset: 0 }
}

/** Сторінка, на якій лежить точка тексту */
export function pageOfPoint(content: HTMLElement, point: BlockPoint, geo: PageGeometry): number {
  const blocks = content.children
  if (!blocks.length) return 0
  const el = blocks[Math.min(Math.max(0, point.block), blocks.length - 1)]
  const f = frame(content, geo)

  if (point.offset > 0) {
    let rest = point.offset
    for (const node of textNodes(el)) {
      if (rest < node.length) {
        const r = charRect(node, rest) ?? charRect(node, Math.max(0, rest - 1))
        if (r) return columnOf(r, f.origin, f.step)
        break
      }
      rest -= node.length
    }
  }
  const r = firstRect(el)
  return r ? columnOf(r, f.origin, f.step) : 0
}
