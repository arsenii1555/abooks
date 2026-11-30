import Dexie, { type EntityTable, type Table } from 'dexie'
import type {
  Book,
  BookContent,
  BookFile,
  Bookmark,
  ChapterRecord,
  Highlight,
  ImageRecord,
  KeyValue,
  ReadingPosition,
  ReadingSession,
  WishItem,
} from './types'

/**
 * База IndexedDB через Dexie.
 * Рядок у stores() — це первинний ключ і індекси (поля, за якими шукаємо).
 * Сам об'єкт може містити будь-які інші поля — їх не треба тут перелічувати.
 * Якщо в майбутньому змінимо схему — додамо this.version(2)… з міграцією, дані не загубляться.
 */
export class ABooksDB extends Dexie {
  books!: EntityTable<Book, 'id'>
  files!: EntityTable<BookFile, 'bookId'>
  contents!: EntityTable<BookContent, 'bookId'>
  chapters!: Table<ChapterRecord, [string, number]>
  images!: Table<ImageRecord, [string, string]>
  positions!: EntityTable<ReadingPosition, 'bookId'>
  sessions!: EntityTable<ReadingSession, 'id'>
  bookmarks!: EntityTable<Bookmark, 'id'>
  highlights!: EntityTable<Highlight, 'id'>
  wishlist!: EntityTable<WishItem, 'id'>
  kv!: EntityTable<KeyValue, 'key'>

  constructor() {
    super('abooks')
    this.version(1).stores({
      books: 'id, status, addedAt, lastOpenedAt, catalogId, fileKey',
      files: 'bookId',
      contents: 'bookId',
      chapters: '[bookId+index], bookId',
      images: '[bookId+key], bookId',
      positions: 'bookId',
      sessions: '++id, bookId, start',
      bookmarks: 'id, bookId',
      highlights: 'id, bookId',
      wishlist: 'id, order',
      kv: 'key',
    })
  }
}

export const db = new ABooksDB()
