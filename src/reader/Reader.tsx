/**
 * Читалка (етап 1): посторінкове гортання з ковзанням, тапи по краях,
 * панелі по тапу в центрі, збереження точної позиції.
 * Загин сторінки, «Аа», теми читання, зміст і нотатки — етап 2.
 */
import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { toast } from '../app/ui'
import { ProgressBar } from '../components/ProgressBar'
import { Sheet } from '../components/Sheet'
import { savePosition, setBookStatus } from '../db/books'
import { db } from '../db/db'
import type { Book, BookContent, TextPoint } from '../db/types'
import { clamp, percent } from '../lib/format'
import { blockStarts, countPages, pageOfPoint, pointAtPage, type BlockPoint } from './pagination'
import './reader.css'

type Target = BlockPoint | 'end'

interface Gesture {
  id: number
  x0: number
  y0: number
  t0: number
  dx: number
  axis: 'x' | 'y' | null
}

/** Підставляє справжні адреси картинок розділу (вони лежать в IndexedDB) */
async function loadImages(root: HTMLElement, bookId: string): Promise<string[]> {
  const urls: string[] = []
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-res]'))
  await Promise.all(
    imgs.map(async (img) => {
      const rec = await db.images.get([bookId, img.dataset.res ?? ''])
      if (!rec) return
      const url = URL.createObjectURL(rec.blob)
      urls.push(url)
      img.src = url
      try {
        await img.decode()
      } catch {
        /* пошкоджена картинка — просто пропускаємо */
      }
    }),
  )
  return urls
}

export function Reader({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const [book, setBook] = useState<Book | null>(null)
  const [content, setContent] = useState<BookContent | null>(null)
  const [chapter, setChapter] = useState<{ index: number; html: string } | null>(null)
  const [shown, setShown] = useState(false)
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(1)
  const [progress, setProgress] = useState(0)
  const [bars, setBars] = useState(false)
  const [endSheet, setEndSheet] = useState(false)
  const [closing, setClosing] = useState(false)

  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)

  /**
   * Змінний стан читалки для обробників подій. Зберігаємо в ref, а не в useState,
   * щоб гортання не перемальовувало React-дерево й не залежало від «застарілих» значень.
   */
  const st = useRef({
    loaded: false,
    ready: false,
    step: 0,
    page: 0,
    pages: 1,
    chapter: 0,
    chapterCount: 1,
    point: { chapter: 0, block: 0, offset: 0 } as TextPoint,
    target: { block: 0, offset: 0 } as Target,
    starts: [] as number[],
    chapterBefore: [] as number[],
    total: 1,
    progress: 0,
    status: 'new' as Book['status'],
    saveTimer: 0,
  }).current

  /* ---------- Збереження ---------- */

  const flushSave = () => {
    window.clearTimeout(st.saveTimer)
    if (st.loaded) savePosition(bookId, st.point, st.progress)
  }
  const scheduleSave = () => {
    window.clearTimeout(st.saveTimer)
    st.saveTimer = window.setTimeout(flushSave, 500)
  }
  const persist = () => {
    if (st.loaded) flushSave()
  }

  /* ---------- Верстка й показ сторінок ---------- */

  const updateProgress = () => {
    const atVeryEnd = st.chapter === st.chapterCount - 1 && st.page === st.pages - 1
    const chars = (st.chapterBefore[st.chapter] ?? 0) + (st.starts[st.point.block] ?? 0) + st.point.offset
    st.progress = atVeryEnd ? 1 : Math.min(1, chars / st.total)
    setProgress(st.progress)
  }

  const show = (p: number, animate: boolean) => {
    const ct = contentRef.current
    if (!ct) return
    st.page = p
    setPage(p)
    ct.style.transition = animate ? 'transform 0.36s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none'
    ct.style.transform = `translate3d(${-p * st.step}px, 0, 0)`
  }

  /** Розкладає розділ на сторінки під поточний розмір екрана й відкриває потрібне місце */
  const layout = (target: Target) => {
    const vp = viewportRef.current
    const ct = contentRef.current
    if (!vp || !ct) return
    const width = vp.clientWidth
    const height = vp.clientHeight
    const margin = Math.round(clamp(width * 0.075, 20, 64))
    const column = width - margin * 2
    ct.style.left = `${margin}px`
    ct.style.width = `${column}px`
    ct.style.height = `${height}px`
    ct.style.columnWidth = `${column}px`
    ct.style.columnGap = `${margin * 2}px`
    ct.style.setProperty('--page-h', `${height}px`)

    st.step = width
    st.pages = countPages(ct, { step: width })
    setPages(st.pages)
    st.starts = blockStarts(ct)

    let p: number
    if (target === 'end') {
      p = st.pages - 1
      st.point = { chapter: st.chapter, ...pointAtPage(ct, p, { step: width }) }
    } else {
      p = pageOfPoint(ct, target, { step: width })
      st.point = { chapter: st.chapter, ...target }
    }
    // Надалі (поворот екрана тощо) тримаємося саме цієї точки тексту
    st.target = { block: st.point.block, offset: st.point.offset }
    show(clamp(p, 0, st.pages - 1), false)
    updateProgress()
    scheduleSave()
  }

  /** Перехід на сторінку жестом/тапом: запам'ятовуємо перший символ нової сторінки */
  const turnTo = (p: number) => {
    const ct = contentRef.current
    if (!ct) return
    show(p, true)
    const pt = pointAtPage(ct, p, { step: st.step })
    st.point = { chapter: st.chapter, ...pt }
    st.target = pt
    updateProgress()
    scheduleSave()
  }

  const goChapter = async (index: number, target: Target) => {
    st.ready = false
    st.target = target
    st.chapter = index
    const rec = await db.chapters.get([bookId, index])
    setChapter({ index, html: rec?.html ?? '' })
  }

  const snapBack = () => show(st.page, true)

  const next = () => {
    if (!st.ready) return
    if (st.page < st.pages - 1) return turnTo(st.page + 1)
    if (st.chapter < st.chapterCount - 1) return void goChapter(st.chapter + 1, { block: 0, offset: 0 })
    snapBack()
    if (st.status !== 'finished') setEndSheet(true)
    else toast('Це кінець книжки')
  }

  const prev = () => {
    if (!st.ready) return
    if (st.page > 0) return turnTo(st.page - 1)
    if (st.chapter > 0) return void goChapter(st.chapter - 1, 'end')
    snapBack()
  }

  const close = () => {
    persist()
    setClosing(true)
    window.setTimeout(onClose, 260)
  }

  // Найсвіжіші обробники для слухачів, підписаних один раз
  const api = useRef({ next, prev, close, layout })
  api.current = { next, prev, close, layout }

  /* ---------- Завантаження книжки ---------- */

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [b, c, pos] = await Promise.all([db.books.get(bookId), db.contents.get(bookId), db.positions.get(bookId)])
      if (cancelled) return
      if (!b || !c) {
        toast('Не вдалося відкрити книжку', 'error')
        onClose()
        return
      }
      let acc = 0
      st.chapterBefore = c.chapterChars.map((n) => {
        const before = acc
        acc += n
        return before
      })
      st.total = Math.max(1, acc)
      st.chapterCount = c.chapterChars.length
      st.status = b.status === 'new' ? 'reading' : b.status
      st.loaded = true
      setBook(b)
      setContent(c)
      const index = clamp(pos?.chapter ?? 0, 0, st.chapterCount - 1)
      goChapter(index, { block: pos?.block ?? 0, offset: pos?.offset ?? 0 })
      db.books.update(bookId, { lastOpenedAt: Date.now(), ...(b.status === 'new' ? { status: 'reading' as const } : {}) })
    })()
    return () => {
      cancelled = true
    }
  }, [bookId])

  // Новий розділ: вставляємо текст, вантажимо картинки, верстаємо
  useLayoutEffect(() => {
    const ct = contentRef.current
    if (!chapter || !ct) return
    ct.innerHTML = chapter.html
    let cancelled = false
    let urls: string[] = []
    api.current.layout(st.target)
    loadImages(ct, bookId).then((u) => {
      if (cancelled) {
        u.forEach((url) => URL.revokeObjectURL(url))
        return
      }
      urls = u
      if (u.length) api.current.layout(st.target) // картинки змінили висоту тексту
      st.ready = true
      setShown(true)
    })
    return () => {
      cancelled = true
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [chapter])

  // Поворот екрана / зміна розміру вікна — перерахунок сторінок без втрати місця
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    let w = vp.clientWidth
    let h = vp.clientHeight
    let frame = 0
    const ro = new ResizeObserver(() => {
      if (vp.clientWidth === w && vp.clientHeight === h) return
      w = vp.clientWidth
      h = vp.clientHeight
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (st.ready) api.current.layout(st.target)
      })
    })
    ro.observe(vp)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  // Клавіатура (на комп'ютері) + збереження при згортанні застосунку
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        api.current.next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        api.current.prev()
      } else if (e.key === 'Escape') {
        api.current.close()
      }
    }
    const onVisibility = () => document.visibilityState === 'hidden' && persist()
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', persist)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', persist)
      persist()
    }
  }, [])

  /* ---------- Жести ---------- */

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    gesture.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, axis: null }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    const ct = contentRef.current
    if (!g || g.id !== e.pointerId || !ct) return
    const dx = e.clientX - g.x0
    const dy = e.clientY - g.y0
    if (!g.axis && Math.hypot(dx, dy) > 8) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    if (g.axis !== 'x' || !st.ready) return
    g.dx = dx
    // На самому початку/в кінці книжки — «опір», як у гумки
    const atStart = st.page === 0 && st.chapter === 0 && dx > 0
    const atEnd = st.page === st.pages - 1 && st.chapter === st.chapterCount - 1 && dx < 0
    const shift = atStart || atEnd ? dx / 4 : dx
    ct.style.transition = 'none'
    ct.style.transform = `translate3d(${-st.page * st.step + shift}px, 0, 0)`
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.id !== e.pointerId) return
    if (!g.axis) {
      // Тап: краї — гортання, центр — панелі
      if (bars) return setBars(false)
      const rect = e.currentTarget.getBoundingClientRect()
      const x = (e.clientX - rect.left) / rect.width
      if (x < 0.3) prev()
      else if (x > 0.7) next()
      else setBars(true)
      return
    }
    if (g.axis !== 'x') return
    const velocity = g.dx / Math.max(1, performance.now() - g.t0)
    if (g.dx < -st.step * 0.2 || (g.dx < -20 && velocity < -0.35)) next()
    else if (g.dx > st.step * 0.2 || (g.dx > 20 && velocity > 0.35)) prev()
    else snapBack()
  }

  const onPointerCancel = () => {
    if (gesture.current?.axis === 'x') snapBack()
    gesture.current = null
  }

  const markFinished = async () => {
    setEndSheet(false)
    st.status = 'finished'
    await setBookStatus(bookId, 'finished')
    toast('Вітаємо! Книжку додано до прочитаних', 'success')
  }

  const chapterTitle = (chapter && content?.chapterTitles[chapter.index]) || book?.title || ''

  return (
    <div className={`reader${closing ? ' is-closing' : ''}${bars ? ' bars-visible' : ''}`}>
      <div className="reader__running-head">{chapterTitle}</div>

      <div
        ref={viewportRef}
        className="reader__viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <div ref={contentRef} className={`reader__content${shown ? ' is-shown' : ''}`} lang={book?.language} />
      </div>

      <div className="reader__folio">{shown ? `${page + 1} з ${pages}` : ''}</div>
      {!shown && <div className="reader__loading spinner" aria-label="Завантаження" />}

      <div className="reader__bar reader__bar--top">
        <button className="reader__btn" onClick={close} aria-label="Закрити книжку">
          <X size={22} />
        </button>
        <div className="reader__bar-title">
          <div>{book?.title}</div>
          <div className="reader__bar-sub">{book?.author}</div>
        </div>
        <span className="reader__btn" aria-hidden />
      </div>

      <div className="reader__bar reader__bar--bottom">
        <div className="reader__chapter">{chapterTitle}</div>
        <ProgressBar value={progress} />
        <div className="reader__stats">
          <span>
            Сторінка {page + 1} з {pages} у розділі
          </span>
          <span>{percent(progress)} книжки</span>
        </div>
      </div>

      <Sheet open={endSheet} onClose={() => setEndSheet(false)} title="Кінець книжки">
        <p className="sheet-text">
          Ви дочитали «{book?.title}». Позначити книжку прочитаною? Вона потрапить на полицю «Прочитані».
        </p>
        <div className="sheet-actions">
          <button className="pill pill--block" onClick={markFinished}>
            Позначити прочитаною
          </button>
          <button className="pill pill--block pill--secondary" onClick={() => setEndSheet(false)}>
            Не зараз
          </button>
        </div>
      </Sheet>
    </div>
  )
}
