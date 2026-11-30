/**
 * Розбір DOCX (Word). Бібліотека mammoth перетворює документ на чистий HTML
 * (заголовки, абзаци, курсив, картинки), метадані беремо з docProps/core.xml.
 * mammoth завантажується лише при імпорті DOCX — щоб не збільшувати старт застосунку.
 */
import { unzip, type Unzipped } from 'fflate'
import { decodeMarkup } from './encoding'
import { looksLikePersonName } from './headings'
import { bookFromHtml } from './htmlbook'
import { ImportError, type ParsedBook } from './model'
import { byLocal, parseXml, textOf } from './xml'

/** «Автори», які насправді є сайтом чи програмою */
const NOT_A_PERSON = /^(ukrlib|chtyvo|litmir|flibusta|librusec|calibre|microsoft|word|admin|administrator|user|користувач|пользователь|unknown|автор|author)/i

export async function parseDocx(buffer: ArrayBuffer, fileName: string): Promise<ParsedBook> {
  const { default: mammoth } = await import('mammoth/mammoth.browser.min.js')
  let html: string
  try {
    html = (await mammoth.convertToHtml({ arrayBuffer: buffer })).value
  } catch {
    throw new ImportError('Не вдалося прочитати DOCX: файл пошкоджений або це не документ Word.')
  }

  // Назва, автор і мова з властивостей документа
  let title: string | undefined
  let author: string | undefined
  let lang: string | undefined
  try {
    const files = await new Promise<Unzipped>((resolve, reject) =>
      unzip(new Uint8Array(buffer), { filter: (f) => f.name === 'docProps/core.xml' }, (err, res) =>
        err ? reject(err) : resolve(res),
      ),
    )
    const core = files['docProps/core.xml']
    if (core) {
      const doc = parseXml(decodeMarkup(core))
      title = textOf(byLocal(doc, 'title')[0]) || undefined
      author = textOf(byLocal(doc, 'creator')[0]) || undefined
      lang = textOf(byLocal(doc, 'language')[0]) || undefined
    }
  } catch {
    /* без метаданих — візьмемо назву з імені файлу */
  }

  // Сайти й програми часто записують себе «автором» (UkrLib, Microsoft Office…), а справжнього
  // автора — у назву: «Татарська пустеля — Діно Будзаті». Розділяємо, якщо друга частина схожа на ім'я.
  if (author && (NOT_A_PERSON.test(author) || !/\s/.test(author))) author = undefined
  const split = title ? /^(.+?)\s+[—–-]\s+(.+)$/.exec(title) : null
  if (split && !author && looksLikePersonName(split[2])) {
    title = split[1].trim()
    author = split[2].trim()
  }
  return bookFromHtml(`<body>${html}</body>`, { fileName, title, author, lang })
}
