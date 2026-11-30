/**
 * Аркуш навігації: «Зміст», «Закладки», «Нотатки» (виділення з нотатками + експорт).
 */
import { Copy, Ellipsis, Share, Trash2 } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { toast } from '../../app/ui'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Sheet } from '../../components/Sheet'
import { HIGHLIGHT_COLORS } from '../../db/annotations'
import type { Book, BookContent, Bookmark, Highlight, TextPoint } from '../../db/types'
import { formatDate } from '../../lib/format'
import { comparePoints } from '../textpoint'

type Tab = 'toc' | 'bookmarks' | 'notes'

interface Props {
  open: boolean
  onClose: () => void
  book: Book
  content: BookContent
  current: TextPoint | null
  bookmarks: Bookmark[]
  highlights: Highlight[]
  onGo: (point: TextPoint) => void
  onDeleteBookmark: (id: string) => void
  onOpenHighlight: (h: Highlight) => void
}

/** Текст для «Поділитися»/копіювання всіх виділень і нотаток */
export function notesAsText(book: Book, content: BookContent, highlights: Highlight[]): string {
  const sorted = [...highlights].sort((a, b) => comparePoints({ chapter: a.chapter, ...a.start }, { chapter: b.chapter, ...b.start }))
  const lines = [`«${book.title}» — ${book.author}`, `Виділення й нотатки: ${sorted.length}`, '']
  for (const h of sorted) {
    lines.push(`— «${h.text}»`)
    if (h.note) lines.push(`  Нотатка: ${h.note}`)
    const ch = content.chapterTitles[h.chapter]
    if (ch) lines.push(`  (${ch})`)
    lines.push('')
  }
  return lines.join('\n').trim()
}

export async function shareText(title: string, text: string) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  await copyText(text)
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Скопійовано', 'success')
  } catch {
    toast('Не вдалося скопіювати', 'error')
  }
}

export function NavSheet(props: Props) {
  const { open, onClose, book, content, current, bookmarks, highlights, onGo, onDeleteBookmark, onOpenHighlight } = props
  const [tab, setTab] = useState<Tab>('toc')

  // Зміст: якщо в книжці його немає — список розділів
  const toc = useMemo(() => {
    if (content.toc.length) return content.toc
    const list: { title: string; level: number; chapter: number; block: number }[] = []
    content.chapterTitles.forEach((title, chapter) => {
      if (!list.length || list[list.length - 1].title !== title) list.push({ title: title || `Частина ${chapter + 1}`, level: 0, chapter, block: 0 })
    })
    return list
  }, [content])

  // Поточний пункт змісту — останній, що починається не пізніше нашої позиції
  const currentIndex = useMemo(() => {
    if (!current) return -1
    let idx = -1
    toc.forEach((e, i) => {
      if (comparePoints({ chapter: e.chapter, block: e.block, offset: 0 }, current) <= 0) idx = i
    })
    return idx
  }, [toc, current])

  const sortedBookmarks = useMemo(() => [...bookmarks].sort(comparePoints), [bookmarks])
  const sortedNotes = useMemo(
    () => [...highlights].sort((a, b) => comparePoints({ chapter: a.chapter, ...a.start }, { chapter: b.chapter, ...b.start })),
    [highlights],
  )

  return (
    <Sheet open={open} onClose={onClose} title={book.title}>
      <div className="nav">
        <SegmentedControl
          options={[
            { value: 'toc', label: 'Зміст' },
            { value: 'bookmarks', label: `Закладки${bookmarks.length ? ` · ${bookmarks.length}` : ''}` },
            { value: 'notes', label: `Нотатки${highlights.length ? ` · ${highlights.length}` : ''}` },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="Розділ"
        />

        {tab === 'toc' && (
          <ul className="nav__list">
            {toc.map((e, i) => (
              <li key={i}>
                <button
                  className={`nav__toc${i === currentIndex ? ' is-current' : ''}`}
                  style={{ paddingLeft: 16 + e.level * 18 }}
                  onClick={() => onGo({ chapter: e.chapter, block: e.block, offset: 0 })}
                >
                  {e.title}
                </button>
              </li>
            ))}
          </ul>
        )}

        {tab === 'bookmarks' &&
          (sortedBookmarks.length ? (
            <ul className="nav__list">
              {sortedBookmarks.map((b) => (
                <li key={b.id} className="nav__item">
                  <button className="nav__main" onClick={() => onGo(b)}>
                    <span className="nav__title">{content.chapterTitles[b.chapter]}</span>
                    <span className="nav__excerpt">{b.excerpt}</span>
                    <span className="nav__date">{formatDate(b.createdAt)}</span>
                  </button>
                  <button className="nav__icon" aria-label="Видалити закладку" onClick={() => onDeleteBookmark(b.id)}>
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="nav__empty">Закладок поки немає. Натисніть на значок закладки вгорі, щоб позначити сторінку.</p>
          ))}

        {tab === 'notes' &&
          (sortedNotes.length ? (
            <>
              <div className="nav__actions">
                <button className="pill pill--small pill--secondary" onClick={() => shareText(book.title, notesAsText(book, content, highlights))}>
                  <Share size={16} /> Поділитися
                </button>
                <button className="pill pill--small pill--secondary" onClick={() => copyText(notesAsText(book, content, highlights))}>
                  <Copy size={16} /> Копіювати все
                </button>
              </div>
              <ul className="nav__list">
                {sortedNotes.map((h) => (
                  <li key={h.id} className="nav__item">
                    <button className="nav__main" onClick={() => onGo({ chapter: h.chapter, ...h.start })}>
                      <span className="nav__title">{content.chapterTitles[h.chapter]}</span>
                      <span className="nav__quote">
                        <mark className="hl-mark" style={{ '--hl': HIGHLIGHT_COLORS.find((c) => c.id === h.color)?.swatch } as CSSProperties}>
                          {h.text}
                        </mark>
                      </span>
                      {h.note && <span className="nav__note">{h.note}</span>}
                    </button>
                    <button className="nav__icon" aria-label="Змінити нотатку" onClick={() => onOpenHighlight(h)}>
                      <Ellipsis size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="nav__empty">Виділіть текст пальцем і оберіть колір — виділення й нотатки з'являться тут.</p>
          ))}
      </div>
    </Sheet>
  )
}
