/**
 * Читалка: React-оболонка навколо рушія сторінок (engine.ts / scroll.ts).
 * Тут — завантаження книжки, панелі, аркуші «Аа», змісту й пошуку, виділення,
 * збереження позиції та анімації відкриття/закриття книжки.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { Bookmark, List, Search, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useSettings } from '../app/settings'
import { restoreThemeColor, setThemeColor, useResolvedTheme } from '../app/theme'
import { toast, useUI } from '../app/ui'
import { Sheet } from '../components/Sheet'
import { addBookmark, addHighlight, deleteBookmarks, deleteHighlight, updateHighlight } from '../db/annotations'
import { savePosition, setBookStatus } from '../db/books'
import { db } from '../db/db'
import type { Book, BookContent, Highlight, HighlightColor, TextPoint } from '../db/types'
import { clamp, percent } from '../lib/format'
import { prefersReducedMotion } from '../lib/platform'
import { ChapterSource } from './chapters'
import {
  PagedEngine,
  type EngineBook,
  type EngineCallbacks,
  type EngineConfig,
  type EngineState,
  type ReaderEngine,
  type SelectionInfo,
} from './engine'
import { ReadingTracker } from '../stats/tracker'
import { ScanStage } from './ScanStage'
import { ScrollEngine } from './scroll'
import { blockTexts, comparePoints } from './textpoint'
import { effectiveReadingTheme, MARGIN_FACTOR, readerStyleVars, waitForFont } from './themes'
import { HighlightToolbar, NoteSheet } from './ui/HighlightTools'
import { copyText, NavSheet } from './ui/NavSheet'
import { SearchSheet, type SearchHit } from './ui/SearchSheet'
import { SettingsSheet } from './ui/SettingsSheet'
import './reader.css'

type SheetName = 'aa' | 'nav' | 'search' | 'end' | null

/** Обкладинка цієї книжки, видима зараз у бібліотеці (куди «повернеться» сторінка при закритті) */
function findCover(bookId: string, preferred: HTMLElement | null): HTMLElement | null {
  const onScreen = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && !el.closest('.screen:not(.is-active)')
  }
  if (preferred && document.contains(preferred) && preferred.dataset.bookId === bookId && onScreen(preferred)) return preferred
  const all = Array.from(document.querySelectorAll<HTMLElement>(`.tabs .cover[data-book-id="${CSS.escape(bookId)}"]`))
  return all.find(onScreen) ?? null
}

function rectTransform(r: DOMRect): string {
  return `translate(${r.left}px, ${r.top}px) scale(${r.width / window.innerWidth}, ${r.height / window.innerHeight})`
}

export function Reader({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const prefs = useSettings((s) => s.reader)
  const setReader = useSettings((s) => s.setReader)
  const appTheme = useResolvedTheme()
  const theme = effectiveReadingTheme(prefs, appTheme)
  const originRef = useRef(useUI.getState().readerOrigin)

  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<ReaderEngine | null>(null)

  const [book, setBook] = useState<Book | null>(null)
  const [content, setContent] = useState<BookContent | null>(null)
  const [source, setSource] = useState<ChapterSource | null>(null)
  const [state, setState] = useState<EngineState | null>(null)
  const [bars, setBars] = useState(false)
  const [sheet, setSheet] = useState<SheetName>(null)
  const [selection, setSelection] = useState<SelectionInfo | null>(null)
  const [hlMenu, setHlMenu] = useState<{ id: string; rect: DOMRect } | null>(null)
  const [note, setNote] = useState<{ highlight: Highlight | null; open: boolean }>({ highlight: null, open: false })
  const [scrub, setScrub] = useState<number | null>(null)
  /** Для PDF-сканів: поточна сторінка */
  const [scanPage, setScanPage] = useState<number | null>(null)

  const startPoint = useRef<TextPoint>({ chapter: 0, block: 0, offset: 0 })
  const pointRef = useRef<TextPoint | null>(null)
  const progressRef = useRef(0)
  const statusRef = useRef<Book['status']>('reading')
  const saveTimer = useRef(0)
  const selTimer = useRef(0)
  const markTimer = useRef(0)
  const closing = useRef(false)
  /** Таймер читання для статистики */
  const trackerRef = useRef<ReadingTracker | null>(null)
  /** Обсяг книжки в символах (для PDF-сканів — умовно 1800 на сторінку) */
  const totalCharsRef = useRef(0)

  const highlights = useLiveQuery(() => db.highlights.where('bookId').equals(bookId).toArray(), [bookId])
  const bookmarks = useLiveQuery(() => db.bookmarks.where('bookId').equals(bookId).toArray(), [bookId])
  const highlightsRef = useRef<Highlight[]>([])
  const bookmarksRef = useRef<TextPoint[]>([])
  highlightsRef.current = highlights ?? []
  bookmarksRef.current = bookmarks ?? []

  /* ---------- Збереження позиції ---------- */

  const flush = () => {
    window.clearTimeout(saveTimer.current)
    const p = pointRef.current
    if (p) void savePosition(bookId, p, progressRef.current)
  }
  const scheduleSave = () => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flush, 500)
  }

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
      const maxChapter = b.scanPages ? b.scanPages - 1 : c.chapterChars.length - 1
      const chapter = clamp(pos?.chapter ?? 0, 0, maxChapter)
      startPoint.current = { chapter, block: pos?.block ?? 0, offset: pos?.offset ?? 0 }
      if (b.scanPages) setScanPage(chapter)
      statusRef.current = b.status === 'new' ? 'reading' : b.status
      setBook(b)
      setContent(c)
      setSource(new ChapterSource(bookId, c.chapterChars.length))
      totalCharsRef.current = b.scanPages ? b.scanPages * 1800 : b.totalChars
      const tracker = new ReadingTracker(bookId)
      tracker.start()
      trackerRef.current = tracker
      void db.books.update(bookId, { lastOpenedAt: Date.now(), ...(b.status === 'new' ? { status: 'reading' as const } : {}) })
    })()
    return () => {
      cancelled = true
    }
  }, [bookId])

  useEffect(() => () => source?.destroy(), [source])
  useEffect(() => () => trackerRef.current?.stop(), [])

  /** Скільки прочитано з попереднього разу (лише гортання вперед, без великих стрибків змістом чи повзунком) */
  const lastProgress = useRef<number | null>(null)
  const countRead = (progress: number) => {
    const prev = lastProgress.current
    lastProgress.current = progress
    trackerRef.current?.activity()
    if (prev === null) return
    const chars = (progress - prev) * totalCharsRef.current
    if (chars > 0 && chars < 8000) trackerRef.current?.addChars(chars)
  }

  /* ---------- Рушій сторінок ---------- */

  const isScroll = prefs.pageMode === 'scroll'

  useEffect(() => {
    const stage = stageRef.current
    if (!book || !content || !source || !stage || book.scanPages) return
    const cfg: EngineConfig = {
      mode: prefs.pageMode,
      marginFactor: MARGIN_FACTOR[prefs.margins],
      dark: theme.dark,
      charsPerMinute: prefs.charsPerMinute,
    }
    const engineBook: EngineBook = {
      id: book.id,
      language: book.language,
      chapterChars: content.chapterChars,
      chapterTitles: content.chapterTitles,
      toc: content.toc,
    }
    const callbacks: EngineCallbacks = {
      onState: (s) => {
        countRead(s.progress)
        pointRef.current = s.point
        progressRef.current = s.progress
        setState(s)
        scheduleSave()
      },
      onTapCenter: () => setBars((v) => !v),
      onEnd: () => (statusRef.current !== 'finished' ? setSheet('end') : toast('Це кінець книжки')),
      onTapHighlight: (id, rect) => setHlMenu({ id, rect }),
      onSelection: (sel) => {
        window.clearTimeout(selTimer.current)
        if (sel) {
          setSelection(sel)
          setHlMenu(null)
        } else {
          // Невелика затримка: тап по кнопці панелі знімає виділення раніше, ніж спрацює кнопка
          selTimer.current = window.setTimeout(() => setSelection(null), 350)
        }
      },
      onPageRead: (chars, ms) => {
        const sample = chars / (ms / 60000)
        const current = useSettings.getState().reader.charsPerMinute
        setReader({ charsPerMinute: Math.round(clamp(current * 0.85 + sample * 0.15, 300, 5000)) })
      },
    }
    const engine: ReaderEngine = isScroll
      ? new ScrollEngine(stage, source, engineBook, cfg, callbacks)
      : new PagedEngine(stage, source, engineBook, cfg, callbacks)
    engineRef.current = engine
    let cancelled = false
    ;(async () => {
      await waitForFont(prefs.font, prefs.fontSize)
      if (cancelled) return
      await engine.open(pointRef.current ?? startPoint.current)
      if (cancelled) return
      engine.setHighlights(highlightsRef.current)
      engine.setBookmarks(bookmarksRef.current)
    })()
    return () => {
      cancelled = true
      engine.destroy()
      engineRef.current = null
    }
  }, [book, content, source, isScroll])

  useEffect(() => {
    engineRef.current?.setConfig({
      mode: prefs.pageMode,
      marginFactor: MARGIN_FACTOR[prefs.margins],
      dark: theme.dark,
      charsPerMinute: prefs.charsPerMinute,
    })
  }, [prefs.pageMode, prefs.margins, theme.dark, prefs.charsPerMinute])

  // Зміна шрифту/розміру/інтервалу → перерахувати сторінки, коли шрифт завантажиться
  const typography = `${prefs.font}|${prefs.fontSize}|${prefs.lineHeight}|${prefs.justify}`
  const firstTypography = useRef(true)
  useEffect(() => {
    if (firstTypography.current) {
      firstTypography.current = false
      return
    }
    let cancelled = false
    void waitForFont(prefs.font, prefs.fontSize).then(() => {
      if (!cancelled) engineRef.current?.relayout()
    })
    return () => {
      cancelled = true
    }
  }, [typography])

  useEffect(() => {
    if (highlights) engineRef.current?.setHighlights(highlights)
  }, [highlights])
  useEffect(() => {
    if (bookmarks) engineRef.current?.setBookmarks(bookmarks)
  }, [bookmarks])
  useEffect(() => {
    engineRef.current?.setBarsVisible(bars)
  }, [bars])

  // Колір статус-бару — під колір сторінки
  useEffect(() => {
    setThemeColor(theme.bg)
  }, [theme.bg])
  useEffect(() => () => restoreThemeColor(), [])

  /* ---------- Анімація відкриття: обкладинка «виростає» в сторінку ---------- */

  useLayoutEffect(() => {
    const root = rootRef.current
    const overlay = coverRef.current
    if (!root || !overlay) return
    const el = originRef.current
    const reduce = prefersReducedMotion()
    const r = el && document.contains(el) ? el.getBoundingClientRect() : null
    if (el && r && r.width > 0 && !reduce) {
      const clone = el.cloneNode(true) as HTMLElement
      clone.classList.add('rd-cover__clone')
      overlay.appendChild(clone)
      el.style.visibility = 'hidden'
      const timing = { duration: 520, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
      root.animate([{ transform: rectTransform(r) }, { transform: 'none' }], timing)
      overlay.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { ...timing, fill: 'forwards' })
    } else {
      overlay.style.opacity = '0'
      root.animate([{ opacity: 0, transform: 'translateY(24px) scale(0.97)' }, { opacity: 1, transform: 'none' }], {
        duration: reduce ? 150 : 380,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      })
    }
  }, [])

  /** Закриття: сторінка зменшується назад в обкладинку на її місці */
  const close = () => {
    if (closing.current) return
    closing.current = true
    flush()
    window.getSelection()?.removeAllRanges()
    const root = rootRef.current
    const overlay = coverRef.current
    const origin = originRef.current
    let finished = false
    const restore = () => {
      if (finished) return
      finished = true
      if (origin) origin.style.visibility = ''
      onClose()
    }
    if (!root || !overlay) return restore()
    if (origin) origin.style.visibility = ''
    const target = findCover(bookId, origin)
    const r = target?.getBoundingClientRect()
    if (target && r && !prefersReducedMotion()) {
      target.style.visibility = 'hidden'
      if (!overlay.firstChild) {
        const clone = target.cloneNode(true) as HTMLElement
        clone.classList.add('rd-cover__clone')
        clone.style.visibility = ''
        overlay.appendChild(clone)
      }
      const timing = { duration: 460, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' as const }
      overlay.animate([{ opacity: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], timing)
      const anim = root.animate([{ transform: 'none' }, { transform: rectTransform(r) }], timing)
      const done = () => {
        target.style.visibility = ''
        restore()
      }
      anim.onfinish = done
      // Запасний варіант: якщо подія кінця анімації не прийде (застосунок у фоні)
      window.setTimeout(done, timing.duration + 200)
    } else {
      root.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 220, fill: 'forwards' }).onfinish = restore
      window.setTimeout(restore, 420)
    }
  }

  // Клавіатура (на комп'ютері) + збереження при згортанні застосунку
  const scanStep =
    book?.scanPages && scanPage !== null
      ? (d: number) => {
          const p = scanPage + d
          if (p >= 0 && p < (book.scanPages ?? 0)) onScanPage(p)
        }
      : null
  const api = useRef<{ close: () => void; sheet: SheetName; scan: ((d: number) => void) | null }>({ close, sheet, scan: scanStep })
  api.current = { close, sheet, scan: scanStep }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (api.current.sheet || (e.target as HTMLElement).closest?.('input, textarea')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        if (api.current.scan) api.current.scan(1)
        else engineRef.current?.next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        if (api.current.scan) api.current.scan(-1)
        else engineRef.current?.prev()
      } else if (e.key === 'Escape') {
        api.current.close()
      }
    }
    const onHide = () => document.visibilityState === 'hidden' && flush()
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  /* ---------- Дії ---------- */

  const goTo = (point: TextPoint) => {
    setSheet(null)
    setBars(false)
    void engineRef.current?.goTo(point)
  }

  const goToSearchHit = (hit: SearchHit) => {
    goTo({ chapter: hit.chapter, ...hit.start })
    engineRef.current?.setSearchMark({ chapter: hit.chapter, start: hit.start, end: hit.end })
    window.clearTimeout(markTimer.current)
    markTimer.current = window.setTimeout(() => engineRef.current?.setSearchMark(null), 8000)
  }

  /** Перехід повзунком: частка книжки → розділ, абзац, символ */
  const goToFraction = async (f: number) => {
    if (book?.scanPages) return onScanPage(Math.round(f * (book.scanPages - 1)))
    if (!content || !source) return
    const total = content.chapterChars.reduce((a, b) => a + b, 0)
    let target = f * total
    let chapter = 0
    while (chapter < content.chapterChars.length - 1 && target >= content.chapterChars[chapter]) {
      target -= content.chapterChars[chapter]
      chapter++
    }
    const texts = blockTexts(await source.load(chapter))
    let block = 0
    while (block < texts.length - 1 && target >= texts[block].length) {
      target -= texts[block].length
      block++
    }
    void engineRef.current?.goTo({ chapter, block, offset: Math.max(0, Math.round(target)) })
  }

  /** Сторінка PDF-скану змінилась: показати й зберегти */
  const onScanPage = (p: number) => {
    if (!book?.scanPages) return
    const pages = book.scanPages
    setScanPage(p)
    const point = { chapter: p, block: 0, offset: 0 }
    const progress = pages > 1 ? p / (pages - 1) : 1
    countRead(progress)
    pointRef.current = point
    progressRef.current = progress
    setState({ point, chapter: 0, progress, globalPage: p + 1, globalPages: pages, chapterTitle: book.title, minutesLeft: null })
    scheduleSave()
  }

  useEffect(() => {
    if (book?.scanPages && scanPage !== null && !state) onScanPage(scanPage)
  }, [book, scanPage])

  const scrubLabel = (() => {
    if (scrub === null || !content) return null
    if (book?.scanPages) return `Сторінка ${Math.round((scrub / 1000) * (book.scanPages - 1)) + 1}`
    const total = content.chapterChars.reduce((a, b) => a + b, 0)
    let acc = 0
    let chapter = 0
    while (chapter < content.chapterChars.length - 1 && acc + content.chapterChars[chapter] <= (scrub / 1000) * total) {
      acc += content.chapterChars[chapter]
      chapter++
    }
    return content.chapterTitles[chapter]
  })()

  const commitScrub = () => {
    if (scrub === null) return
    const f = scrub / 1000
    setScrub(null)
    void goToFraction(f)
  }

  // Закладка на поточній сторінці
  const range = state ? engineRef.current?.pageRange() : undefined
  const pageMarks =
    range && bookmarks
      ? bookmarks.filter((b) => comparePoints(b, range.start) >= 0 && (!range.end || comparePoints(b, range.end) < 0))
      : []

  const toggleBookmark = async () => {
    if (!range || !source) return
    if (pageMarks.length) {
      await deleteBookmarks(pageMarks.map((b) => b.id))
      toast('Закладку видалено')
    } else {
      const texts = blockTexts(await source.load(range.start.chapter))
      const excerpt = (texts[range.start.block] ?? '').slice(range.start.offset, range.start.offset + 160).trim()
      await addBookmark(bookId, range.start, excerpt)
      toast('Сторінку додано до закладок', 'success')
    }
  }

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges()
    window.clearTimeout(selTimer.current)
    setSelection(null)
  }

  const highlightSelection = async (color: HighlightColor, withNote = false) => {
    const sel = selection
    if (!sel) return
    const h = await addHighlight({ bookId, chapter: sel.chapter, start: sel.start, end: sel.end, text: sel.text, color })
    clearSelection()
    if (withNote) setNote({ highlight: h, open: true })
  }

  const activeHighlight = hlMenu ? highlights?.find((h) => h.id === hlMenu.id) : undefined

  const markFinished = async () => {
    setSheet(null)
    statusRef.current = 'finished'
    await setBookStatus(bookId, 'finished')
    toast('Вітаємо! Книжку додано до прочитаних', 'success')
  }

  const pageLabel = state ? `стор. ${state.globalPage} з ${state.globalPages}` : ''

  return (
    <div
      ref={rootRef}
      className={`reader${bars ? ' bars-visible' : ''}`}
      data-theme={theme.dark ? 'dark' : 'light'}
      style={readerStyleVars(prefs, theme)}
    >
      {book?.scanPages ? (
        scanPage !== null && (
          <ScanStage
            bookId={bookId}
            page={scanPage}
            pages={book.scanPages}
            barsVisible={bars}
            onPage={onScanPage}
            onTapCenter={() => setBars((v) => !v)}
            onEnd={() => (statusRef.current !== 'finished' ? setSheet('end') : toast('Це кінець книжки'))}
          />
        )
      ) : (
        <div ref={stageRef} className="rd-stage" />
      )}
      <div className="rd-dim" style={{ opacity: 1 - prefs.brightness }} />
      <div ref={coverRef} className="rd-cover" aria-hidden />
      {!state && <div className="reader__loading spinner" aria-label="Завантаження" />}

      <div className="reader__bar reader__bar--top">
        <button className="reader__btn" onClick={close} aria-label="Закрити книжку">
          <X size={22} />
        </button>
        <div className="reader__bar-title">{book?.title}</div>
        {!book?.scanPages && (
          <>
        <button className="reader__btn" onClick={() => setSheet('nav')} aria-label="Зміст, закладки й нотатки">
          <List size={21} />
        </button>
        <button className="reader__btn" onClick={() => setSheet('search')} aria-label="Пошук у книжці">
          <Search size={20} />
        </button>
        <button className="reader__btn reader__btn--aa" onClick={() => setSheet('aa')} aria-label="Вигляд тексту">
          Аа
        </button>
        <button
          className={`reader__btn${pageMarks.length ? ' is-on' : ''}`}
          onClick={toggleBookmark}
          aria-label={pageMarks.length ? 'Прибрати закладку' : 'Додати закладку'}
          aria-pressed={pageMarks.length > 0}
        >
          <Bookmark size={20} fill={pageMarks.length ? 'currentColor' : 'none'} />
        </button>
          </>
        )}
      </div>

      <div className="reader__bar reader__bar--bottom">
        <div className="reader__chapter">{scrubLabel ?? state?.chapterTitle}</div>
        <input
          className="reader__slider"
          type="range"
          min={0}
          max={1000}
          value={scrub ?? Math.round((state?.progress ?? 0) * 1000)}
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={commitScrub}
          onKeyUp={commitScrub}
          onTouchEnd={commitScrub}
          aria-label="Позиція в книжці"
          style={{ '--fill': `${((scrub ?? (state?.progress ?? 0) * 1000) / 10).toFixed(1)}%` } as CSSProperties}
        />
        <div className="reader__stats">
          <span>{scrub !== null ? '' : pageLabel}</span>
          <span>{scrub !== null ? `${Math.round(scrub / 10)}%` : percent(state?.progress ?? 0)}</span>
        </div>
      </div>

      {selection && !hlMenu && (
        <HighlightToolbar
          rect={selection.rect}
          onColor={(c) => highlightSelection(c)}
          onNote={() => highlightSelection('yellow', true)}
          onCopy={() => {
            void copyText(selection.text)
            clearSelection()
          }}
        />
      )}

      {hlMenu && activeHighlight && (
        <>
          <div className="hl-dismiss" onClick={() => setHlMenu(null)} />
          <HighlightToolbar
            rect={hlMenu.rect}
            activeColor={activeHighlight.color}
            onColor={(c) => {
              void updateHighlight(activeHighlight.id, { color: c })
              setHlMenu(null)
            }}
            onNote={() => {
              setNote({ highlight: activeHighlight, open: true })
              setHlMenu(null)
            }}
            onCopy={() => {
              void copyText(activeHighlight.text)
              setHlMenu(null)
            }}
            onDelete={() => {
              void deleteHighlight(activeHighlight.id)
              setHlMenu(null)
            }}
          />
        </>
      )}

      <SettingsSheet open={sheet === 'aa'} onClose={() => setSheet(null)} appTheme={appTheme} current={theme} />

      {book && content && (
        <NavSheet
          open={sheet === 'nav'}
          onClose={() => setSheet(null)}
          book={book}
          content={content}
          current={state?.point ?? null}
          bookmarks={bookmarks ?? []}
          highlights={highlights ?? []}
          onGo={goTo}
          onDeleteBookmark={(id) => void deleteBookmarks([id])}
          onOpenHighlight={(h) => {
            setSheet(null)
            setNote({ highlight: h, open: true })
          }}
        />
      )}

      {source && content && (
        <SearchSheet open={sheet === 'search'} onClose={() => setSheet(null)} source={source} content={content} onGo={goToSearchHit} />
      )}

      <NoteSheet
        highlight={note.highlight}
        open={note.open}
        onClose={() => setNote((n) => ({ ...n, open: false }))}
        onSave={(text) => {
          if (note.highlight) void updateHighlight(note.highlight.id, { note: text || undefined })
          setNote((n) => ({ ...n, open: false }))
          if (text) toast('Нотатку збережено', 'success')
        }}
      />

      <Sheet open={sheet === 'end'} onClose={() => setSheet(null)} title="Кінець книжки">
        <p className="sheet-text">Ви дочитали «{book?.title}». Позначити книжку прочитаною? Вона потрапить на полицю «Прочитані».</p>
        <div className="sheet-actions">
          <button className="pill pill--block" onClick={markFinished}>
            Позначити прочитаною
          </button>
          <button className="pill pill--block pill--secondary" onClick={() => setSheet(null)}>
            Не зараз
          </button>
        </div>
      </Sheet>
    </div>
  )
}
