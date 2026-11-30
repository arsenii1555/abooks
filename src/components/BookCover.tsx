import type { CSSProperties } from 'react'
import type { Book } from '../db/types'
import { hashString } from '../lib/color'

/**
 * Посилання на зображення обкладинок кешуються, щоб не створювати їх наново
 * при кожному оновленні списку (інакше картинки «блимали» б).
 */
const coverUrls = new Map<string, string>()

function coverUrl(book: Book): string | undefined {
  if (!book.cover) return undefined
  const key = `${book.id}:${book.cover.size}`
  let url = coverUrls.get(key)
  if (!url) {
    url = URL.createObjectURL(book.cover)
    coverUrls.set(key, url)
  }
  return url
}

/** Пари кольорів для згенерованих обкладинок — спокійні, «книжкові» */
const PALETTES: [string, string, string][] = [
  ['#2f4858', '#33658a', '#f6f1e7'],
  ['#5b3a29', '#8c5a3c', '#f7eedf'],
  ['#264653', '#2a9d8f', '#f4f1de'],
  ['#3d2c4e', '#6b4f88', '#f3ecf7'],
  ['#6b2d2d', '#a44a3f', '#fbefe6'],
  ['#2d4a3e', '#4f7c62', '#eef3ea'],
  ['#1f2a44', '#3b4a7a', '#eef0f8'],
  ['#7a4b12', '#c07a2c', '#fff4e3'],
]

interface Props {
  book: Pick<Book, 'id' | 'title' | 'author' | 'cover'>
  className?: string
  style?: CSSProperties
}

/** Обкладинка книжки 2:3; якщо картинки немає — гарна згенерована з назвою й автором */
export function BookCover({ book, className = '', style }: Props) {
  const url = coverUrl(book as Book)
  if (url) {
    return (
      <div className={`cover ${className}`} style={style} data-book-id={book.id}>
        <img src={url} alt="" draggable={false} decoding="async" />
      </div>
    )
  }
  const [from, to, ink] = PALETTES[hashString(book.title + book.author) % PALETTES.length]
  return (
    <div
      className={`cover cover--generated ${className}`}
      data-book-id={book.id}
      style={{ ...style, background: `linear-gradient(160deg, ${to}, ${from})`, color: ink }}
      aria-hidden
    >
      <div className="cover__rule" style={{ borderColor: ink }} />
      <div className="cover__title">{book.title}</div>
      <div className="cover__author">{book.author}</div>
    </div>
  )
}

/** Звільняє пам'ять, коли книжку видалено */
export function forgetCover(bookId: string) {
  for (const [key, url] of coverUrls) {
    if (key.startsWith(bookId + ':')) {
      URL.revokeObjectURL(url)
      coverUrls.delete(key)
    }
  }
}
