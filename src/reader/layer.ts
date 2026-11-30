/**
 * Шар-сторінка: повноекранний «аркуш» з назвою розділу вгорі, текстом і номером сторінки внизу.
 * Читалка тримає три такі шари: поточну сторінку, сусідню (наступну/попередню) і зворот загину.
 */
import { blockStarts, countPages, pageOfPoint, pointAtPage, type BlockPoint } from './pagination'

function div(className: string, parent: HTMLElement): HTMLDivElement {
  const d = document.createElement('div')
  d.className = className
  parent.appendChild(d)
  return d
}

export class PageLayer {
  /** Обгортка-«ножиці» (під час загину повертається й обрізає сторінку по лінії згину) */
  readonly wrap: HTMLDivElement
  /** Сам аркуш */
  readonly paper: HTMLDivElement
  readonly win: HTMLDivElement
  /** Розділ, розкладений у колонки-сторінки */
  readonly content: HTMLDivElement
  /** Напівпрозорий «папір» поверх тексту (для звороту сторінки) */
  readonly veil: HTMLDivElement
  /** Градієнт затінення під час загину */
  readonly shade: HTMLDivElement
  private head: HTMLDivElement
  private folioLeft: HTMLDivElement
  private folioRight: HTMLDivElement
  private ribbon: HTMLDivElement

  chapter = -1
  pages = 1
  page = 0
  step = 1
  starts: number[] = [0]
  needsLayout = true

  constructor(parent: HTMLElement) {
    this.wrap = div('rd-wrap', parent)
    this.paper = div('rd-paper', this.wrap)
    this.head = div('rd-head', this.paper)
    this.win = div('rd-win', this.paper)
    this.content = div('rd-text', this.win)
    const foot = div('rd-foot', this.paper)
    this.folioLeft = div('rd-folio', foot)
    this.folioRight = div('rd-folio', foot)
    this.ribbon = div('rd-ribbon', this.paper)
    this.veil = div('rd-veil', this.paper)
    this.shade = div('rd-shade', this.paper)
  }

  /** Вставляє HTML розділу (якщо в шарі інший розділ). Повертає true, якщо вміст змінився. */
  setChapter(index: number, html: string, lang: string): boolean {
    if (this.chapter === index) return false
    this.content.innerHTML = html
    this.content.lang = lang
    this.chapter = index
    this.page = 0
    this.needsLayout = true
    return true
  }

  /** Розкладає розділ на сторінки під розмір екрана */
  layout(width: number, height: number, marginFactor: number) {
    this.paper.style.width = `${width}px`
    this.paper.style.height = `${height}px`
    const w = this.win.clientWidth
    const h = this.win.clientHeight
    const margin = Math.round(Math.min(Math.max(w * marginFactor, 16), 90))
    const column = Math.max(100, w - margin * 2)
    const s = this.content.style
    s.left = `${margin}px`
    s.width = `${column}px`
    s.height = `${h}px`
    s.columnWidth = `${column}px`
    s.columnGap = `${margin * 2}px`
    s.setProperty('--page-h', `${h}px`)
    this.step = w
    this.pages = countPages(this.content, { step: w })
    this.starts = blockStarts(this.content)
    this.needsLayout = false
    this.show(Math.min(this.page, this.pages - 1))
  }

  show(page: number) {
    this.page = Math.max(0, Math.min(page, this.pages - 1))
    this.content.style.transform = `translate3d(${-this.page * this.step}px, 0, 0)`
  }

  pointAt(page: number): BlockPoint {
    return pointAtPage(this.content, page, { step: this.step })
  }

  pageOf(point: BlockPoint): number {
    return pageOfPoint(this.content, point, { step: this.step })
  }

  /** Кількість символів від початку розділу до точки */
  charsAt(p: BlockPoint): number {
    return (this.starts[p.block] ?? this.starts[this.starts.length - 1] ?? 0) + p.offset
  }

  setMeta(head: string, left: string, right: string, bookmarked: boolean) {
    if (this.head.textContent !== head) this.head.textContent = head
    if (this.folioLeft.textContent !== left) this.folioLeft.textContent = left
    if (this.folioRight.textContent !== right) this.folioRight.textContent = right
    this.ribbon.classList.toggle('is-on', bookmarked)
  }

  /** Знімає всі трансформації загину/ковзання */
  reset() {
    this.wrap.style.transform = ''
    this.wrap.style.width = ''
    this.wrap.style.height = ''
    this.paper.style.transform = ''
    this.shade.style.background = ''
  }

  setRole(role: 'current' | 'under' | 'turning' | 'flap' | 'idle') {
    this.wrap.className = `rd-wrap is-${role}`
  }
}
