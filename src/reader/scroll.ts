/**
 * Режим «Прокручування»: розділ — одна довга сторінка, яку гортають вертикально.
 * Наприкінці розділу — кнопка переходу до наступного.
 */
import type { TextPoint } from '../db/types'
import type { ChapterSource } from './chapters'
import { BaseEngine, type EngineBook, type EngineCallbacks, type EngineConfig, type ReaderEngine } from './engine'
import { blockStarts } from './pagination'
import { blockPointToDom, type BlockPoint } from './textpoint'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement) {
  const e = document.createElement(tag)
  e.className = className
  parent.appendChild(e)
  return e
}

export class ScrollEngine extends BaseEngine implements ReaderEngine {
  private scroller: HTMLDivElement
  private flow: HTMLDivElement
  private head: HTMLDivElement
  private folio: HTMLDivElement
  private prevBtn: HTMLButtonElement
  private nextBtn: HTMLButtonElement
  private chapter = -1
  private starts: number[] = [0]
  private point: TextPoint = { chapter: 0, block: 0, offset: 0 }
  private frame = 0
  private down: { x: number; y: number; t: number; selecting: boolean } | null = null
  private destroyed = false

  constructor(root: HTMLElement, src: ChapterSource, book: EngineBook, cfg: EngineConfig, cb: EngineCallbacks) {
    super(root, src, book, cfg, cb)
    root.classList.add('rd-stage--scroll')
    this.scroller = el('div', 'rd-scroller', root)
    const inner = el('div', 'rd-scroll-inner', this.scroller)
    this.prevBtn = el('button', 'rd-chapter-btn', inner)
    this.flow = el('div', 'rd-text rd-flow', inner)
    this.nextBtn = el('button', 'rd-chapter-btn', inner)
    this.head = el('div', 'rd-head rd-head--fixed', root)
    this.folio = el('div', 'rd-folio rd-folio--fixed', root)

    this.prevBtn.addEventListener('click', () => this.goChapter(this.chapter - 1, 'end'))
    this.nextBtn.addEventListener('click', () => {
      if (this.chapter < this.book.chapterChars.length - 1) this.goChapter(this.chapter + 1, 'start')
      else this.cb.onEnd()
    })
    this.scroller.addEventListener('scroll', this.onScroll, { passive: true })
    this.scroller.addEventListener('pointerdown', this.onDown)
    this.scroller.addEventListener('pointerup', this.onUp)
    this.applyMargins()
  }

  protected contents() {
    return this.chapter >= 0 ? [{ content: this.flow, chapter: this.chapter }] : []
  }

  protected selectable() {
    return this.chapter >= 0 ? { content: this.flow, chapter: this.chapter } : null
  }

  private applyMargins() {
    this.scroller.style.setProperty('--rd-margin', `${Math.round(Math.min(Math.max(window.innerWidth * this.cfg.marginFactor, 16), 90))}px`)
  }

  async open(point: TextPoint) {
    await this.load(point.chapter)
    this.scrollToPoint(point)
  }

  async goTo(point: TextPoint) {
    if (point.chapter !== this.chapter) await this.load(point.chapter)
    this.scrollToPoint(point)
  }

  private async goChapter(index: number, where: 'start' | 'end') {
    if (index < 0 || index >= this.book.chapterChars.length) return
    await this.load(index)
    if (where === 'start') this.scrollToPoint({ chapter: index, block: 0, offset: 0 })
    else this.scroller.scrollTop = this.scroller.scrollHeight
  }

  private async load(index: number) {
    const html = await this.src.load(index)
    if (this.destroyed) return
    this.flow.innerHTML = html
    this.flow.lang = this.book.language
    this.chapter = index
    this.starts = blockStarts(this.flow)
    const titles = this.book.chapterTitles
    this.prevBtn.hidden = index === 0
    this.prevBtn.textContent = index > 0 ? `Попередній розділ: ${titles[index - 1] || index}` : ''
    const last = index === this.book.chapterChars.length - 1
    this.nextBtn.textContent = last ? 'Кінець книжки' : `Далі: ${titles[index + 1] || 'наступний розділ'}`
    this.head.textContent = titles[index] ?? ''
    this.paint()
    this.src.preload(index)
    void this.src.fillImages(this.flow).then((had) => {
      if (had && this.chapter === index) {
        this.starts = blockStarts(this.flow)
        this.scrollToPoint(this.point)
      }
    })
  }

  private scrollToPoint(p: TextPoint) {
    this.point = p
    const dom = blockPointToDom(this.flow, p)
    const top = this.scroller.getBoundingClientRect().top
    const pad = parseFloat(getComputedStyle(this.scroller).paddingTop) || 0
    let y = 0
    if (dom) {
      if (p.offset > 0 && dom.node.nodeType === Node.TEXT_NODE) {
        const r = document.createRange()
        r.setStart(dom.node, dom.offset)
        r.setEnd(dom.node, Math.min((dom.node as Text).length, dom.offset + 1))
        y = (r.getClientRects()[0]?.top ?? 0) - top + this.scroller.scrollTop - pad
      } else {
        const blockEl = this.flow.children[p.block] as HTMLElement | undefined
        y = blockEl ? blockEl.getBoundingClientRect().top - top + this.scroller.scrollTop - pad : 0
      }
    }
    this.scroller.scrollTop = Math.max(0, y)
    this.emit()
  }

  /** Перший видимий символ */
  private pointAtTop(): BlockPoint {
    const blocks = this.flow.children
    const viewTop = this.scroller.getBoundingClientRect().top + (parseFloat(getComputedStyle(this.scroller).paddingTop) || 0)
    let lo = 0
    let hi = blocks.length - 1
    let found = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (blocks[mid].getBoundingClientRect().bottom > viewTop + 1) {
        found = mid
        hi = mid - 1
      } else lo = mid + 1
    }
    const blockEl = blocks[found]
    if (!blockEl || blockEl.getBoundingClientRect().top >= viewTop - 1) return { block: found, offset: 0 }
    // Абзац почався вище — шукаємо перший рядок, що видно
    const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT)
    let offset = 0
    const range = document.createRange()
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      for (let i = 0; i < n.length; i += 8) {
        range.setStart(n, i)
        range.setEnd(n, Math.min(n.length, i + 1))
        const r = range.getClientRects()[0]
        if (r && r.top >= viewTop - 2) return { block: found, offset: offset + i }
      }
      offset += n.length
    }
    return { block: found, offset: 0 }
  }

  private onScroll = () => {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (this.chapter < 0) return
      this.point = { chapter: this.chapter, ...this.pointAtTop() }
      this.emit()
    })
  }

  private emit() {
    const ch = this.chapter
    const inChapter = (this.starts[this.point.block] ?? 0) + this.point.offset
    const atEnd =
      ch === this.book.chapterChars.length - 1 &&
      this.scroller.scrollTop + this.scroller.clientHeight >= this.scroller.scrollHeight - 4
    const progress = atEnd ? 1 : Math.min(1, (this.chapterBefore[ch] + inChapter) / this.total)
    const perPage = 1400
    const globalPage = Math.floor((this.chapterBefore[ch] + inChapter) / perPage) + 1
    const toEnd = this.charsToChapterEnd(ch, inChapter, this.starts)
    this.folio.textContent = `${Math.round(progress * 100)}%${toEnd > 0 ? ' · ' + this.minutesText(toEnd) : ''}`
    this.cb.onState({
      point: this.point,
      chapter: ch,
      progress,
      globalPage,
      globalPages: Math.max(globalPage, Math.ceil(this.total / perPage)),
      chapterTitle: this.book.chapterTitles[ch] ?? '',
      minutesLeft: toEnd > 0 ? toEnd / Math.max(200, this.cfg.charsPerMinute) : null,
    })
  }

  next() {
    const s = this.scroller
    if (s.scrollTop + s.clientHeight >= s.scrollHeight - 4) {
      if (this.chapter < this.book.chapterChars.length - 1) void this.goChapter(this.chapter + 1, 'start')
      else this.cb.onEnd()
    } else s.scrollBy({ top: s.clientHeight - 60, behavior: 'smooth' })
  }

  prev() {
    const s = this.scroller
    if (s.scrollTop <= 2) void this.goChapter(this.chapter - 1, 'end')
    else s.scrollBy({ top: -(s.clientHeight - 60), behavior: 'smooth' })
  }

  relayout() {
    this.applyMargins()
    if (this.chapter >= 0) {
      this.starts = blockStarts(this.flow)
      this.scrollToPoint(this.point)
    }
  }

  setConfig(cfg: Partial<EngineConfig>) {
    const marginChanged = cfg.marginFactor !== undefined && cfg.marginFactor !== this.cfg.marginFactor
    this.cfg = { ...this.cfg, ...cfg }
    if (marginChanged) this.relayout()
  }

  setBookmarks(list: TextPoint[]) {
    this.bookmarks = list
  }

  pageRange() {
    return { start: this.point, end: null }
  }

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), selecting: this.hasSelection() }
  }

  private onUp = (e: PointerEvent) => {
    const d = this.down
    this.down = null
    if (!d || d.selecting) return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 450) return
    if ((e.target as HTMLElement).closest('button')) return
    if (this.barsVisible) return this.cb.onTapCenter()
    const hl = this.highlightAt(e.clientX, e.clientY)
    if (hl) return this.cb.onTapHighlight(hl.id, hl.rect)
    this.cb.onTapCenter()
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.frame)
    this.scroller.removeEventListener('scroll', this.onScroll)
    this.root.innerHTML = ''
    this.root.classList.remove('rd-stage--scroll')
    super.destroy()
  }
}
