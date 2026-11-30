/**
 * Рушій читалки: усе, що відбувається зі сторінками, — без React.
 * React-компонент Reader лише створює рушій, передає йому налаштування і показує панелі.
 *
 *  - BaseEngine   — спільне: виділення кольором, закладки, вибір тексту, «N хв до кінця розділу»
 *  - PagedEngine  — посторінкові режими «Загин сторінки» і «Ковзання»
 *  - ScrollEngine — режим «Прокручування» (у scroll.ts)
 */
import type { Highlight as Annotation, TextPoint, TocEntry } from '../db/types'
import { prefersReducedMotion } from '../lib/platform'
import type { ChapterSource } from './chapters'
import { computeCurl, constrain, cornerPoint, curlPoint, type Corner } from './curl'
import { PageLayer } from './layer'
import { caretFromPoint, domToBlockPoint, makeRange, type BlockPoint } from './textpoint'

export interface EngineBook {
  id: string
  language: string
  chapterChars: number[]
  chapterTitles: string[]
  toc: TocEntry[]
}

export interface EngineConfig {
  mode: 'curl' | 'slide' | 'scroll'
  marginFactor: number
  /** Темна тема читання (м'якші тіні загину) */
  dark: boolean
  charsPerMinute: number
}

export interface EngineState {
  point: TextPoint
  chapter: number
  progress: number
  globalPage: number
  globalPages: number
  chapterTitle: string
  minutesLeft: number | null
}

export interface SelectionInfo {
  chapter: number
  start: BlockPoint
  end: BlockPoint
  text: string
  rect: DOMRect
}

export interface EngineCallbacks {
  onState(state: EngineState): void
  onTapCenter(): void
  onEnd(): void
  onTapHighlight(id: string, rect: DOMRect): void
  onSelection(sel: SelectionInfo | null): void
  /** Сторінку прочитано: скільки символів і за скільки мілісекунд (для швидкості читання) */
  onPageRead(chars: number, ms: number): void
}

export interface ReaderEngine {
  open(point: TextPoint): Promise<void>
  goTo(point: TextPoint): Promise<void>
  next(): void
  prev(): void
  relayout(): void
  setConfig(cfg: Partial<EngineConfig>): void
  setHighlights(list: Annotation[]): void
  setBookmarks(list: TextPoint[]): void
  setSearchMark(mark: { chapter: number; start: BlockPoint; end: BlockPoint } | null): void
  setBarsVisible(visible: boolean): void
  /** Початок і кінець поточної сторінки (для закладок) */
  pageRange(): { start: TextPoint; end: TextPoint | null }
  destroy(): void
}

const HIGHLIGHT_NAMES = ['yellow', 'green', 'blue', 'pink', 'purple', 'note', 'search'].map((n) => `abooks-${n}`)

const cmpBlock = (a: BlockPoint, b: BlockPoint) => a.block - b.block || a.offset - b.offset

export abstract class BaseEngine {
  protected highlights: Annotation[] = []
  protected bookmarks: TextPoint[] = []
  protected searchMark: { chapter: number; start: BlockPoint; end: BlockPoint } | null = null
  protected barsVisible = false
  protected chapterBefore: number[]
  protected total: number
  private selTimer = 0

  constructor(
    protected root: HTMLElement,
    protected src: ChapterSource,
    protected book: EngineBook,
    protected cfg: EngineConfig,
    protected cb: EngineCallbacks,
  ) {
    let acc = 0
    this.chapterBefore = book.chapterChars.map((n) => {
      const before = acc
      acc += n
      return before
    })
    this.total = Math.max(1, acc)
    document.addEventListener('selectionchange', this.onSelectionChange)
  }

  /** Розділи, що зараз є в DOM (для малювання виділень) */
  protected abstract contents(): { content: HTMLElement; chapter: number }[]
  /** Розділ, у якому можна виділяти текст */
  protected abstract selectable(): { content: HTMLElement; chapter: number } | null

  setHighlights(list: Annotation[]) {
    this.highlights = list
    this.paint()
  }

  setSearchMark(mark: { chapter: number; start: BlockPoint; end: BlockPoint } | null) {
    this.searchMark = mark
    this.paint()
  }

  setBarsVisible(visible: boolean) {
    this.barsVisible = visible
  }

  /** Малює виділення через CSS Custom Highlight API — текст у DOM не змінюється */
  protected paint() {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined
    if (!registry || typeof Highlight === 'undefined') return
    const groups = new Map<string, Range[]>()
    const push = (name: string, r: Range) => {
      const list = groups.get(name) ?? []
      list.push(r)
      groups.set(name, list)
    }
    for (const { content, chapter } of this.contents()) {
      for (const h of this.highlights) {
        if (h.chapter !== chapter) continue
        const r = makeRange(content, h.start, h.end)
        if (!r) continue
        push(`abooks-${h.color}`, r)
        if (h.note) push('abooks-note', r)
      }
      const m = this.searchMark
      if (m && m.chapter === chapter) {
        const r = makeRange(content, m.start, m.end)
        if (r) push('abooks-search', r)
      }
    }
    for (const name of HIGHLIGHT_NAMES) {
      const ranges = groups.get(name)
      if (ranges?.length) registry.set(name, new Highlight(...ranges))
      else registry.delete(name)
    }
  }

  /** Виділення під пальцем (якщо тапнули по ньому) */
  protected highlightAt(x: number, y: number): { id: string; rect: DOMRect } | null {
    const sel = this.selectable()
    if (!sel || !this.highlights.length) return null
    const caret = caretFromPoint(x, y)
    if (!caret || !sel.content.contains(caret.node)) return null
    const p = domToBlockPoint(sel.content, caret.node, caret.offset)
    if (!p) return null
    for (const h of this.highlights) {
      if (h.chapter === sel.chapter && cmpBlock(h.start, p) <= 0 && cmpBlock(p, h.end) < 0) {
        const r = makeRange(sel.content, h.start, h.end)
        return { id: h.id, rect: r?.getBoundingClientRect() ?? new DOMRect(x, y, 0, 0) }
      }
    }
    return null
  }

  protected hasSelection(): boolean {
    const s = document.getSelection()
    return !!s && !s.isCollapsed
  }

  private onSelectionChange = () => {
    window.clearTimeout(this.selTimer)
    this.selTimer = window.setTimeout(() => this.reportSelection(), 180)
  }

  private reportSelection() {
    const s = document.getSelection()
    const target = this.selectable()
    if (!s || s.isCollapsed || !s.rangeCount || !target) return this.cb.onSelection(null)
    const range = s.getRangeAt(0)
    const { content, chapter } = target
    if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) return this.cb.onSelection(null)
    const start = domToBlockPoint(content, range.startContainer, range.startOffset)
    const end = domToBlockPoint(content, range.endContainer, range.endOffset)
    const text = range.toString().replace(/\s+/g, ' ').trim()
    if (!start || !end || !text) return this.cb.onSelection(null)
    this.cb.onSelection({ chapter, start, end, text, rect: range.getBoundingClientRect() })
  }

  /** Кількість символів до кінця розділу за змістом (або до кінця частини, якщо змісту немає) */
  protected charsToChapterEnd(chapter: number, charsInChapter: number, starts: number[]): number {
    const here = this.chapterBefore[chapter] + charsInChapter
    let target = this.chapterBefore[chapter] + this.book.chapterChars[chapter]
    if (this.book.toc.length) {
      // Найближчий наступний пункт змісту (у сусідніх розділах — їхній початок)
      target = this.total
      for (const e of this.book.toc) {
        const at = this.chapterBefore[e.chapter] + (e.chapter === chapter ? (starts[e.block] ?? 0) : 0)
        if (at > here && at < target) target = at
      }
    }
    return Math.max(0, target - here)
  }

  protected minutesText(chars: number): string {
    const minutes = chars / Math.max(200, this.cfg.charsPerMinute)
    if (chars <= 0) return ''
    if (minutes < 1) return 'менше хвилини до кінця розділу'
    return `${Math.round(minutes)} хв до кінця розділу`
  }

  protected isBookmarked(chapter: number, start: BlockPoint, end: BlockPoint | null): boolean {
    return this.bookmarks.some(
      (b) => b.chapter === chapter && cmpBlock(b, start) >= 0 && (!end || cmpBlock(b, end) < 0),
    )
  }

  destroy() {
    document.removeEventListener('selectionchange', this.onSelectionChange)
    window.clearTimeout(this.selTimer)
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined
    HIGHLIGHT_NAMES.forEach((n) => registry?.delete(n))
  }
}

/* ======================================================================= */

interface Turn {
  dir: 'next' | 'prev'
  turning: PageLayer
  under: PageLayer
  /** 0 — сторінка лежить, 1 — перегорнута */
  t: number
  corner: Corner
  /** Вертикальний зсув кута за пальцем */
  dy: number
  /** Куди анімуємо (для миттєвого завершення) */
  target?: 0 | 1
  commit?: boolean
}

interface Gesture {
  id: number
  x0: number
  y0: number
  t0: number
  moved: boolean
  active: boolean
  blocked: boolean
  mouse: boolean
  selecting: boolean
  dir?: 'next' | 'prev'
  samples: { x: number; t: number }[]
}

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)

export class PagedEngine extends BaseEngine implements ReaderEngine {
  private layers: PageLayer[]
  private cur: PageLayer
  private nb: PageLayer
  private flap: PageLayer
  private shadow: HTMLDivElement
  private W = 1
  private H = 1
  private point: TextPoint = { chapter: 0, block: 0, offset: 0 }
  private turn: Turn | null = null
  private anim = 0
  /** Запобіжник: якщо кадри анімації не малюються (застосунок згорнули), завершити перегортання */
  private animGuard = 0
  private gesture: Gesture | null = null
  private settledAt = performance.now()
  private ro: ResizeObserver
  private destroyed = false

  constructor(root: HTMLElement, src: ChapterSource, book: EngineBook, cfg: EngineConfig, cb: EngineCallbacks) {
    super(root, src, book, cfg, cb)
    root.classList.add('rd-stage--paged')
    this.layers = [new PageLayer(root), new PageLayer(root), new PageLayer(root)]
    ;[this.cur, this.nb, this.flap] = this.layers
    this.shadow = document.createElement('div')
    this.shadow.className = 'rd-shadow'
    root.appendChild(this.shadow)

    root.addEventListener('pointerdown', this.onDown)
    root.addEventListener('pointermove', this.onMove)
    root.addEventListener('pointerup', this.onUp)
    root.addEventListener('pointercancel', this.onCancel)

    let w = root.clientWidth
    let h = root.clientHeight
    let frame = 0
    this.ro = new ResizeObserver(() => {
      if (root.clientWidth === w && root.clientHeight === h) return
      w = root.clientWidth
      h = root.clientHeight
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => this.relayout())
    })
    this.ro.observe(root)
  }

  protected contents() {
    return this.layers.filter((l) => l.chapter >= 0).map((l) => ({ content: l.content, chapter: l.chapter }))
  }

  protected selectable() {
    return this.turn ? null : { content: this.cur.content, chapter: this.cur.chapter }
  }

  /* ---------- Відкриття й переходи ---------- */

  async open(point: TextPoint) {
    await this.src.load(point.chapter)
    if (this.destroyed) return
    this.measure()
    this.point = point
    if (!this.ensure(this.cur, point.chapter)) return
    this.cur.show(this.cur.pageOf(point))
    this.settle(false)
  }

  async goTo(point: TextPoint) {
    this.abortTurn()
    await this.src.load(point.chapter)
    if (this.destroyed) return
    this.point = point
    if (!this.ensure(this.cur, point.chapter)) return
    this.cur.show(this.cur.pageOf(point))
    this.settle(false)
  }

  next() {
    this.auto('next')
  }

  prev() {
    this.auto('prev')
  }

  relayout() {
    this.abortTurn()
    this.measure()
    for (const l of this.layers) l.needsLayout = true
    if (this.cur.chapter < 0) return
    this.cur.layout(this.W, this.H, this.cfg.marginFactor)
    this.cur.show(this.cur.pageOf(this.point))
    this.settle(false)
  }

  setConfig(cfg: Partial<EngineConfig>) {
    const marginChanged = cfg.marginFactor !== undefined && cfg.marginFactor !== this.cfg.marginFactor
    this.cfg = { ...this.cfg, ...cfg }
    if (marginChanged) this.relayout()
    else if (this.cur.chapter >= 0 && !this.turn) this.updateMeta(this.cur)
  }

  setBookmarks(list: TextPoint[]) {
    this.bookmarks = list
    if (this.cur.chapter >= 0 && !this.turn) {
      this.updateMeta(this.cur)
      if (this.nb.chapter >= 0) this.updateMeta(this.nb)
    }
  }

  pageRange() {
    const start = { chapter: this.cur.chapter, ...this.cur.pointAt(this.cur.page) }
    const end =
      this.cur.page < this.cur.pages - 1 ? { chapter: this.cur.chapter, ...this.cur.pointAt(this.cur.page + 1) } : null
    return { start, end }
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.anim)
    window.clearTimeout(this.animGuard)
    this.ro.disconnect()
    this.root.removeEventListener('pointerdown', this.onDown)
    this.root.removeEventListener('pointermove', this.onMove)
    this.root.removeEventListener('pointerup', this.onUp)
    this.root.removeEventListener('pointercancel', this.onCancel)
    this.root.innerHTML = ''
    this.root.classList.remove('rd-stage--paged')
    super.destroy()
  }

  /* ---------- Шари ---------- */

  private measure() {
    this.W = this.root.clientWidth || window.innerWidth
    this.H = this.root.clientHeight || window.innerHeight
  }

  /** Гарантує, що в шарі потрібний розділ і він зверстаний (синхронно, якщо HTML уже в пам'яті) */
  private ensure(layer: PageLayer, chapter: number): boolean {
    const html = this.src.get(chapter)
    if (html === undefined) {
      void this.src.load(chapter)
      return false
    }
    if (layer.setChapter(chapter, html, this.book.language)) {
      layer.layout(this.W, this.H, this.cfg.marginFactor)
      this.watchImages(layer)
    } else if (layer.needsLayout) {
      layer.layout(this.W, this.H, this.cfg.marginFactor)
    }
    return true
  }

  /** Коли картинки розділу завантажаться — перерахувати сторінки */
  private watchImages(layer: PageLayer) {
    const chapter = layer.chapter
    this.src.fillImages(layer.content).then((had) => {
      if (!had || this.destroyed || layer.chapter !== chapter) return
      layer.needsLayout = true
      if (layer === this.cur && !this.turn) {
        layer.layout(this.W, this.H, this.cfg.marginFactor)
        layer.show(layer.pageOf(this.point))
        this.settle(false)
      }
    })
  }

  private nextTarget(): { chapter: number; page: number } | null {
    if (this.cur.page < this.cur.pages - 1) return { chapter: this.cur.chapter, page: this.cur.page + 1 }
    if (this.cur.chapter < this.book.chapterChars.length - 1) return { chapter: this.cur.chapter + 1, page: 0 }
    return null
  }

  private prevTarget(): { chapter: number; page: number } | null {
    if (this.cur.page > 0) return { chapter: this.cur.chapter, page: this.cur.page - 1 }
    if (this.cur.chapter > 0) return { chapter: this.cur.chapter - 1, page: -1 }
    return null
  }

  /** Готує сусідній шар до показу наступної/попередньої сторінки */
  private prepare(dir: 'next' | 'prev'): boolean {
    const target = dir === 'next' ? this.nextTarget() : this.prevTarget()
    if (!target) return false
    if (!this.ensure(this.nb, target.chapter)) {
      void this.src.load(target.chapter).then(() => {
        if (!this.turn && !this.destroyed && dir === 'next') this.prepare('next')
      })
      return false
    }
    this.nb.show(target.page < 0 ? this.nb.pages - 1 : target.page)
    this.updateMeta(this.nb)
    return true
  }

  private updateMeta(layer: PageLayer) {
    const ch = layer.chapter
    if (ch < 0) return
    const start = layer.pointAt(layer.page)
    const inChapter = layer.charsAt(start)
    const perPage = Math.max(150, (this.book.chapterChars[ch] || 1) / layer.pages)
    const page = Math.floor((this.chapterBefore[ch] + inChapter) / perPage) + 1
    const left = String(page)
    const right = this.minutesText(this.charsToChapterEnd(ch, inChapter, layer.starts))
    const hasMarks = this.bookmarks.some((b) => b.chapter === ch)
    const end = hasMarks && layer.page < layer.pages - 1 ? layer.pointAt(layer.page + 1) : null
    layer.setMeta(this.book.chapterTitles[ch] ?? '', left, right, hasMarks && this.isBookmarked(ch, start, end))
  }

  /** Сторінка «лягла»: прибрати ефекти, оновити стан, підготувати сусідню */
  private settle(newPoint: boolean) {
    for (const l of this.layers) l.reset()
    this.shadow.style.visibility = 'hidden'
    if (this.cur.needsLayout) {
      this.cur.layout(this.W, this.H, this.cfg.marginFactor)
      if (!newPoint) this.cur.show(this.cur.pageOf(this.point))
    }
    if (newPoint) this.point = { chapter: this.cur.chapter, ...this.cur.pointAt(this.cur.page) }
    this.cur.setRole('current')
    this.nb.setRole('idle')
    this.flap.setRole('idle')
    this.updateMeta(this.cur)
    this.prepare('next')
    this.src.preload(this.cur.chapter)
    this.paint()
    this.emit()
    this.settledAt = performance.now()
  }

  private emit() {
    const ch = this.cur.chapter
    const start = this.cur.pointAt(this.cur.page)
    const inChapter = this.cur.charsAt(start)
    const atEnd = ch === this.book.chapterChars.length - 1 && this.cur.page === this.cur.pages - 1
    const perPage = Math.max(150, (this.book.chapterChars[ch] || 1) / this.cur.pages)
    const globalPage = Math.floor((this.chapterBefore[ch] + inChapter) / perPage) + 1
    const toEnd = this.charsToChapterEnd(ch, inChapter, this.cur.starts)
    this.cb.onState({
      point: this.point,
      chapter: ch,
      progress: atEnd ? 1 : Math.min(1, (this.chapterBefore[ch] + inChapter) / this.total),
      globalPage,
      globalPages: Math.max(globalPage, Math.ceil(this.total / perPage)),
      chapterTitle: this.book.chapterTitles[ch] ?? '',
      minutesLeft: toEnd > 0 ? toEnd / Math.max(200, this.cfg.charsPerMinute) : null,
    })
  }

  /* ---------- Перегортання ---------- */

  private get mode(): 'curl' | 'slide' {
    if (prefersReducedMotion()) return 'slide'
    return this.cfg.mode === 'curl' ? 'curl' : 'slide'
  }

  private beginTurn(dir: 'next' | 'prev', corner: Corner): boolean {
    if (this.turn || this.cur.chapter < 0) return false
    if (!this.prepare(dir)) return false
    window.getSelection()?.removeAllRanges()
    const turning = dir === 'next' ? this.cur : this.nb
    const under = dir === 'next' ? this.nb : this.cur
    turning.setRole('turning')
    under.setRole('under')
    if (this.mode === 'curl') {
      this.ensure(this.flap, turning.chapter)
      this.flap.show(turning.page)
      this.updateMeta(this.flap)
      this.flap.setRole('flap')
      this.shadow.style.visibility = 'visible'
    }
    this.turn = { dir, turning, under, t: dir === 'next' ? 0 : 1, corner, dy: 0 }
    this.render()
    return true
  }

  /** Малює поточний кадр перегортання */
  private render() {
    const tr = this.turn
    if (!tr) return
    const { W, H } = this
    if (this.mode === 'slide') {
      tr.turning.wrap.style.transform = `translate3d(${(-W * tr.t).toFixed(1)}px, 0, 0)`
      tr.under.wrap.style.transform = `translate3d(${(W * (1 - tr.t)).toFixed(1)}px, 0, 0)`
      return
    }
    const c = cornerPoint(tr.corner, W, H)
    const p = constrain(curlPoint(tr.t, tr.corner, W, H, tr.dy), tr.corner, W, H)
    const f = computeCurl(W, H, c, p, this.cfg.dark)
    if (!f) {
      tr.turning.reset()
      this.flap.wrap.style.transform = 'translate(-200vw, 0)'
      this.shadow.style.opacity = '0'
      return
    }
    for (const [layer, inner, shade] of [
      [tr.turning, f.front, f.frontShade],
      [this.flap, f.flap, f.flapShade],
    ] as const) {
      const s = layer.wrap.style
      s.width = `${f.size}px`
      s.height = `${f.size}px`
      s.transform = f.wrap
      layer.paper.style.transform = inner
      layer.shade.style.background = shade
    }
    this.shadow.style.width = `${f.size}px`
    this.shadow.style.transform = f.shadow
    // Тінь на наступній сторінці поступово зникає, коли сторінка лягає
    this.shadow.style.opacity = String(Math.min(1, (1 - tr.t) * 1.8, tr.t * 6))
  }

  private animateTo(target: 0 | 1, duration: number, easing: (k: number) => number, commit: boolean) {
    const tr = this.turn
    if (!tr) return
    tr.target = target
    tr.commit = commit
    const t0 = tr.t
    const dy0 = tr.dy
    const startTime = performance.now()
    const step = (now: number) => {
      const k = duration > 0 ? Math.min(1, (now - startTime) / duration) : 1
      const e = easing(k)
      tr.t = t0 + (target - t0) * e
      tr.dy = dy0 * (1 - e)
      this.render()
      if (k < 1) this.anim = requestAnimationFrame(step)
      else {
        this.anim = 0
        window.clearTimeout(this.animGuard)
        this.finalize(commit)
      }
    }
    cancelAnimationFrame(this.anim)
    this.anim = requestAnimationFrame(step)
    window.clearTimeout(this.animGuard)
    this.animGuard = window.setTimeout(() => this.finishNow(), duration + 300)
  }

  /** Негайно завершити анімацію (наприклад, коли швидко тапають кілька разів) */
  private finishNow() {
    const tr = this.turn
    if (!this.anim || !tr || tr.target === undefined) return
    cancelAnimationFrame(this.anim)
    window.clearTimeout(this.animGuard)
    this.anim = 0
    tr.t = tr.target
    this.finalize(!!tr.commit)
  }

  /** Скасувати перегортання без анімації */
  private abortTurn() {
    if (!this.turn) return
    cancelAnimationFrame(this.anim)
    window.clearTimeout(this.animGuard)
    this.anim = 0
    this.turn = null
    this.gesture = null
    this.settle(false)
  }

  private finalize(commit: boolean) {
    const tr = this.turn
    this.turn = null
    if (!tr) return
    const readMs = performance.now() - this.settledAt
    const before = this.chapterBefore[this.cur.chapter] + this.cur.charsAt(this.point)
    if (commit) {
      const old = this.cur
      this.cur = this.nb
      this.nb = old
    }
    this.settle(commit)
    if (commit && tr.dir === 'next') {
      const after = this.chapterBefore[this.cur.chapter] + this.cur.charsAt(this.point)
      const chars = after - before
      if (chars > 150 && readMs > 3000 && readMs < 4 * 60 * 1000) this.cb.onPageRead(chars, readMs)
    }
  }

  private auto(dir: 'next' | 'prev') {
    if (this.anim) this.finishNow()
    if (this.turn) return
    if (!this.beginTurn(dir, 'bottom')) {
      if (dir === 'next' && !this.nextTarget()) this.cb.onEnd()
      return
    }
    const curl = this.mode === 'curl'
    this.animateTo(dir === 'next' ? 1 : 0, curl ? 560 : prefersReducedMotion() ? 180 : 320, curl ? easeInOut : easeOut, true)
  }

  /* ---------- Жести ---------- */

  private onDown = (e: PointerEvent) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (this.anim) this.finishNow()
    this.gesture = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      t0: performance.now(),
      moved: false,
      active: false,
      blocked: false,
      mouse: e.pointerType === 'mouse',
      selecting: this.hasSelection(),
      samples: [{ x: e.clientX, t: performance.now() }],
    }
  }

  private onMove = (e: PointerEvent) => {
    const g = this.gesture
    if (!g || g.id !== e.pointerId) return
    const dx = e.clientX - g.x0
    const dy = e.clientY - g.y0
    if (!g.moved && Math.hypot(dx, dy) > 8) g.moved = true
    // Мишею на комп'ютері тягнемо не сторінку, а виділення тексту
    if (g.mouse || g.selecting || g.blocked) return
    if (!g.active) {
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.2) return
      const dir = dx < 0 ? 'next' : 'prev'
      const top = this.root.getBoundingClientRect().top
      const corner: Corner = g.y0 - top < this.H * 0.4 ? 'top' : 'bottom'
      if (!this.beginTurn(dir, corner)) {
        g.blocked = true
        g.dir = dir
        return
      }
      g.active = true
      g.dir = dir
      try {
        this.root.setPointerCapture(e.pointerId)
      } catch {
        /* не критично */
      }
    }
    const tr = this.turn
    if (!tr) return
    const W = this.W
    const raw = this.mode === 'curl' ? (-dx * 0.75) / W : -dx / W
    tr.t = Math.min(1, Math.max(0, g.dir === 'next' ? raw : 1 + raw))
    tr.dy = this.mode === 'curl' ? dy * 0.35 : 0
    this.render()
    const now = performance.now()
    g.samples.push({ x: e.clientX, t: now })
    while (g.samples.length > 2 && now - g.samples[0].t > 100) g.samples.shift()
  }

  private onUp = (e: PointerEvent) => {
    const g = this.gesture
    if (!g || g.id !== e.pointerId) return
    this.gesture = null
    const tr = this.turn
    if (g.active && tr) {
      const first = g.samples[0]
      const v = (e.clientX - first.x) / Math.max(16, performance.now() - first.t) // px/мс, < 0 — вліво
      const flick = 0.35
      const commit =
        tr.dir === 'next' ? v < -flick || (v <= flick && tr.t > 0.4) : v > flick || (v >= -flick && tr.t < 0.6)
      const target: 0 | 1 = (tr.dir === 'next') === commit ? 1 : 0
      const span = this.mode === 'curl' ? 2 * this.W : this.W
      const distance = Math.abs(target - tr.t) * span
      // Чим швидше палець, тим швидше сторінка догортається
      const speed = Math.max(Math.abs(v) * (this.mode === 'curl' ? 1.6 : 1), 1.2)
      const duration = Math.min(480, Math.max(140, distance / speed))
      this.animateTo(target, duration, easeOut, commit)
      return
    }
    if (g.blocked && g.dir === 'next' && !this.nextTarget()) {
      this.cb.onEnd()
      return
    }
    if (!g.moved && performance.now() - g.t0 < 450 && !g.selecting) this.tap(e.clientX, e.clientY)
  }

  private onCancel = (e: PointerEvent) => {
    const g = this.gesture
    if (!g || g.id !== e.pointerId) return
    this.gesture = null
    if (g.active && this.turn) {
      const target: 0 | 1 = this.turn.dir === 'next' ? 0 : 1
      this.animateTo(target, 220, easeOut, false)
    }
  }

  private tap(x: number, y: number) {
    if (this.barsVisible) return this.cb.onTapCenter()
    const hl = this.highlightAt(x, y)
    if (hl) return this.cb.onTapHighlight(hl.id, hl.rect)
    const rect = this.root.getBoundingClientRect()
    const rx = (x - rect.left) / rect.width
    if (rx < 0.28) this.auto('prev')
    else if (rx > 0.72) this.auto('next')
    else this.cb.onTapCenter()
  }
}

