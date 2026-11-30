/**
 * Імпорт власного файлу: визначаємо формат → розбираємо в браузері → зберігаємо в базу.
 */
import { addParsedBook, findByFileKey, makeFileKey } from '../db/books'
import type { Book, BookFormat } from '../db/types'
import { parseEpub } from './epub'
import { ImportError } from './model'
import { parseTxt } from './txt'

export { ImportError }

/** Формати, які з'являться на етапі 2 */
const COMING_SOON: Record<string, string> = {
  fb2: 'FB2',
  zip: 'FB2.ZIP',
  html: 'HTML',
  htm: 'HTML',
  docx: 'DOCX',
  pdf: 'PDF',
}

function extensionOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name)
  return m ? m[1].toLowerCase() : ''
}

export function detectFormat(file: File): BookFormat | null {
  const ext = extensionOf(file.name)
  if (ext === 'epub' || file.type === 'application/epub+zip') return 'epub'
  if (ext === 'txt' || file.type === 'text/plain') return 'txt'
  return null
}

export async function importBookFile(file: File): Promise<Book> {
  const format = detectFormat(file)
  if (!format) {
    const ext = extensionOf(file.name)
    if (COMING_SOON[ext]) {
      throw new ImportError(`Формат ${COMING_SOON[ext]} з'явиться в наступному оновленні. Поки що — EPUB або TXT.`)
    }
    throw new ImportError(
      ext ? `Формат .${ext} не підтримується. Підтримуються EPUB і TXT.` : 'Невідомий формат файлу. Підтримуються EPUB і TXT.',
    )
  }

  const key = makeFileKey(file)
  if (await findByFileKey(key)) throw new ImportError(`«${file.name}» уже є у вашій бібліотеці.`)

  const buffer = await file.arrayBuffer()
  const parsed = format === 'epub' ? await parseEpub(buffer, file.name) : parseTxt(buffer, file.name)
  return addParsedBook(parsed, {
    format,
    source: 'file',
    file: { name: file.name, type: file.type, size: file.size, data: buffer },
  })
}
