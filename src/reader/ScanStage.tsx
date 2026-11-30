/**
 * Простий режим перегляду сторінок для PDF-сканів (без текстового шару):
 * сторінка малюється як зображення на весь екран, тапи по краях і свайпи гортають.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { toast } from '../app/ui'
import { db } from '../db/db'
import { loadPdfJs } from '../lib/pdfjs'

type PdfDoc = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfJs>>['getDocument']>['promise']>

interface Props {
  bookId: string
  page: number
  pages: number
  barsVisible: boolean
  onPage: (page: number) => void
  onTapCenter: () => void
  onEnd: () => void
}

export function ScanStage({ bookId, page, pages, barsVisible, onPage, onTapCenter, onEnd }: Props) {
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const down = useRef<{ x: number; y: number; t: number } | null>(null)

  // Відкриваємо збережений PDF
  useEffect(() => {
    let cancelled = false
    let destroy: (() => void) | null = null
    ;(async () => {
      const file = await db.files.get(bookId)
      if (!file) {
        toast('Файл PDF не знайдено', 'error')
        return
      }
      const pdfjs = await loadPdfJs()
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.blob.arrayBuffer()) })
      destroy = () => void task.destroy()
      const d = await task.promise
      if (!cancelled) setDoc(d)
    })()
    return () => {
      cancelled = true
      destroy?.()
    }
  }, [bookId])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => setSize({ w: box.clientWidth, h: box.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [])

  // Малюємо сторінку в чіткості екрана (з урахуванням Retina)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!doc || !canvas || !size.w) return
    let cancelled = false
    let cancelRender: (() => void) | null = null
    ;(async () => {
      const p = await doc.getPage(Math.min(page + 1, doc.numPages))
      if (cancelled) return
      const base = p.getViewport({ scale: 1 })
      const fit = Math.min(size.w / base.width, size.h / base.height)
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      const viewport = p.getViewport({ scale: fit * dpr })
      const off = document.createElement('canvas')
      off.width = Math.round(viewport.width)
      off.height = Math.round(viewport.height)
      const task = p.render({ canvas: off, viewport, intent: 'print' })
      cancelRender = () => task.cancel()
      try {
        await task.promise
      } catch {
        return
      }
      if (cancelled) return
      canvas.width = off.width
      canvas.height = off.height
      canvas.style.width = `${off.width / dpr}px`
      canvas.style.height = `${off.height / dpr}px`
      canvas.getContext('2d')?.drawImage(off, 0, 0)
    })()
    return () => {
      cancelled = true
      cancelRender?.()
    }
  }, [doc, page, size])

  const go = (p: number) => {
    if (p >= pages) return onEnd()
    if (p >= 0) onPage(p)
  }

  const onDown = (e: PointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY, t: performance.now() }
  }
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = down.current
    down.current = null
    if (!d) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - d.y)) return go(page + (dx < 0 ? 1 : -1))
    if (Math.hypot(dx, e.clientY - d.y) > 10 || performance.now() - d.t > 450) return
    if (barsVisible) return onTapCenter()
    const rect = e.currentTarget.getBoundingClientRect()
    const rx = (e.clientX - rect.left) / rect.width
    if (rx < 0.28) go(page - 1)
    else if (rx > 0.72) go(page + 1)
    else onTapCenter()
  }

  return (
    <div ref={boxRef} className="rd-scan" onPointerDown={onDown} onPointerUp={onUp}>
      <canvas ref={canvasRef} key={page} className="rd-scan__page" />
      <div className="rd-folio--fixed">
        {page + 1} з {pages}
      </div>
    </div>
  )
}
