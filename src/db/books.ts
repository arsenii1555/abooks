/**
 * Операції з книжками в базі: додати, змінити, видалити, зберегти позицію читання.
 */
import type { ParsedBook } from '../import/model'
import { averageColor } from '../lib/color'
import { uid } from '../lib/id'
import { db } from './db'
import type { Book, BookFormat, BookStatus, TextPoint } from './types'

export function makeFileKey(file: { name: string; size: number }): string {
  return `${file.name}:${file.size}`
}

export async function findByFileKey(key: string): Promise<Book | undefined> {
  return db.books.where('fileKey').equals(key).first()
}

interface AddOptions {
  format: BookFormat
  source: 'file' | 'catalog'
  catalogId?: string
  file?: { name: string; type: string; size: number; data: ArrayBuffer }
  extra?: Partial<Book>
  /** Відомий id (при відновленні з резервної копії) */
  id?: string
}

export async function addParsedBook(parsed: ParsedBook, opts: AddOptions): Promise<Book> {
  const id = opts.id ?? uid()
  // Колір рахуємо до транзакції: всередині транзакції Dexie не можна чекати на «чужі» операції
  const coverColor = parsed.cover ? await averageColor(parsed.cover) : undefined

  const book: Book = {
    id,
    title: parsed.title,
    author: parsed.author,
    language: parsed.language,
    format: opts.format,
    source: opts.source,
    catalogId: opts.catalogId,
    fileKey: opts.file ? makeFileKey(opts.file) : undefined,
    year: parsed.year,
    description: parsed.description,
    translator: parsed.translator,
    cover: parsed.cover,
    coverColor,
    totalChars: parsed.totalChars,
    chapterCount: parsed.chapters.length,
    scanPages: parsed.scanPages,
    status: 'new',
    progress: 0,
    addedAt: Date.now(),
    ...opts.extra,
  }

  await db.transaction('rw', [db.books, db.files, db.contents, db.chapters, db.images], async () => {
    await db.books.add(book)
    if (opts.file) {
      await db.files.add({
        bookId: id,
        name: opts.file.name,
        type: opts.file.type,
        size: opts.file.size,
        // Копія даних, а не посилання на файл: на iOS тимчасовий файл з «Файлів» може зникнути
        blob: new Blob([opts.file.data], { type: opts.file.type || 'application/octet-stream' }),
      })
    }
    await db.contents.add({
      bookId: id,
      toc: parsed.toc,
      chapterChars: parsed.chapters.map((c) => c.chars),
      chapterTitles: parsed.chapterTitles,
    })
    await db.chapters.bulkAdd(parsed.chapters.map((c, index) => ({ bookId: id, index, html: c.html, chars: c.chars })))
    await db.images.bulkAdd([...parsed.images].map(([key, blob]) => ({ bookId: id, key, blob })))
  })
  return book
}

export async function updateBook(id: string, patch: Partial<Book>): Promise<void> {
  await db.books.update(id, patch)
}

export async function setBookStatus(id: string, status: BookStatus): Promise<void> {
  if (status === 'finished') {
    await db.books.update(id, { status, finishedAt: Date.now() })
  } else if (status === 'new') {
    // «Не почато» — починаємо з початку
    await db.transaction('rw', [db.books, db.positions], async () => {
      await db.books.update(id, { status, progress: 0, finishedAt: undefined })
      await db.positions.delete(id)
    })
  } else {
    await db.books.update(id, { status, finishedAt: undefined })
  }
}

/** Видаляє книжку з усіма її даними. Статистика читання (сесії) лишається. */
export async function deleteBook(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.books, db.files, db.contents, db.chapters, db.images, db.positions, db.bookmarks, db.highlights],
    async () => {
      await db.books.delete(id)
      await db.files.delete(id)
      await db.contents.delete(id)
      await db.chapters.where('bookId').equals(id).delete()
      await db.images.where('bookId').equals(id).delete()
      await db.positions.delete(id)
      await db.bookmarks.where('bookId').equals(id).delete()
      await db.highlights.where('bookId').equals(id).delete()
    },
  )
}

/**
 * Зберігає точну позицію читання і прогрес у картці книжки.
 * Викликається через ~0,5 с після гортання — щоб застосунок можна було закрити будь-коли.
 */
export async function savePosition(bookId: string, point: TextPoint, progress: number): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', [db.positions, db.books], async () => {
    await db.positions.put({ bookId, ...point, progress, updatedAt: now })
    await db.books.update(bookId, { progress, lastOpenedAt: now })
  })
}
