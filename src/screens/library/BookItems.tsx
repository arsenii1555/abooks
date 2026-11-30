/**
 * Елементи бібліотеки: «Читаю зараз», каруселі-полиці, клітинка сітки й рядок списку.
 */
import { Check, Ellipsis } from 'lucide-react'
import type { CSSProperties } from 'react'
import { BookCover } from '../../components/BookCover'
import { ProgressBar } from '../../components/ProgressBar'
import { useLongPress } from '../../components/useLongPress'
import type { Book } from '../../db/types'
import { percent } from '../../lib/format'
import { langShort } from '../../lib/language'

export interface ItemHandlers {
  /** Відкрити книжку; el — обкладинка, з якої «виросте» сторінка */
  onOpen: (book: Book, el?: HTMLElement) => void
  /** Відкрити меню дій; el — елемент обкладинки (для анімації) */
  onMenu: (book: Book, el: HTMLElement) => void
}

/** Елемент, від якого рахуємо позицію меню, — обкладинка всередині кнопки */
const coverOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.cover') ?? el

export function StatusText({ book }: { book: Book }) {
  if (book.status === 'finished') {
    return (
      <span className="status status--done">
        <Check size={12} strokeWidth={3} /> Прочитано
      </span>
    )
  }
  if (book.status === 'reading') return <span className="status">{percent(book.progress)}</span>
  return <span className="status status--new">Не почато</span>
}

/* ---------- Велика картка «Читаю зараз» ---------- */

export function NowReading({ book, onOpen, onMenu }: { book: Book } & ItemHandlers) {
  const press = useLongPress((el) => onMenu(book, coverOf(el)))
  return (
    <section className="now" style={{ '--tint': book.coverColor ?? 'var(--accent)' } as CSSProperties}>
      <div className="now__label">Читаю зараз</div>
      <div className="now__row">
        <button className="now__cover no-callout" onClick={(e) => onOpen(book, coverOf(e.currentTarget))} aria-label={`Продовжити «${book.title}»`} {...press}>
          <BookCover book={book} />
        </button>
        <div className="now__info">
          <div className="now__title">{book.title}</div>
          <div className="now__author">{book.author}</div>
          <div className="now__progress">
            <ProgressBar value={book.progress} />
            <span>{percent(book.progress)}</span>
          </div>
          <button className="pill pill--small" onClick={(e) => onOpen(book, coverOf(e.currentTarget.closest('.now') as HTMLElement))}>
            Продовжити
          </button>
        </div>
      </div>
    </section>
  )
}

/* ---------- Горизонтальна полиця обкладинок ---------- */

function ShelfItem({ book, onOpen, onMenu }: { book: Book } & ItemHandlers) {
  const press = useLongPress((el) => onMenu(book, coverOf(el)))
  return (
    <button className="shelf__item no-callout" onClick={(e) => onOpen(book, coverOf(e.currentTarget))} aria-label={`${book.title}, ${book.author}`} {...press}>
      <BookCover book={book} />
      <div className="shelf__meta">
        {book.status === 'reading' ? <ProgressBar value={book.progress} /> : <StatusText book={book} />}
      </div>
    </button>
  )
}

export function Shelf({ title, books, ...handlers }: { title: string; books: Book[] } & ItemHandlers) {
  if (!books.length) return null
  return (
    <section className="shelf">
      <h2 className="section-title">{title}</h2>
      <div className="shelf__scroller">
        {books.map((b) => (
          <ShelfItem key={b.id} book={b} {...handlers} />
        ))}
      </div>
    </section>
  )
}

/* ---------- Клітинка сітки ---------- */

export function GridItem({ book, onOpen, onMenu }: { book: Book } & ItemHandlers) {
  const press = useLongPress((el) => onMenu(book, coverOf(el)))
  return (
    <div className="grid__item">
      <button className="grid__cover no-callout" onClick={(e) => onOpen(book, coverOf(e.currentTarget))} aria-label={`${book.title}, ${book.author}`} {...press}>
        <BookCover book={book} />
        <span className="cover-lang">{langShort(book.language)}</span>
      </button>
      {book.status === 'reading' && <ProgressBar value={book.progress} className="grid__progress" />}
      <div className="grid__meta">
        <StatusText book={book} />
        <button
          className="more-btn"
          aria-label="Дії з книжкою"
          onClick={(e) => onMenu(book, coverOf(e.currentTarget.closest('.grid__item') as HTMLElement))}
        >
          <Ellipsis size={18} />
        </button>
      </div>
    </div>
  )
}

/* ---------- Рядок списку ---------- */

export function ListItem({ book, onOpen, onMenu }: { book: Book } & ItemHandlers) {
  const press = useLongPress((el) => onMenu(book, coverOf(el)))
  return (
    <div className="list__item">
      <button className="list__main no-callout" onClick={(e) => onOpen(book, coverOf(e.currentTarget))} {...press}>
        <BookCover book={book} className="list__cover" />
        <span className="list__text">
          <span className="list__title">{book.title}</span>
          <span className="list__author">{book.author}</span>
          <span className="list__meta">
            <span className="lang-badge">{langShort(book.language)}</span>
            <StatusText book={book} />
          </span>
          {book.status === 'reading' && <ProgressBar value={book.progress} className="list__progress" />}
        </span>
      </button>
      <button
        className="more-btn"
        aria-label="Дії з книжкою"
        onClick={(e) => onMenu(book, coverOf(e.currentTarget.closest('.list__item') as HTMLElement))}
      >
        <Ellipsis size={20} />
      </button>
    </div>
  )
}
