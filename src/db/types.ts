/**
 * Модель даних ABooks. Усе зберігається локально в IndexedDB (див. db.ts).
 */

/** Статус книжки: «Не почато» / «Читаю» / «Прочитано» */
export type BookStatus = 'new' | 'reading' | 'finished'

export type BookFormat = 'epub' | 'txt' | 'fb2' | 'html' | 'docx' | 'pdf'

/** Книжка в бібліотеці (метадані + обкладинка). Текст лежить окремо в `chapters`. */
export interface Book {
  id: string
  title: string
  author: string
  /** Мова тексту, код ISO 639-1: 'uk', 'ru', 'en'… */
  language: string
  format: BookFormat
  /** Звідки книжка: власний файл чи Каталог ABooks */
  source: 'file' | 'catalog'
  catalogId?: string
  /** «назва_файлу:розмір» — щоб не імпортувати той самий файл двічі */
  fileKey?: string
  year?: number
  description?: string
  tags?: string[]
  originalLanguage?: string
  translator?: string
  /** Приблизна кількість друкованих сторінок (з каталогу) */
  pages?: number
  cover?: Blob
  /** Середній колір обкладинки — для легкого тонування карток */
  coverColor?: string
  /** Кількість символів тексту — основа для відсотків і «сторінок» */
  totalChars: number
  chapterCount: number
  /** Для PDF-сканів без тексту: кількість сторінок (книжка відкривається в режимі перегляду сторінок) */
  scanPages?: number
  status: BookStatus
  /** Прогрес 0..1 (кеш для списків; точна позиція — у `positions`) */
  progress: number
  addedAt: number
  lastOpenedAt?: number
  finishedAt?: number
}

/** Оригінальний файл книжки — для резервної копії й повторного розбору новішою версією застосунку */
export interface BookFile {
  bookId: string
  name: string
  type: string
  size: number
  blob: Blob
}

/** Пункт змісту: веде на розділ `chapter`, блок `block` усередині нього */
export interface TocEntry {
  title: string
  level: number
  chapter: number
  block: number
}

/** Службова інформація про текст книжки */
export interface BookContent {
  bookId: string
  toc: TocEntry[]
  /** Довжина кожного розділу в символах (для % прогресу) */
  chapterChars: number[]
  /** Назва для верхнього рядка читалки для кожного розділу */
  chapterTitles: string[]
}

/**
 * Розділ у внутрішньому форматі: «плаский» список блоків (<p>, <h1>-<h3>, <figure>, <hr>, <pre>)
 * без вкладеності. Номер блоку + зсув у символах = точна позиція в тексті.
 */
export interface ChapterRecord {
  bookId: string
  index: number
  html: string
  chars: number
}

/** Зображення з книжки (ілюстрації) */
export interface ImageRecord {
  bookId: string
  key: string
  blob: Blob
}

/** Точне місце в тексті: розділ, блок, символ у блоці */
export interface TextPoint {
  chapter: number
  block: number
  offset: number
}

/** Де я зупинився в книжці */
export interface ReadingPosition extends TextPoint {
  bookId: string
  progress: number
  updatedAt: number
}

/** Сесія читання — для статистики (етап 4) */
export interface ReadingSession {
  id?: number
  bookId: string
  start: number
  end: number
  /** Активні секунди (без пауз) */
  seconds: number
  /** Скільки символів прочитано — з цього рахуються «сторінки» */
  chars: number
}

/** Закладка (етап 2) */
export interface Bookmark extends TextPoint {
  id: string
  bookId: string
  excerpt: string
  createdAt: number
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple'

/** Виділення з необов'язковою нотаткою (етап 2) */
export interface Highlight {
  id: string
  bookId: string
  chapter: number
  start: { block: number; offset: number }
  end: { block: number; offset: number }
  text: string
  color: HighlightColor
  note?: string
  createdAt: number
  updatedAt: number
}

/** Бажаний твір (етап 4) */
export interface WishItem {
  id: string
  title: string
  author: string
  note?: string
  priority: 1 | 2 | 3
  /** Порядок у списку (для перетягування) */
  order: number
  createdAt: number
}

/** Довільні службові дані (кеш каталогу тощо) */
export interface KeyValue {
  key: string
  value: unknown
}
