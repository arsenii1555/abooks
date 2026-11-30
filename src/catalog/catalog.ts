/**
 * Каталог ABooks: список книжок з catalog/catalog.json на сайті.
 *  - при запуску показуємо збережену копію (працює без інтернету), потім тихо оновлюємо з мережі;
 *  - «Завантажити» — качаємо EPUB, розбираємо і кладемо в бібліотеку.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { create } from 'zustand'
import { addParsedBook } from '../db/books'
import { db } from '../db/db'
import type { Book } from '../db/types'
import { parseEpub } from '../import/epub'

export interface CatalogBook {
  id: string
  title: string
  author: string
  year: number
  language: string
  description: string
  tags: string[]
  pages: number
  /** Шлях до EPUB відносно папки catalog/ */
  file: string
  /** Шлях до обкладинки відносно папки catalog/ */
  cover: string
  /** Дата додавання РРРР-ММ-ДД */
  addedAt: string
  updatedAt?: string
  originalLanguage?: string
  translator?: string
  color?: string
}

const BASE = `${import.meta.env.BASE_URL}catalog/`
export const catalogUrl = (path: string) => BASE + path.replace(/^\/+/, '')

/** «Нове» — додано за останні 14 днів */
export function isNew(b: CatalogBook): boolean {
  return Date.now() - new Date(b.addedAt).getTime() < 14 * 24 * 3600 * 1000
}

interface CatalogState {
  books: CatalogBook[]
  status: 'idle' | 'loading' | 'ready' | 'error'
  fetchedAt: number | null
  /** Прогрес завантаження книжок: id → 0..1 */
  downloads: Record<string, number>
  init: () => Promise<void>
  refresh: () => Promise<void>
  download: (book: CatalogBook) => Promise<Book | null>
}

const CACHE_KEY = 'catalog'

function sortBooks(books: CatalogBook[]): CatalogBook[] {
  return [...books].sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.title.localeCompare(b.title, 'uk'))
}

let initialized = false

export const useCatalog = create<CatalogState>()((set, get) => ({
  books: [],
  status: 'idle',
  fetchedAt: null,
  downloads: {},

  async init() {
    if (initialized) return
    initialized = true
    window.addEventListener('online', () => void get().refresh())
    const cached = (await db.kv.get(CACHE_KEY))?.value as { books: CatalogBook[]; fetchedAt: number } | undefined
    if (cached?.books) set({ books: sortBooks(cached.books), fetchedAt: cached.fetchedAt, status: 'ready' })
    if (navigator.onLine !== false) await get().refresh()
  },

  async refresh() {
    set({ status: 'loading' })
    try {
      // no-cache: браузер перепитує сервер, чи не змінився файл (нові книжки з'являються одразу)
      const res = await fetch(catalogUrl('catalog.json'), { cache: 'no-cache' })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { books?: CatalogBook[] }
      const books = sortBooks(Array.isArray(data.books) ? data.books : [])
      const fetchedAt = Date.now()
      set({ books, fetchedAt, status: 'ready' })
      await db.kv.put({ key: CACHE_KEY, value: { books, fetchedAt } })
    } catch {
      set({ status: 'error' })
    }
  },

  async download(entry) {
    const existing = await db.books.where('catalogId').equals(entry.id).first()
    if (existing) return existing
    if (get().downloads[entry.id] !== undefined) return null
    const setProgress = (p: number) => set((s) => ({ downloads: { ...s.downloads, [entry.id]: p } }))
    setProgress(0)
    try {
      const res = await fetch(catalogUrl(entry.file))
      if (!res.ok || !res.body) throw new Error(String(res.status))
      const total = Number(res.headers.get('content-length')) || 0
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let received = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        received += value.length
        if (total) setProgress(Math.min(0.95, (received / total) * 0.95))
      }
      const data = new Uint8Array(received)
      let pos = 0
      for (const c of chunks) {
        data.set(c, pos)
        pos += c.length
      }
      const parsed = await parseEpub(data.buffer, entry.file)
      const cover = await fetch(catalogUrl(entry.cover))
        .then((r) => (r.ok ? r.blob() : undefined))
        .catch(() => undefined)

      // Дані каталогу (назва, опис, мова…) важливіші за метадані всередині EPUB
      const extra: Partial<Book> = {
        title: entry.title,
        author: entry.author,
        language: entry.language,
        year: entry.year,
        description: entry.description,
        tags: entry.tags,
        pages: entry.pages,
      }
      if (entry.translator) extra.translator = entry.translator
      if (entry.originalLanguage) extra.originalLanguage = entry.originalLanguage
      if (entry.color) extra.coverColor = entry.color

      const book = await addParsedBook(
        { ...parsed, cover: cover ?? parsed.cover },
        {
          format: 'epub',
          source: 'catalog',
          catalogId: entry.id,
          file: { name: `${entry.id}.epub`, type: 'application/epub+zip', size: data.byteLength, data: data.buffer },
          extra,
        },
      )
      return book
    } finally {
      set((s) => {
        const downloads = { ...s.downloads }
        delete downloads[entry.id]
        return { downloads }
      })
    }
  },
}))

/** Книжки бібліотеки, завантажені з каталогу: catalogId → книжка */
export function useOwnedCatalog(): Map<string, Book> {
  const list = useLiveQuery(() => db.books.where('catalogId').above('').toArray(), [])
  const map = new Map<string, Book>()
  for (const b of list ?? []) if (b.catalogId) map.set(b.catalogId, b)
  return map
}
