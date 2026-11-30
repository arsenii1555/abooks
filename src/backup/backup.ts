/**
 * Резервна копія: усе, щоб нічого не загубилося при зміні телефона.
 *
 * Один ZIP-файл:
 *   backup.json   — книжки (опис, статус, прогрес), позиції, закладки, виділення, нотатки,
 *                   сесії читання (статистика), бажані, налаштування
 *   covers/<id>   — обкладинки
 *   files/<id>    — оригінальні файли книжок (лише в «повній» копії)
 *
 * Відновлення ОБ'ЄДНУЄ копію з тим, що вже є на телефоні (нічого не видаляє).
 */
import { unzip, zipSync, strToU8, strFromU8, type Unzipped, type Zippable } from 'fflate'
import { SETTINGS_KEY, useSettings, type SettingsValues } from '../app/settings'
import { useCatalog } from '../catalog/catalog'
import { addParsedBook } from '../db/books'
import { db } from '../db/db'
import type { Book, Bookmark, BookFile, Highlight, ReadingPosition, ReadingSession, WishItem } from '../db/types'
import { parseBookBuffer } from '../import'

const FORMAT = 1

type BookMeta = Omit<Book, 'cover'>

interface Manifest {
  app: 'ABooks'
  format: number
  exportedAt: string
  withFiles: boolean
  settings: Partial<SettingsValues> | null
  books: BookMeta[]
  files: Omit<BookFile, 'blob'>[]
  positions: ReadingPosition[]
  sessions: ReadingSession[]
  bookmarks: Bookmark[]
  highlights: Highlight[]
  wishlist: WishItem[]
}

export interface BackupSummary {
  books: number
  highlights: number
  bookmarks: number
  days: number
  wishlist: number
  withFiles: boolean
  exportedAt: string
}

const summarize = (m: Manifest): BackupSummary => ({
  books: m.books.length,
  highlights: m.highlights.length,
  bookmarks: m.bookmarks.length,
  days: new Set(m.sessions.map((s) => new Date(s.start).toDateString())).size,
  wishlist: m.wishlist.length,
  withFiles: m.withFiles,
  exportedAt: m.exportedAt,
})

/* ======================= Експорт ======================= */

export async function createBackup(withFiles: boolean): Promise<{ file: File; summary: BackupSummary }> {
  const [books, files, positions, sessions, bookmarks, highlights, wishlist] = await Promise.all([
    db.books.toArray(),
    withFiles ? db.files.toArray() : Promise.resolve([] as BookFile[]),
    db.positions.toArray(),
    db.sessions.toArray(),
    db.bookmarks.toArray(),
    db.highlights.toArray(),
    db.wishlist.toArray(),
  ])

  let settings: Partial<SettingsValues> | null = null
  try {
    settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null')?.state ?? null
  } catch {
    /* без налаштувань */
  }

  const zipFiles: Zippable = {}
  for (const b of books) {
    if (b.cover) zipFiles[`covers/${b.id}`] = [new Uint8Array(await b.cover.arrayBuffer()), { level: 0 }]
  }
  for (const f of files) {
    zipFiles[`files/${f.bookId}`] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }]
  }

  const manifest: Manifest = {
    app: 'ABooks',
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    withFiles,
    settings,
    books: books.map(({ cover: _cover, ...rest }) => rest),
    files: files.map(({ blob: _blob, ...rest }) => rest),
    positions,
    sessions,
    bookmarks,
    highlights,
    wishlist,
  }
  zipFiles['backup.json'] = [strToU8(JSON.stringify(manifest)), { level: 6 }]

  const data = zipSync(zipFiles)
  const date = new Date().toISOString().slice(0, 10)
  const file = new File([data as Uint8Array<ArrayBuffer>], `ABooks-копія-${date}${withFiles ? '-повна' : ''}.zip`, {
    type: 'application/zip',
  })
  return { file, summary: summarize(manifest) }
}

/**
 * Зберегти файл: на iPhone — через «Поділитися» (звідти «Зберегти у Файли», AirDrop, пошта),
 * на комп'ютері — звичайне завантаження. Викликати прямо з натискання кнопки.
 */
export async function saveFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Резервна копія ABooks' })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return 'downloaded'
}

/* ======================= Імпорт ======================= */

export interface ParsedBackup {
  manifest: Manifest
  zip: Unzipped
  summary: BackupSummary
}

export class BackupError extends Error {}

export async function readBackup(file: File): Promise<ParsedBackup> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let zip: Unzipped
  try {
    zip = await new Promise<Unzipped>((resolve, reject) => unzip(bytes, (err, res) => (err ? reject(err) : resolve(res))))
  } catch {
    throw new BackupError('Це не файл резервної копії ABooks (не вдалося відкрити архів).')
  }
  if (!zip['backup.json']) throw new BackupError('У файлі немає даних ABooks (backup.json).')
  let manifest: Manifest
  try {
    manifest = JSON.parse(strFromU8(zip['backup.json']))
  } catch {
    throw new BackupError('Резервна копія пошкоджена.')
  }
  if (manifest.app !== 'ABooks') throw new BackupError('Це не резервна копія ABooks.')
  if (manifest.format > FORMAT) throw new BackupError('Копію створено новішою версією ABooks. Спершу оновіть застосунок.')
  return { manifest, zip, summary: summarize(manifest) }
}

export interface RestoreReport {
  books: number
  downloaded: number
  missing: string[]
  highlights: number
  bookmarks: number
  sessions: number
  wishlist: number
}

/** Відновлює дані з копії, об'єднуючи їх з поточними */
export async function restoreBackup(backup: ParsedBackup, onProgress?: (text: string) => void): Promise<RestoreReport> {
  const { manifest: m, zip } = backup
  const report: RestoreReport = { books: 0, downloaded: 0, missing: [], highlights: 0, bookmarks: 0, sessions: 0, wishlist: 0 }

  // 1. Налаштування (тема, шрифт, ціль на рік…)
  if (m.settings) {
    const { reader, ...rest } = m.settings
    useSettings.setState((s) => ({ ...s, ...rest, reader: { ...s.reader, ...(reader ?? {}) }, installHintDismissed: true }))
  }

  // 2. Книжки: знаходимо відповідник на цьому телефоні або відтворюємо
  const existing = await db.books.toArray()
  const idMap = new Map<string, string>()
  const fileOf = new Map(m.files.map((f) => [f.bookId, f]))

  for (let i = 0; i < m.books.length; i++) {
    const meta = m.books[i]
    onProgress?.(`Книжки: ${i + 1} з ${m.books.length}`)
    const same =
      existing.find((b) => b.id === meta.id) ??
      (meta.catalogId ? existing.find((b) => b.catalogId === meta.catalogId) : undefined) ??
      (meta.fileKey ? existing.find((b) => b.fileKey === meta.fileKey) : undefined)

    let targetId: string | null = same?.id ?? null

    // Повна копія: відтворюємо книжку з її оригінального файлу (з тим самим id)
    if (!targetId && zip[`files/${meta.id}`]) {
      try {
        const info = fileOf.get(meta.id)
        const data = zip[`files/${meta.id}`]
        const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
        const { parsed, format } = await parseBookBuffer(info?.name ?? `${meta.title}.${meta.format}`, buffer)
        const coverBytes = zip[`covers/${meta.id}`]
        const cover = coverBytes ? new Blob([coverBytes as Uint8Array<ArrayBuffer>]) : parsed.cover
        const { id: _id, ...rest } = meta
        await addParsedBook(
          { ...parsed, cover },
          { id: meta.id, format, source: meta.source, catalogId: meta.catalogId, extra: rest, file: { name: info?.name ?? meta.title, type: info?.type ?? '', size: buffer.byteLength, data: buffer } },
        )
        targetId = meta.id
      } catch {
        targetId = null
      }
    }

    // Книжка з каталогу: завантажуємо її знову
    if (!targetId && meta.catalogId) {
      const entry = useCatalog.getState().books.find((b) => b.id === meta.catalogId)
      if (entry) {
        try {
          onProgress?.(`Завантажую з каталогу: «${meta.title}»`)
          const book = await useCatalog.getState().download(entry)
          if (book) {
            targetId = book.id
            report.downloaded++
          }
        } catch {
          /* немає інтернету — нижче в «не знайдено» */
        }
      }
    }

    if (!targetId) {
      report.missing.push(meta.title)
      continue
    }
    idMap.set(meta.id, targetId)
    report.books++

    // Статус і прогрес: беремо новіші дані
    const current = await db.books.get(targetId)
    if (current && (meta.lastOpenedAt ?? 0) >= (current.lastOpenedAt ?? 0)) {
      await db.books.update(targetId, {
        title: meta.title,
        author: meta.author,
        language: meta.language,
        status: meta.status,
        progress: meta.progress,
        finishedAt: meta.finishedAt,
        lastOpenedAt: meta.lastOpenedAt,
      })
    } else if (current && meta.status === 'finished' && current.status !== 'finished') {
      await db.books.update(targetId, { status: 'finished', finishedAt: meta.finishedAt })
    }
  }

  // 3. Позиції, закладки, виділення — лише для знайдених книжок
  onProgress?.('Нотатки й закладки…')
  for (const p of m.positions) {
    const bookId = idMap.get(p.bookId)
    if (!bookId) continue
    const cur = await db.positions.get(bookId)
    if (!cur || cur.updatedAt < p.updatedAt) await db.positions.put({ ...p, bookId })
  }
  const bookmarks = m.bookmarks.filter((b) => idMap.has(b.bookId)).map((b) => ({ ...b, bookId: idMap.get(b.bookId)! }))
  const highlights = m.highlights.filter((h) => idMap.has(h.bookId)).map((h) => ({ ...h, bookId: idMap.get(h.bookId)! }))
  await db.bookmarks.bulkPut(bookmarks)
  await db.highlights.bulkPut(highlights)
  report.bookmarks = bookmarks.length
  report.highlights = highlights.length

  // 4. Статистика: сесії без повторів (за книжкою й часом початку)
  const have = new Set((await db.sessions.toArray()).map((s) => `${s.bookId}|${s.start}`))
  const newSessions = m.sessions
    .map(({ id: _id, ...s }) => ({ ...s, bookId: idMap.get(s.bookId) ?? s.bookId }))
    .filter((s) => !have.has(`${s.bookId}|${s.start}`))
  await db.sessions.bulkAdd(newSessions)
  report.sessions = newSessions.length

  // 5. Бажані
  await db.wishlist.bulkPut(m.wishlist)
  report.wishlist = m.wishlist.length

  return report
}
