import { useRef, type MouseEvent, type PointerEvent } from 'react'

/**
 * Довге натискання (≈0,45 с) для тач-екранів + правий клік мишею на комп'ютері.
 * Якщо палець зрушив (прокручування) — довге натискання скасовується.
 * Після спрацювання звичайний «клік» ігнорується.
 */
export function useLongPress(onLongPress: (el: HTMLElement) => void, delay = 450) {
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  const cancel = () => {
    window.clearTimeout(timer.current)
    start.current = null
  }

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0) return
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      const el = e.currentTarget
      el.classList.add('is-pressing')
      timer.current = window.setTimeout(() => {
        fired.current = true
        el.classList.remove('is-pressing')
        onLongPress(el)
      }, delay)
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = start.current
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) {
        e.currentTarget.classList.remove('is-pressing')
        cancel()
      }
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      e.currentTarget.classList.remove('is-pressing')
      cancel()
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      e.currentTarget.classList.remove('is-pressing')
      cancel()
    },
    onPointerLeave(e: PointerEvent<HTMLElement>) {
      e.currentTarget.classList.remove('is-pressing')
      cancel()
    },
    onContextMenu(e: MouseEvent<HTMLElement>) {
      e.preventDefault()
      if (!fired.current) {
        fired.current = true
        cancel()
        onLongPress(e.currentTarget)
      }
    },
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (fired.current) {
        e.preventDefault()
        e.stopPropagation()
        fired.current = false
      }
    },
  }
}
