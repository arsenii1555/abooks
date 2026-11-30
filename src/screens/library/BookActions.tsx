/**
 * Дії з книжкою (довге натискання / кнопка «…»): читати, змінити статус,
 * редагувати назву/автора/мову, видалити.
 */
import { BookOpen, Check, Info, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast, useUI } from '../../app/ui'
import { BookCover, forgetCover } from '../../components/BookCover'
import { ContextMenu, type MenuItem } from '../../components/ContextMenu'
import { Sheet } from '../../components/Sheet'
import { deleteBook, setBookStatus, updateBook } from '../../db/books'
import type { Book, BookStatus } from '../../db/types'
import { LANGUAGES, langName } from '../../lib/language'

const STATUSES: { value: BookStatus; label: string }[] = [
  { value: 'new', label: 'Не почато' },
  { value: 'reading', label: 'Читаю' },
  { value: 'finished', label: 'Прочитано' },
]

function EditBookSheet({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  const [language, setLanguage] = useState(book.language)
  const known = book.language in LANGUAGES

  const save = async () => {
    await updateBook(book.id, { title: title.trim(), author: author.trim() || 'Невідомий автор', language })
    toast('Зміни збережено', 'success')
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Редагувати книжку">
      <div className="group">
        <label className="field-label" htmlFor="edit-title">
          Назва
        </label>
        <input id="edit-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <label className="field-label" htmlFor="edit-author">
          Автор
        </label>
        <input id="edit-author" className="field" value={author} onChange={(e) => setAuthor(e.target.value)} />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <label className="field-label" htmlFor="edit-lang">
          Мова книжки
        </label>
        <select id="edit-lang" className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {!known && <option value={book.language}>{langName(book.language)}</option>}
          {Object.entries(LANGUAGES).map(([code, info]) => (
            <option key={code} value={code}>
              {info.name}
            </option>
          ))}
        </select>
      </div>
      <p className="group-footer">Мова потрібна для правильних переносів слів і пошуку.</p>
      <div className="sheet-actions">
        <button className="pill pill--block" onClick={save} disabled={!title.trim()}>
          Зберегти
        </button>
      </div>
    </Sheet>
  )
}

function ConfirmDeleteSheet({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const confirm = async () => {
    onClose()
    await deleteBook(book.id)
    forgetCover(book.id)
    toast(`«${book.title}» видалено`)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Видалити книжку?">
      <p className="sheet-text">
        «{book.title}» разом із прогресом, закладками й нотатками буде видалено з цього пристрою. Цю дію не можна
        скасувати.
      </p>
      <div className="sheet-actions">
        <button className="pill pill--block pill--danger" onClick={confirm}>
          Видалити
        </button>
        <button className="pill pill--block pill--secondary" onClick={onClose}>
          Скасувати
        </button>
      </div>
    </Sheet>
  )
}

/** Хук повертає функцію відкриття меню і JSX, який треба відрендерити на екрані */
export function useBookActions() {
  const openReader = useUI((s) => s.openReader)
  const openCard = useUI((s) => s.openCard)
  const [menu, setMenu] = useState<{ book: Book; rect: DOMRect } | null>(null)
  const [edit, setEdit] = useState<{ book: Book; open: boolean } | null>(null)
  const [remove, setRemove] = useState<{ book: Book; open: boolean } | null>(null)

  const open = (book: Book, el: HTMLElement) => setMenu({ book, rect: el.getBoundingClientRect() })

  const items = (book: Book): MenuItem[] => [
    {
      label: book.status === 'reading' ? 'Продовжити читання' : 'Читати',
      icon: <BookOpen size={19} />,
      onSelect: () => openReader(book.id),
    },
    { label: 'Про книжку', icon: <Info size={19} />, onSelect: () => openCard({ kind: 'book', id: book.id }) },
    ...STATUSES.map(
      (s, i): MenuItem => ({
        label: s.label,
        icon: book.status === s.value ? <Check size={19} /> : null,
        groupStart: i === 0,
        onSelect: async () => {
          if (book.status === s.value) return
          await setBookStatus(book.id, s.value)
          if (s.value === 'finished') toast('Додано до прочитаних', 'success')
        },
      }),
    ),
    { label: 'Редагувати', icon: <Pencil size={19} />, groupStart: true, onSelect: () => setEdit({ book, open: true }) },
    { label: 'Видалити', icon: <Trash2 size={19} />, destructive: true, onSelect: () => setRemove({ book, open: true }) },
  ]

  const element = (
    <>
      {menu && (
        <ContextMenu
          anchor={menu.rect}
          preview={<BookCover book={menu.book} />}
          items={items(menu.book)}
          onClose={() => setMenu(null)}
        />
      )}
      {edit && (
        <EditBookSheet key={edit.book.id} book={edit.book} open={edit.open} onClose={() => setEdit({ ...edit, open: false })} />
      )}
      {remove && <ConfirmDeleteSheet book={remove.book} open={remove.open} onClose={() => setRemove({ ...remove, open: false })} />}
    </>
  )

  return { open, element }
}
