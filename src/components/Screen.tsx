import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useUI } from '../app/ui'

interface ScreenProps {
  title: string
  active: boolean
  /** Кнопки праворуч у верхній панелі */
  actions?: ReactNode
  /** Кнопка ліворуч (напр. «‹ Бібліотека») */
  leading?: ReactNode
  /** Потягнути список униз, щоб оновити */
  onPullRefresh?: () => void
  refreshing?: boolean
  className?: string
  children: ReactNode
}

const PULL_DISTANCE = 70

/**
 * Екран з великим заголовком (як Large Title в iOS).
 * При прокручуванні великий заголовок ховається під панель, а в її центрі
 * плавно з'являється компактний; панель стає напівпрозорою з розмиттям.
 */
export function Screen({ title, active, actions, leading, onPullRefresh, refreshing, className = '', children }: ScreenProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const scrollTopTick = useUI((s) => s.scrollTopTick)
  const pullRef = useRef(onPullRefresh)
  pullRef.current = onPullRefresh

  // Повторне натискання на активну вкладку — прокрутити вгору
  useEffect(() => {
    if (active && scrollTopTick) ref.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [scrollTopTick])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let frame = 0
    let pulled = false
    const update = () => {
      frame = 0
      const y = el.scrollTop
      // 0..1 — наскільки великий заголовок сховався
      const t = Math.min(1, Math.max(0, y / 38))
      el.style.setProperty('--lt-hide', String(t))
      // Потягування вниз (гумовий ефект iOS) трохи збільшує заголовок
      el.style.setProperty('--lt-scale', String(1 + Math.min(0.12, Math.max(0, -y) / 500)))
      el.style.setProperty('--ptr', String(Math.min(1, Math.max(0, -y) / PULL_DISTANCE)))
      setCollapsed(y > 34)
    }
    const onScroll = () => {
      if (el.scrollTop < -PULL_DISTANCE) pulled = true
      if (!frame) frame = requestAnimationFrame(update)
    }
    // Відпустили палець, потягнувши достатньо, — оновити
    const onTouchEnd = () => {
      if ((pulled || el.scrollTop < -PULL_DISTANCE) && pullRef.current) pullRef.current()
      pulled = false
    }
    update()
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('touchend', onTouchEnd)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div ref={ref} className={`screen${active ? ' is-active' : ''} ${className}`} aria-hidden={!active}>
      <header className={`navbar${collapsed ? ' is-collapsed' : ''}`}>
        {leading && <div className="navbar__leading">{leading}</div>}
        <div className="navbar__title" aria-hidden={!collapsed}>
          {title}
        </div>
        <div className="navbar__actions">{actions}</div>
      </header>
      {onPullRefresh && (
        <div className={`ptr${refreshing ? ' is-refreshing' : ''}`} aria-hidden>
          <RefreshCw size={20} />
        </div>
      )}
      <h1 className="large-title">{title}</h1>
      <div className="screen__body">{children}</div>
    </div>
  )
}
