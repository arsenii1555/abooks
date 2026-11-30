import { X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  /** Показувати кнопку «×» у заголовку */
  closeButton?: boolean
  /** Затемнювати фон (для «Аа» — ні, щоб бачити зміни на сторінці) */
  dim?: boolean
  /** Додатковий клас панелі (напр. щоб зробити аркуш нижчим) */
  className?: string
  /** Колір, яким ледь тонується фон аркуша (напр. колір обкладинки) */
  tint?: string
}

/**
 * Нижній аркуш (bottom sheet) як в iOS: виїжджає знизу, має «ручку»,
 * його можна стягнути пальцем вниз або закрити тапом по затемненню.
 */
export function Sheet({ open, onClose, title, children, closeButton = true, dim = true, className = '', tint }: SheetProps) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null)

  // Монтуємо → наступний кадр показуємо (щоб спрацював transition); закриття — навпаки
  useEffect(() => {
    if (open) {
      setMounted(true)
      let f2 = 0
      const f1 = requestAnimationFrame(() => {
        f2 = requestAnimationFrame(() => setShown(true))
      })
      // Запасний варіант, якщо кадри анімації не малюються (застосунок у фоні)
      const t = window.setTimeout(() => setShown(true), 120)
      return () => {
        cancelAnimationFrame(f1)
        cancelAnimationFrame(f2)
        window.clearTimeout(t)
      }
    }
    setShown(false)
    const t = window.setTimeout(() => setMounted(false), 450)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    drag.current = { y0: e.clientY, t0: performance.now(), dy: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = panel.current
    if (!d || !el) return
    const raw = e.clientY - d.y0
    // Вгору — з сильним «опором», як в iOS
    d.dy = raw > 0 ? raw : raw / 6
    el.style.transition = 'none'
    el.style.transform = `translateY(${d.dy}px)`
  }

  const onPointerUp = () => {
    const d = drag.current
    const el = panel.current
    drag.current = null
    if (!d || !el) return
    const velocity = d.dy / Math.max(1, performance.now() - d.t0) // px/мс
    el.style.transition = ''
    el.style.transform = ''
    if (d.dy > el.offsetHeight * 0.3 || (d.dy > 20 && velocity > 0.5)) onClose()
  }

  if (!mounted) return null

  return createPortal(
    <div className={`sheet-root${shown ? ' is-shown' : ''}${dim ? '' : ' sheet-root--clear'}`}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div ref={panel} className={`sheet ${className}${tint ? ' sheet--tinted' : ''}`} style={tint ? ({ '--tint': tint } as CSSProperties) : undefined} role="dialog" aria-modal="true" aria-label={title}>
        <div
          className="sheet__drag"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="sheet__grabber" />
          {title && (
            <div className="sheet__header">
              <h2 className="sheet__title">{title}</h2>
              {closeButton && (
                <button className="sheet__close" onClick={onClose} aria-label="Закрити">
                  <X size={18} strokeWidth={2.4} />
                </button>
              )}
            </div>
          )}
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
