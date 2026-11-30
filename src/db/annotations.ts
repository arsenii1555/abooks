/** Закладки, виділення й нотатки */
import { uid } from '../lib/id'
import { db } from './db'
import type { Highlight, HighlightColor, TextPoint } from './types'

export async function addBookmark(bookId: string, point: TextPoint, excerpt: string): Promise<void> {
  await db.bookmarks.add({ id: uid(), bookId, ...point, excerpt: excerpt.slice(0, 200), createdAt: Date.now() })
}

export async function deleteBookmarks(ids: string[]): Promise<void> {
  await db.bookmarks.bulkDelete(ids)
}

export async function addHighlight(data: {
  bookId: string
  chapter: number
  start: { block: number; offset: number }
  end: { block: number; offset: number }
  text: string
  color: HighlightColor
  note?: string
}): Promise<Highlight> {
  const now = Date.now()
  const h: Highlight = { id: uid(), createdAt: now, updatedAt: now, ...data }
  await db.highlights.add(h)
  return h
}

export async function updateHighlight(id: string, patch: Partial<Pick<Highlight, 'color' | 'note'>>): Promise<void> {
  await db.highlights.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteHighlight(id: string): Promise<void> {
  await db.highlights.delete(id)
}

export const HIGHLIGHT_COLORS: { id: HighlightColor; name: string; swatch: string }[] = [
  { id: 'yellow', name: 'Жовтий', swatch: '#ffd23f' },
  { id: 'green', name: 'Зелений', swatch: '#7bd88f' },
  { id: 'blue', name: 'Блакитний', swatch: '#6cb8ff' },
  { id: 'pink', name: 'Рожевий', swatch: '#ff8fb8' },
  { id: 'purple', name: 'Фіолетовий', swatch: '#b79cff' },
]
