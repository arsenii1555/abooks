/**
 * Імпорт власного файлу: визначаємо формат → розбираємо в браузері → зберігаємо в базу.
 * Підтримуються EPUB, FB2, FB2.ZIP, TXT, HTML, DOCX і PDF (з текстом або скан).
 */
import { unzip, type Unzipped } from 'fflate'
import { addParsedBook, findByFileKey, makeFileKey } from '../db/books'
import type { Book, BookFormat } from '../db/types'
import { decodeMarkup } from './encoding'
import { parseEpub } from './epub'
import { fb2FromZip, parseFb2 } from './fb2'
import { bookFromHtml } from './htmlbook'
import { ImportError, type ParsedBook } from './model'
import { parseTxt } from './txt'

export { ImportError }

/** Підказка в повідомленні про непідтримуваний формат */
export const SUPPORTED = 'EPUB, FB2, FB2.ZIP, TXT, HTML, DOCX або PDF'

type Kind = 'epub' | 'fb2' | 'fb2zip' | 'txt' | 'html' | 'docx' | 'pdf'

function extensionOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name)
  return m ? m[1].toLowerCase() : ''
}

/** Що всередині ZIP: EPUB, DOCX чи FB2 */
async function zipKind(buffer: ArrayBuffer): Promise<Kind | null> {
  const names = await new Promise<string[]>((resolve) => {
    const found: string[] = []
    unzip(new Uint8Array(buffer), { filter: (f) => (found.push(f.name), false) }, (_err: Error | null, _res: Unzipped) =>
      resolve(found),
    )
  })
  if (names.some((n) => /\.fb2$/i.test(n))) return 'fb2zip'
  if (names.includes('META-INF/container.xml')) return 'epub'
  if (names.includes('word/document.xml')) return 'docx'
  return null
}

/** Визначає формат за розширенням, а якщо його немає — за вмістом */
async function detectKind(file: { name: string }, buffer: ArrayBuffer): Promise<Kind | null> {
  const name = file.name.toLowerCase()
  const ext = extensionOf(name)
  if (name.endsWith('.fb2.zip')) return 'fb2zip'
  const byExt: Record<string, Kind> = { epub: 'epub', fb2: 'fb2', txt: 'txt', html: 'html', htm: 'html', xhtml: 'html', docx: 'docx', pdf: 'pdf' }
  if (byExt[ext]) return byExt[ext]
  const head = new Uint8Array(buffer.slice(0, 1024))
  const text = new TextDecoder('latin1').decode(head)
  if (text.startsWith('%PDF')) return 'pdf'
  if (head[0] === 0x50 && head[1] === 0x4b) return zipKind(buffer)
  if (/FictionBook/i.test(text)) return 'fb2'
  if (/<html|<!doctype html/i.test(text)) return 'html'
  if (ext === 'zip') return zipKind(buffer)
  return null
}

const FORMAT: Record<Kind, BookFormat> = {
  epub: 'epub',
  fb2: 'fb2',
  fb2zip: 'fb2',
  txt: 'txt',
  html: 'html',
  docx: 'docx',
  pdf: 'pdf',
}

export async function importBookFile(file: File): Promise<Book> {
  const ext = extensionOf(file.name)
  if (ext === 'doc') throw new ImportError('Старий формат .doc не підтримується. Збережіть файл у Word як .docx.')
  if (['mobi', 'azw', 'azw3', 'djvu', 'rtf'].includes(ext)) {
    throw new ImportError(`Формат .${ext} не підтримується. Підтримуються ${SUPPORTED}.`)
  }

  const key = makeFileKey(file)
  if (await findByFileKey(key)) throw new ImportError(`«${file.name}» уже є у вашій бібліотеці.`)

  const buffer = await file.arrayBuffer()
  const { parsed, format } = await parseBookBuffer(file.name, buffer)
  return addParsedBook(parsed, {
    format,
    source: 'file',
    file: { name: file.name, type: file.type, size: file.size, data: buffer },
  })
}

/** Розбирає вміст файлу книжки будь-якого підтримуваного формату */
export async function parseBookBuffer(fileName: string, buffer: ArrayBuffer): Promise<{ parsed: ParsedBook; format: BookFormat }> {
  const ext = extensionOf(fileName)
  const kind = await detectKind({ name: fileName }, buffer)
  if (!kind) {
    throw new ImportError(ext ? `Формат .${ext} не підтримується. Підтримуються ${SUPPORTED}.` : `Невідомий формат файлу. Підтримуються ${SUPPORTED}.`)
  }
  const file = { name: fileName }

  let parsed: ParsedBook
  switch (kind) {
    case 'epub':
      parsed = await parseEpub(buffer, file.name)
      break
    case 'fb2':
      parsed = parseFb2(new Uint8Array(buffer), file.name)
      break
    case 'fb2zip':
      parsed = parseFb2(await fb2FromZip(buffer), file.name)
      break
    case 'html':
      parsed = bookFromHtml(decodeMarkup(new Uint8Array(buffer)), { fileName: file.name })
      break
    case 'docx': {
      const { parseDocx } = await import('./docx')
      parsed = await parseDocx(buffer, file.name)
      break
    }
    case 'pdf': {
      const { parsePdf } = await import('./pdf')
      parsed = await parsePdf(buffer, file.name)
      break
    }
    default:
      parsed = parseTxt(buffer, file.name)
  }
  return { parsed, format: FORMAT[kind] }
}
