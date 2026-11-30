import { ArrowUpDown, LayoutGrid, List, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSettings, type LibrarySort } from '../../app/settings'
import type { Book } from '../../db/types'
import { langName, langShort } from '../../lib/language'
import { matchesQuery } from '../../lib/search'
import { GridItem, ListItem, type ItemHandlers } from './BookItems'

const SORTS: { value: LibrarySort; label: string }[] = [
  { value: 'recent', label: 'Нещодавно відкриті' },
  { value: 'title', label: 'Назва' },
  { value: 'author', label: 'Автор' },
  { value: 'added', label: 'Дата додавання' },
]

const collator = new Intl.Collator('uk', { sensitivity: 'base', numeric: true })

function sortBooks(books: Book[], sort: LibrarySort): Book[] {
  const list = [...books]
  switch (sort) {
    case 'title':
      return list.sort((a, b) => collator.compare(a.title, b.title))
    case 'author':
      return list.sort((a, b) => collator.compare(a.author, b.author) || collator.compare(a.title, b.title))
    case 'added':
      return list.sort((a, b) => b.addedAt - a.addedAt)
    default:
      return list.sort((a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt))
  }
}

/** «Усі книжки»: пошук, сортування, фільтр за мовою, сітка або список */
export function AllBooks({ books, ...handlers }: { books: Book[] } & ItemHandlers) {
  const view = useSettings((s) => s.libraryView)
  const sort = useSettings((s) => s.librarySort)
  const lang = useSettings((s) => s.libraryLang)
  const set = useSettings((s) => s.set)
  const [query, setQuery] = useState('')

  // Мови, що є в бібліотеці (для фільтра)
  const languages = useMemo(() => {
    const counts = new Map<string, number>()
    for (const b of books) counts.set(b.language, (counts.get(b.language) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code)
  }, [books])
  const activeLang = languages.includes(lang) ? lang : 'all'

  const visible = useMemo(() => {
    const filtered = books.filter(
      (b) => (activeLang === 'all' || b.language === activeLang) && matchesQuery(`${b.title} ${b.author}`, query),
    )
    return sortBooks(filtered, sort)
  }, [books, activeLang, query, sort])

  return (
    <section className="all">
      <div className="all__head">
        <h2 className="section-title">Усі книжки</h2>
        <div className="view-toggle" role="group" aria-label="Вигляд">
          <button
            className={view === 'grid' ? 'is-active' : ''}
            aria-pressed={view === 'grid'}
            aria-label="Сітка"
            onClick={() => set({ libraryView: 'grid' })}
          >
            <LayoutGrid size={19} />
          </button>
          <button
            className={view === 'list' ? 'is-active' : ''}
            aria-pressed={view === 'list'}
            aria-label="Список"
            onClick={() => set({ libraryView: 'list' })}
          >
            <List size={19} />
          </button>
        </div>
      </div>

      <div className="all__controls">
        <label className="search">
          <Search size={17} aria-hidden />
          <input
            type="search"
            placeholder="Назва або автор"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Пошук у бібліотеці"
          />
        </label>

        <div className="filters">
          {/* Нативний select: на iPhone відкриває системний вибір — зручно однією рукою */}
          <label className="chip chip--select">
            <ArrowUpDown size={14} aria-hidden />
            <span>{SORTS.find((s) => s.value === sort)?.label}</span>
            <select value={sort} onChange={(e) => set({ librarySort: e.target.value as LibrarySort })} aria-label="Сортування">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {languages.length > 1 && (
            <>
              <button className={`chip${activeLang === 'all' ? ' is-active' : ''}`} onClick={() => set({ libraryLang: 'all' })}>
                Усі мови
              </button>
              {languages.map((code) => (
                <button
                  key={code}
                  className={`chip${activeLang === code ? ' is-active' : ''}`}
                  onClick={() => set({ libraryLang: code })}
                  title={langName(code)}
                >
                  {langShort(code)}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="all__nothing">Нічого не знайдено</p>
      ) : view === 'grid' ? (
        <div className="grid">
          {visible.map((b) => (
            <GridItem key={b.id} book={b} {...handlers} />
          ))}
        </div>
      ) : (
        <div className="list">
          {visible.map((b) => (
            <ListItem key={b.id} book={b} {...handlers} />
          ))}
        </div>
      )}
    </section>
  )
}
