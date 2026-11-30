/**
 * Плаваюча панель виділення (кольори, нотатка, копіювати) і редактор нотатки.
 */
import { Copy, MessageSquareText, Trash2 } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Sheet } from '../../components/Sheet'
import { HIGHLIGHT_COLORS } from '../../db/annotations'
import type { Highlight, HighlightColor } from '../../db/types'

interface ToolbarProps {
  rect: DOMRect
  /** Колір наявного виділення (для меню вже виділеного тексту) */
  activeColor?: HighlightColor
  onColor: (color: HighlightColor) => void
  onNote: () => void
  onCopy: () => void
  onDelete?: () => void
}

/**
 * Панель з'являється під виділеним текстом (над ним iOS показує своє меню «Скопіювати…»),
 * а якщо внизу немає місця — над ним.
 */
export function HighlightToolbar({ rect, activeColor, onColor, onNote, onCopy, onDelete }: ToolbarProps) {
  const width = onDelete ? 330 : 290
  const vw = window.innerWidth
  const vh = window.innerHeight
  const below = rect.bottom + 64 < vh - 30
  const top = below ? rect.bottom + 14 : Math.max(60, rect.top - 62)
  const left = Math.min(Math.max(10, rect.left + rect.width / 2 - width / 2), vw - width - 10)

  return (
    <div className="hl-toolbar" style={{ top, left, width }} role="toolbar" aria-label="Виділення" onPointerDown={(e) => e.preventDefault()}>
      {HIGHLIGHT_COLORS.map((c) => (
        <button
          key={c.id}
          className={`hl-toolbar__color${activeColor === c.id ? ' is-active' : ''}`}
          style={{ background: c.swatch }}
          aria-label={c.name}
          onClick={() => onColor(c.id)}
        />
      ))}
      <span className="hl-toolbar__sep" />
      <button className="hl-toolbar__btn" onClick={onNote} aria-label="Нотатка">
        <MessageSquareText size={20} />
      </button>
      <button className="hl-toolbar__btn" onClick={onCopy} aria-label="Копіювати">
        <Copy size={19} />
      </button>
      {onDelete && (
        <button className="hl-toolbar__btn hl-toolbar__btn--danger" onClick={onDelete} aria-label="Видалити виділення">
          <Trash2 size={19} />
        </button>
      )}
    </div>
  )
}

interface NoteProps {
  highlight: Highlight | null
  open: boolean
  onClose: () => void
  onSave: (note: string) => void
}

export function NoteSheet({ highlight, open, onClose, onSave }: NoteProps) {
  const [text, setText] = useState('')
  useEffect(() => {
    if (open) setText(highlight?.note ?? '')
  }, [open, highlight])

  return (
    <Sheet open={open} onClose={onClose} title="Нотатка">
      <div className="note-sheet">
        {highlight && (
          <blockquote className="note-sheet__quote">
            <mark className="hl-mark" style={{ '--hl': HIGHLIGHT_COLORS.find((c) => c.id === highlight.color)?.swatch } as CSSProperties}>
              {highlight.text}
            </mark>
          </blockquote>
        )}
        <textarea
          className="note-sheet__input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ваша думка про цей фрагмент…"
          rows={5}
          autoFocus
        />
        <button className="pill pill--block" onClick={() => onSave(text.trim())}>
          Зберегти
        </button>
      </div>
    </Sheet>
  )
}
