import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, CloudDownload, FileUp, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast, useUI } from '../../app/ui'
import { Screen } from '../../components/Screen'
import { Sheet } from '../../components/Sheet'
import { db } from '../../db/db'
import { requestPersistentStorage } from '../../db/storage'
import type { Book } from '../../db/types'
import { ImportError, importBookFile } from '../../import'
import { AllBooks } from './AllBooks'
import { useBookActions } from './BookActions'
import { NowReading, Shelf } from './BookItems'
import './library.css'

function AddBookSheet({ open, onClose, onPickFile }: { open: boolean; onClose: () => void; onPickFile: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Додати книжку">
      <div className="group">
        <button className="row row--icon" disabled>
          <span className="row__icon row__icon--catalog">
            <CloudDownload size={17} />
          </span>
          <span className="row__main">
            <span className="row__line">Каталог ABooks</span>
            <span className="row__sub">Книжки, підготовлені для вас, — незабаром</span>
          </span>
        </button>
        <button className="row row--icon" onClick={onPickFile}>
          <span className="row__icon">
            <FileUp size={17} />
          </span>
          <span className="row__main">
            <span className="row__line">Свій файл</span>
            <span className="row__sub">EPUB або TXT — з «Файлів», iCloud чи комп'ютера</span>
          </span>
        </button>
      </div>
      <p className="group-footer">FB2, HTML, DOCX і PDF з'являться в наступному оновленні.</p>
    </Sheet>
  )
}

function EmptyLibrary({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="empty empty--library">
      <BookOpen className="empty__icon" size={64} strokeWidth={1.1} />
      <div className="empty__title">Бібліотека порожня</div>
      <div className="empty__text">Додайте книжку з телефона — EPUB або TXT. Згодом тут з'явиться й Каталог ABooks.</div>
      <button className="pill" onClick={onAdd}>
        <Plus size={20} /> Додати книжку
      </button>
    </div>
  )
}

/** Вкладка «Бібліотека» */
export function Library({ active }: { active: boolean }) {
  const books = useLiveQuery(() => db.books.toArray(), [])
  const openReader = useUI((s) => s.openReader)
  const actions = useBookActions()
  const [addOpen, setAddOpen] = useState(false)
  const [importing, setImporting] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // Вибір файлу треба запускати прямо з натискання (вимога Safari)
  const pickFile = () => {
    setAddOpen(false)
    fileInput.current?.click()
  }

  const importFiles = async (files: File[]) => {
    for (const file of files) {
      setImporting(file.name)
      try {
        const book = await importBookFile(file)
        toast(`«${book.title}» додано`, 'success')
      } catch (err) {
        console.error(err)
        toast(err instanceof ImportError ? err.message : `Не вдалося відкрити «${file.name}»`, 'error')
      }
    }
    setImporting(null)
    // Після першої книжки просимо в браузера постійне сховище
    requestPersistentStorage()
  }

  const { current, recent, finished } = useMemo(() => {
    const list = books ?? []
    return {
      current: list
        .filter((b) => b.status === 'reading')
        .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))[0] as Book | undefined,
      recent: [...list].sort((a, b) => b.addedAt - a.addedAt).slice(0, 12),
      finished: list.filter((b) => b.status === 'finished').sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)),
    }
  }, [books])

  const handlers = { onOpen: (b: Book) => openReader(b.id), onMenu: actions.open }

  return (
    <Screen
      title="Бібліотека"
      active={active}
      actions={
        <button className="icon-btn" aria-label="Додати книжку" onClick={() => setAddOpen(true)}>
          <Plus size={26} strokeWidth={2} />
        </button>
      }
    >
      {importing && (
        <div className="importing" role="status">
          <span className="spinner" aria-hidden />
          <span>Додаю «{importing}»…</span>
        </div>
      )}

      {books === undefined ? null : books.length === 0 ? (
        <EmptyLibrary onAdd={() => setAddOpen(true)} />
      ) : (
        <>
          {current && <NowReading book={current} {...handlers} />}
          <Shelf title="Нещодавно додані" books={recent} {...handlers} />
          <Shelf title="Прочитані" books={finished} {...handlers} />
          <AllBooks books={books} {...handlers} />
        </>
      )}

      <input
        ref={fileInput}
        type="file"
        multiple
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) importFiles(files)
        }}
      />
      <AddBookSheet open={addOpen} onClose={() => setAddOpen(false)} onPickFile={pickFile} />
      {actions.element}
    </Screen>
  )
}
