/**
 * Вкладка «Бажані»: твори, які хочеться прочитати.
 *  - назва, автор, «чому хочу прочитати», пріоритет;
 *  - порядок змінюється перетягуванням за ручку ≡;
 *  - «Знайти» шукає твір у Каталозі ABooks: є — завантажує в бібліотеку і прибирає з «Бажаних».
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { GripVertical, Heart, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { toast, useUI } from '../../app/ui'
import { useCatalog, type CatalogBook } from '../../catalog/catalog'
import { Screen } from '../../components/Screen'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Sheet } from '../../components/Sheet'
import { db } from '../../db/db'
import type { WishItem } from '../../db/types'
import { addWish, deleteWish, reorderWishes, updateWish } from '../../db/wishlist'
import { normalizeForSearch } from '../../lib/search'
import './wishlist.css'

const PRIORITIES: { value: '1' | '2' | '3'; label: string }[] = [
  { value: '1', label: 'Низький' },
  { value: '2', label: 'Середній' },
  { value: '3', label: 'Високий' },
]

/** Шукає твір у каталозі: усі слова назви — у назві книжки, і (якщо вказано) прізвище автора */
export function findInCatalog(item: Pick<WishItem, 'title' | 'author'>, books: CatalogBook[]): CatalogBook | null {
  const words = normalizeForSearch(item.title).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1)
  const lastName = normalizeForSearch(item.author.trim().split(/\s+/).pop() ?? '')
  const matches = books.filter((b) => {
    const title = normalizeForSearch(b.title)
    const author = normalizeForSearch(b.author)
    const titleOk = words.length > 0 && words.every((w) => title.includes(w))
    const authorOk = !lastName || author.includes(lastName)
    return titleOk && authorOk
  })
  // Точний збіг назви — першим
  const exact = matches.find((b) => normalizeForSearch(b.title) === normalizeForSearch(item.title))
  return exact ?? matches[0] ?? null
}

/* ---------- Аркуш додавання / редагування ---------- */

function WishSheet({ item, open, onClose }: { item: WishItem | null; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [note, setNote] = useState('')
  const [priority, setPriority] = useState<'1' | '2' | '3'>('2')

  useEffect(() => {
    if (!open) return
    setTitle(item?.title ?? '')
    setAuthor(item?.author ?? '')
    setNote(item?.note ?? '')
    setPriority(String(item?.priority ?? 2) as '1' | '2' | '3')
  }, [open, item])

  const save = async () => {
    const data = { title: title.trim(), author: author.trim(), note: note.trim() || undefined, priority: Number(priority) as 1 | 2 | 3 }
    if (item) await updateWish(item.id, data)
    else await addWish(data)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={item ? 'Змінити' : 'Хочу прочитати'}>
      <div className="group">
        <label className="field-label" htmlFor="wish-title">
          Назва
        </label>
        <input id="wish-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Напр. «Тигролови»" />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <label className="field-label" htmlFor="wish-author">
          Автор
        </label>
        <input id="wish-author" className="field" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Напр. Іван Багряний" />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <label className="field-label" htmlFor="wish-note">
          Чому хочу прочитати
        </label>
        <textarea id="wish-note" className="field wish-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Порадив друг, бачив екранізацію…" />
      </div>
      <h3 className="aa__label" style={{ margin: '18px 20px 8px' }}>
        Пріоритет
      </h3>
      <div style={{ padding: '0 16px' }}>
        <SegmentedControl options={PRIORITIES} value={priority} onChange={setPriority} ariaLabel="Пріоритет" />
      </div>
      <div className="sheet-actions">
        <button className="pill pill--block" onClick={save} disabled={!title.trim()}>
          Зберегти
        </button>
        {item && (
          <button
            className="pill pill--block pill--secondary"
            style={{ color: 'var(--danger)' }}
            onClick={async () => {
              await deleteWish(item.id)
              onClose()
            }}
          >
            Видалити з «Бажаних»
          </button>
        )}
      </div>
    </Sheet>
  )
}

/* ---------- Список з перетягуванням ---------- */

interface DragState {
  id: string
  pointer: number
  startY: number
  index: number
  target: number
  rects: DOMRect[]
  rows: HTMLElement[]
}

export function Wishlist({ active }: { active: boolean }) {
  const stored = useLiveQuery(() => db.wishlist.orderBy('order').toArray(), [])
  /** Новий порядок одразу після перетягування (поки він записується в базу) */
  const [localOrder, setLocalOrder] = useState<string[] | null>(null)
  const written = useRef(false)
  // Щойно база повернула оновлений список — тимчасовий порядок більше не потрібен
  useEffect(() => {
    if (written.current) {
      written.current = false
      setLocalOrder(null)
    }
  }, [stored])
  const items = useMemo(() => {
    if (!stored || !localOrder) return stored
    const pos = new Map(localOrder.map((id, i) => [id, i]))
    return [...stored].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9))
  }, [stored, localOrder])
  const catalog = useCatalog((s) => s.books)
  const catalogStatus = useCatalog((s) => s.status)
  const download = useCatalog((s) => s.download)
  const setAddBookOpen = useUI((s) => s.setAddBookOpen)
  const [sheet, setSheet] = useState<{ item: WishItem | null; open: boolean }>({ item: null, open: false })
  const [busy, setBusy] = useState<string | null>(null)
  const [notFound, setNotFound] = useState<{ item: WishItem | null; open: boolean }>({ item: null, open: false })
  const listRef = useRef<HTMLDivElement>(null)
  const drag = useRef<DragState | null>(null)

  /* «Знайти» */
  const find = async (item: WishItem) => {
    if (!catalog.length && catalogStatus === 'error') {
      toast('Каталог недоступний — перевірте інтернет', 'error')
      return
    }
    const entry = findInCatalog(item, catalog)
    if (!entry) {
      setNotFound({ item, open: true })
      return
    }
    setBusy(item.id)
    try {
      const owned = await db.books.where('catalogId').equals(entry.id).first()
      if (!owned) await download(entry)
      await deleteWish(item.id)
      toast(owned ? `«${entry.title}» уже у вашій бібліотеці — прибрано з «Бажаних»` : `«${entry.title}» завантажено в бібліотеку`, 'success')
    } catch {
      toast('Не вдалося завантажити. Перевірте інтернет і спробуйте ще раз.', 'error')
    } finally {
      setBusy(null)
    }
  }

  /* Перетягування за ручку */
  const onGrab = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    const list = listRef.current
    if (!list || !items) return
    e.preventDefault()
    const rows = Array.from(list.querySelectorAll<HTMLElement>('.wish'))
    const index = rows.findIndex((r) => r.dataset.id === id)
    drag.current = { id, pointer: e.pointerId, startY: e.clientY, index, target: index, rects: rows.map((r) => r.getBoundingClientRect()), rows }
    e.currentTarget.setPointerCapture(e.pointerId)
    rows[index].classList.add('is-dragging')
  }

  const onDrag = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const dy = e.clientY - d.startY
    const self = d.rects[d.index]
    const center = self.top + self.height / 2 + dy
    // Нове місце — там, де опинився центр рядка
    let target = d.index
    d.rects.forEach((r, i) => {
      if (i < d.index && center < r.top + r.height / 2) target = Math.min(target, i)
      if (i > d.index && center > r.top + r.height / 2) target = Math.max(target, i)
    })
    d.target = target
    d.rows.forEach((row, i) => {
      if (i === d.index) row.style.transform = `translateY(${dy}px)`
      else if (i > d.index && i <= target) row.style.transform = `translateY(${-self.height}px)`
      else if (i < d.index && i >= target) row.style.transform = `translateY(${self.height}px)`
      else row.style.transform = ''
    })
  }

  const onDrop = async (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId || !items) return
    drag.current = null
    const ids = items.map((i) => i.id)
    const [moved] = ids.splice(d.index, 1)
    ids.splice(d.target, 0, moved)
    // Новий порядок у DOM і зняття зсувів — в одному кадрі, без «стрибка»
    d.rows.forEach((row) => (row.style.transition = 'none'))
    if (d.target !== d.index) flushSync(() => setLocalOrder(ids))
    d.rows.forEach((row) => {
      row.style.transform = ''
      row.classList.remove('is-dragging')
    })
    requestAnimationFrame(() => d.rows.forEach((row) => (row.style.transition = '')))
    window.setTimeout(() => d.rows.forEach((row) => (row.style.transition = '')), 100)
    if (d.target === d.index) return
    await reorderWishes(ids)
    written.current = true
  }

  return (
    <Screen
      title="Бажані"
      active={active}
      actions={
        <button className="icon-btn" aria-label="Додати твір" onClick={() => setSheet({ item: null, open: true })}>
          <Plus size={26} strokeWidth={2} />
        </button>
      }
    >
      {items && items.length === 0 && (
        <div className="empty" style={{ paddingTop: '10vh' }}>
          <Heart className="empty__icon" size={60} strokeWidth={1.1} />
          <div className="empty__title">Що хочеться прочитати</div>
          <div className="empty__text">Записуйте сюди книжки, про які чули, — і одним натисканням шукайте їх у Каталозі ABooks.</div>
          <button className="pill" onClick={() => setSheet({ item: null, open: true })}>
            <Plus size={20} /> Додати твір
          </button>
        </div>
      )}

      {items && items.length > 0 && (
        <>
          <div className="wishes" ref={listRef}>
            {items.map((item) => (
              <div key={item.id} className="wish" data-id={item.id}>
                <button
                  className="wish__grip"
                  aria-label="Перетягніть, щоб змінити порядок"
                  onPointerDown={(e) => onGrab(e, item.id)}
                  onPointerMove={onDrag}
                  onPointerUp={onDrop}
                  onPointerCancel={onDrop}
                >
                  <GripVertical size={20} />
                </button>
                <button className="wish__main" onClick={() => setSheet({ item, open: true })}>
                  <span className="wish__title">{item.title}</span>
                  {item.author && <span className="wish__author">{item.author}</span>}
                  {item.note && <span className="wish__note">{item.note}</span>}
                  <span className={`wish__priority p${item.priority}`} aria-label={`Пріоритет: ${PRIORITIES[item.priority - 1].label.toLowerCase()}`}>
                    {[1, 2, 3].map((n) => (
                      <i key={n} className={n <= item.priority ? 'on' : ''} />
                    ))}
                    {PRIORITIES[item.priority - 1].label}
                  </span>
                </button>
                <button className="pill pill--small pill--secondary wish__find" onClick={() => find(item)} disabled={busy === item.id}>
                  {busy === item.id ? <span className="spinner" /> : <Search size={15} />} Знайти
                </button>
              </div>
            ))}
          </div>
          <p className="group-footer">Тягніть за ручку ліворуч, щоб змінити порядок. Торкніться твору, щоб змінити чи видалити.</p>
        </>
      )}

      <WishSheet item={sheet.item} open={sheet.open} onClose={() => setSheet((s) => ({ ...s, open: false }))} />

      <Sheet open={notFound.open} onClose={() => setNotFound((s) => ({ ...s, open: false }))} title="Немає в каталозі">
        <p className="sheet-text">
          «{notFound.item?.title}» поки немає в Каталозі ABooks. Можна додати книжку своїм файлом — EPUB, FB2, DOCX, PDF або TXT.
        </p>
        <div className="sheet-actions">
          <button
            className="pill pill--block"
            onClick={() => {
              setNotFound((s) => ({ ...s, open: false }))
              setAddBookOpen(true)
            }}
          >
            Додати свій файл
          </button>
          <button className="pill pill--block pill--secondary" onClick={() => setNotFound((s) => ({ ...s, open: false }))}>
            Гаразд
          </button>
        </div>
      </Sheet>
    </Screen>
  )
}
