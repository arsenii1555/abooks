/**
 * Картка книжки: велика обкладинка, назва, автор, мова, сторінки, опис і кнопка-пігулка
 * «Читати» / «Завантажити». Фон ледь тонується кольором обкладинки.
 * Для прочитаних — дата завершення; якщо є — мої виділення й нотатки.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useUI, type CardTarget } from '../app/ui'
import { BookCover } from '../components/BookCover'
import { Sheet } from '../components/Sheet'
import { HIGHLIGHT_COLORS } from '../db/annotations'
import { db } from '../db/db'
import type { Highlight } from '../db/types'
import { formatDate, percent } from '../lib/format'
import { langName } from '../lib/language'
import { CatalogAction } from './CatalogScreen'
import { CatalogCover } from './CatalogCover'
import { useCatalog } from './catalog'

export function BookCardSheet() {
  const target = useUI((s) => s.card)
  const closeCard = useUI((s) => s.closeCard)
  const openReader = useUI((s) => s.openReader)
  const catalog = useCatalog((s) => s.books)
  // Тримаємо останню картку, поки аркуш плавно закривається
  const [shown, setShown] = useState<CardTarget | null>(target)
  useEffect(() => {
    if (target) setShown(target)
  }, [target])
  const coverRef = useRef<HTMLDivElement>(null)

  const book = useLiveQuery(async () => {
    if (!shown) return null
    if (shown.kind === 'book') return (await db.books.get(shown.id)) ?? null
    return (await db.books.where('catalogId').equals(shown.id).first()) ?? null
  }, [shown?.kind, shown?.id])

  const entry =
    shown?.kind === 'catalog'
      ? catalog.find((b) => b.id === shown.id)
      : book?.catalogId
        ? catalog.find((b) => b.id === book.catalogId)
        : undefined

  const highlights = useLiveQuery(
    async (): Promise<Highlight[]> => (book ? db.highlights.where('bookId').equals(book.id).toArray() : []),
    [book?.id],
  )

  const title = book?.title ?? entry?.title ?? ''
  const author = book?.author ?? entry?.author ?? ''
  const language = book?.language ?? entry?.language ?? ''
  const pages = book?.pages ?? entry?.pages ?? (book ? Math.max(1, Math.round(book.totalChars / 1800)) : undefined)
  const year = book?.year ?? entry?.year
  const description = book?.description || entry?.description
  const tags = book?.tags?.length ? book.tags : entry?.tags
  const translator = book?.translator ?? entry?.translator
  const original = book?.originalLanguage ?? entry?.originalLanguage
  const tint = book?.coverColor ?? entry?.color

  const read = () => {
    if (!book) return
    const el = coverRef.current?.querySelector<HTMLElement>('.cover') ?? null
    openReader(book.id, el)
    closeCard()
  }

  const readLabel = !book
    ? ''
    : book.status === 'finished'
      ? 'Читати знову'
      : book.status === 'reading'
        ? `Продовжити · ${percent(book.progress)}`
        : 'Читати'

  return (
    <Sheet open={!!target} onClose={closeCard} tint={tint} className="sheet--tall" closeButton>
      {shown && (title || book === null) && (
        <div className="bcard">
          <div className="bcard__cover" ref={coverRef}>
            {book ? <BookCover book={book} /> : entry ? <CatalogCover entry={entry} /> : null}
          </div>
          <h2 className="bcard__title">{title}</h2>
          <div className="bcard__author">{author}</div>
          <div className="bcard__meta">
            {language && <span>{langName(language)}</span>}
            {pages && <span>≈{pages} с.</span>}
            {year && <span>{year}</span>}
          </div>

          <div className="bcard__action">
            {book ? (
              <button className="pill bcard__pill" onClick={read}>
                {readLabel}
              </button>
            ) : entry ? (
              <CatalogAction entry={entry} />
            ) : null}
          </div>

          {book?.status === 'finished' && book.finishedAt && (
            <div className="bcard__finished">Прочитано {formatDate(book.finishedAt)}</div>
          )}

          {description && <p className="bcard__desc">{description}</p>}

          {(translator || original) && (
            <dl className="bcard__facts">
              {original && original !== language && (
                <>
                  <dt>Мова оригіналу</dt>
                  <dd>{langName(original)}</dd>
                </>
              )}
              {translator && (
                <>
                  <dt>Переклад</dt>
                  <dd>{translator}</dd>
                </>
              )}
            </dl>
          )}

          {tags && tags.length > 0 && (
            <div className="bcard__tags">
              {tags.map((t) => (
                <span key={t} className="bcard__tag">
                  {t}
                </span>
              ))}
            </div>
          )}

          {highlights && highlights.length > 0 && (
            <section className="bcard__notes">
              <h3>Мої виділення й нотатки</h3>
              {highlights
                .sort((a, b) => a.chapter - b.chapter || a.start.block - b.start.block || a.start.offset - b.start.offset)
                .map((h) => (
                  <blockquote key={h.id} className="bcard__quote">
                    <p>
                      <mark className="hl-mark" style={{ '--hl': HIGHLIGHT_COLORS.find((c) => c.id === h.color)?.swatch } as CSSProperties}>
                        {h.text}
                      </mark>
                    </p>
                    {h.note && <footer>{h.note}</footer>}
                  </blockquote>
                ))}
            </section>
          )}
        </div>
      )}
    </Sheet>
  )
}
