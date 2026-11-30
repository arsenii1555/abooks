/**
 * Екран «Каталог ABooks»: книжки, підготовлені для вас.
 * Відкривається поверх бібліотеки (як екран у навігації iOS); назад — кнопкою або свайпом від лівого краю.
 */
import { Check, ChevronLeft, CloudDownload, RefreshCw, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { toast, useUI } from '../app/ui'
import { Screen } from '../components/Screen'
import type { Book } from '../db/types'
import { langName, langShort } from '../lib/language'
import { matchesQuery } from '../lib/search'
import { isNew, useCatalog, useOwnedCatalog, type CatalogBook } from './catalog'
import { CatalogCover } from './CatalogCover'
import './catalog.css'

function timeAgo(ts: number | null): string {
  if (!ts) return ''
  const d = new Date(ts)
  const today = new Date().toDateString() === d.toDateString()
  const time = d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
  return today ? `сьогодні о ${time}` : d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' }) + ` о ${time}`
}

/** Кнопка дії: «Завантажити» → прогрес → «Читати» */
export function CatalogAction({ entry, owned, compact }: { entry: CatalogBook; owned?: Book; compact?: boolean }) {
  const progress = useCatalog((s) => s.downloads[entry.id])
  const download = useCatalog((s) => s.download)
  const openReader = useUI((s) => s.openReader)

  if (owned) {
    return (
      <button
        className="pill pill--small pill--secondary"
        onClick={(e) => openReader(owned.id, (e.currentTarget.closest('.crow, .bcard') as HTMLElement | null)?.querySelector<HTMLElement>('.cover') ?? null)}
      >
        Читати
      </button>
    )
  }
  if (progress !== undefined) {
    return (
      <span className="dl-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-label="Завантаження">
        <svg viewBox="0 0 36 36" width={compact ? 30 : 34} height={compact ? 30 : 34}>
          <circle cx="18" cy="18" r="15" className="dl-progress__track" />
          <circle cx="18" cy="18" r="15" className="dl-progress__bar" style={{ strokeDashoffset: 94.25 * (1 - progress) }} />
        </svg>
      </span>
    )
  }
  const start = async () => {
    try {
      const book = await download(entry)
      if (book) toast(`«${entry.title}» — у вашій бібліотеці`, 'success')
    } catch {
      toast('Не вдалося завантажити книжку. Перевірте інтернет і спробуйте ще раз.', 'error')
    }
  }
  if (compact) {
    return (
      <button className="dl-btn" onClick={start} aria-label={`Завантажити «${entry.title}»`}>
        <CloudDownload size={19} />
      </button>
    )
  }
  return (
    <button className="pill pill--small" onClick={start}>
      <CloudDownload size={16} /> Завантажити
    </button>
  )
}

function CatalogRow({ entry, owned }: { entry: CatalogBook; owned?: Book }) {
  const openCard = useUI((s) => s.openCard)
  return (
    <div className="crow">
      <button className="crow__main" onClick={() => openCard({ kind: 'catalog', id: entry.id })}>
        <CatalogCover entry={entry} className="crow__cover" />
        <span className="crow__text">
          <span className="crow__title">
            {entry.title}
            {isNew(entry) && !owned && <span className="badge-new">Нове</span>}
          </span>
          <span className="crow__author">{entry.author}</span>
          <span className="crow__meta">
            <span className="lang-badge" title={langName(entry.language)}>
              {langShort(entry.language)}
            </span>
            <span>
              {entry.year} · ≈{entry.pages} с.
            </span>
            {owned && (
              <span className="crow__owned">
                <Check size={13} strokeWidth={3} /> У бібліотеці
              </span>
            )}
          </span>
          <span className="crow__desc">{entry.description}</span>
        </span>
      </button>
      <div className="crow__action">
        <CatalogAction entry={entry} owned={owned} compact />
      </div>
    </div>
  )
}

export function CatalogScreen() {
  const open = useUI((s) => s.catalogOpen && s.tab === 'library')
  const close = useUI((s) => s.closeCatalog)
  const { books, status, fetchedAt, refresh } = useCatalog()
  const owned = useOwnedCatalog()
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const [query, setQuery] = useState('')
  const [lang, setLang] = useState('all')
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x0: number; t0: number; dx: number } | null>(null)

  useEffect(() => {
    if (open) {
      setMounted(true)
      let f2 = 0
      const f1 = requestAnimationFrame(() => (f2 = requestAnimationFrame(() => setShown(true))))
      // Запасний варіант, якщо кадри анімації не малюються
      const t = window.setTimeout(() => setShown(true), 120)
      return () => {
        cancelAnimationFrame(f1)
        cancelAnimationFrame(f2)
        window.clearTimeout(t)
      }
    }
    setShown(false)
    const t = window.setTimeout(() => setMounted(false), 480)
    return () => window.clearTimeout(t)
  }, [open])

  const languages = useMemo(() => [...new Set(books.map((b) => b.language))], [books])
  const activeLang = languages.includes(lang) ? lang : 'all'
  const visible = books.filter(
    (b) => (activeLang === 'all' || b.language === activeLang) && matchesQuery(`${b.title} ${b.author} ${b.tags.join(' ')}`, query),
  )

  // Свайп від лівого краю — назад (як в iOS)
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || e.clientX > 24) return
    drag.current = { x0: e.clientX, t0: performance.now(), dx: 0 }
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = panel.current
    if (!d || !el) return
    d.dx = Math.max(0, e.clientX - d.x0)
    el.style.transition = 'none'
    el.style.transform = `translateX(${d.dx}px)`
  }
  const onUp = () => {
    const d = drag.current
    const el = panel.current
    drag.current = null
    if (!d || !el) return
    el.style.transition = ''
    el.style.transform = ''
    const v = d.dx / Math.max(1, performance.now() - d.t0)
    if (d.dx > el.offsetWidth * 0.33 || (d.dx > 30 && v > 0.5)) close()
  }

  if (!mounted) return null

  let statusText = ''
  if (status === 'loading' && !books.length) statusText = 'Завантажую каталог…'
  else if (status === 'error' && books.length) statusText = `Немає з'єднання — показано збережений каталог (${timeAgo(fetchedAt)})`
  else if (fetchedAt) statusText = `Оновлено ${timeAgo(fetchedAt)} · ${books.length} ${books.length === 1 ? 'книжка' : books.length % 10 >= 2 && books.length % 10 <= 4 && (books.length % 100 < 12 || books.length % 100 > 14) ? 'книжки' : 'книжок'}`

  return (
    <div
      ref={panel}
      className={`push${shown ? ' is-open' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <Screen
        title="Каталог ABooks"
        active
        className="push__screen"
        leading={
          <button className="back-btn" onClick={close}>
            <ChevronLeft size={28} strokeWidth={2.2} />
            Бібліотека
          </button>
        }
        actions={
          <button className="icon-btn" onClick={() => void refresh()} aria-label="Оновити каталог" disabled={status === 'loading'}>
            <RefreshCw size={21} className={status === 'loading' ? 'spin' : ''} />
          </button>
        }
        onPullRefresh={() => void refresh()}
        refreshing={status === 'loading'}
      >
        <p className="catalog__status">{statusText}</p>

        {books.length > 0 && (
          <div className="catalog__controls">
            <label className="search">
              <Search size={17} aria-hidden />
              <input
                type="search"
                placeholder="Назва, автор або тема"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                enterKeyHint="search"
                autoComplete="off"
                aria-label="Пошук у каталозі"
              />
            </label>
            {languages.length > 1 && (
              <div className="filters">
                <button className={`chip${activeLang === 'all' ? ' is-active' : ''}`} onClick={() => setLang('all')}>
                  Усі мови
                </button>
                {languages.map((code) => (
                  <button key={code} className={`chip${activeLang === code ? ' is-active' : ''}`} onClick={() => setLang(code)} title={langName(code)}>
                    {langShort(code)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {status === 'error' && !books.length ? (
          <div className="empty">
            <div className="empty__title">Каталог недоступний</div>
            <div className="empty__text">Не вдалося завантажити каталог. Перевірте інтернет і потягніть список униз або натисніть «Оновити».</div>
            <button className="pill" onClick={() => void refresh()}>
              Спробувати ще раз
            </button>
          </div>
        ) : status === 'ready' && !books.length ? (
          <div className="empty">
            <div className="empty__title">Каталог поки порожній</div>
            <div className="empty__text">Тут з'являться книжки, підготовлені для вас.</div>
          </div>
        ) : visible.length === 0 && books.length > 0 ? (
          <p className="all__nothing">Нічого не знайдено</p>
        ) : (
          <div className="catalog__list">
            {visible.map((b) => (
              <CatalogRow key={b.id} entry={b} owned={owned.get(b.id)} />
            ))}
          </div>
        )}
      </Screen>
    </div>
  )
}
