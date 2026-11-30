import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface MenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  destructive?: boolean
  checked?: boolean
  /** Почати нову групу пунктів (товстіший роздільник) */
  groupStart?: boolean
}

interface Props {
  /** Де був елемент, на якому натиснули */
  anchor: DOMRect
  /** Що показати збільшеним над розмитим фоном (напр. обкладинку) */
  preview: ReactNode
  items: MenuItem[]
  onClose: () => void
}

const MENU_WIDTH = 250
const ITEM_H = 44

/**
 * Контекстне меню довгого натискання: фон розмивається, обкладинка трохи збільшується,
 * поруч з'являється меню дій.
 */
export function ContextMenu({ anchor, preview, items, onClose }: Props) {
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(true))
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(f)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const close = () => {
    setShown(false)
    window.setTimeout(onClose, 220)
  }

  // Меню під елементом, а якщо не влазить — над ним
  const vw = window.innerWidth
  const vh = window.innerHeight
  const menuH = items.length * ITEM_H + items.filter((i) => i.groupStart).length * 8
  const below = anchor.bottom + 12 + menuH < vh - 24
  const top = below ? anchor.bottom + 12 : Math.max(24, anchor.top - 12 - menuH)
  const left = Math.min(Math.max(12, anchor.left), vw - MENU_WIDTH - 12)

  return createPortal(
    <div className={`ctx-root${shown ? ' is-shown' : ''}`} onClick={close}>
      <div className="ctx-backdrop" />
      <div
        className="ctx-preview"
        style={{ left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height }}
      >
        {preview}
      </div>
      <div
        className={`ctx-menu${below ? '' : ' ctx-menu--above'}`}
        role="menu"
        style={{ left, top, width: MENU_WIDTH }}
        onClick={(e) => e.stopPropagation()}
      >
        {items.map((item, i) => (
          <button
            key={i}
            role="menuitem"
            className={`ctx-item${item.destructive ? ' is-destructive' : ''}${item.groupStart && i > 0 ? ' is-group' : ''}`}
            onClick={() => {
              close()
              item.onSelect()
            }}
          >
            <span className="ctx-item__label">{item.label}</span>
            <span className="ctx-item__icon">{item.icon}</span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
