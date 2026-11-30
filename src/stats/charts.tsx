/**
 * Маленькі візуалізації для «Профілю»: кільце цілі, шкала тижня, стовпчиковий графік.
 * Одна серія даних у кольорі акценту: легенди немає (назву дає заголовок),
 * значення показується лише для вибраного стовпчика (дотик або наведення).
 */
import { useState } from 'react'
import type { Bar } from './stats'

/* ---------- Кільце цілі на рік ---------- */

export function GoalRing({ done, goal, size = 132 }: { done: number; goal: number; size?: number }) {
  const r = (size - 14) / 2
  const c = 2 * Math.PI * r
  const p = Math.min(1, goal > 0 ? done / goal : 0)
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`Прочитано ${done} з ${goal}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} />
        <circle
          className="ring__bar"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring__center">
        <div className="ring__value">{done}</div>
        <div className="ring__goal">з {goal}</div>
      </div>
    </div>
  )
}

/* ---------- Шкала тижня: сім кружечків ---------- */

export interface WeekDay {
  label: string
  read: boolean
  today: boolean
  future: boolean
  minutes: number
}

export function WeekDots({ days }: { days: WeekDay[] }) {
  return (
    <div className="week" role="list" aria-label="Дні читання цього тижня">
      {days.map((d) => (
        <div
          key={d.label}
          className={`week__day${d.read ? ' is-read' : ''}${d.today ? ' is-today' : ''}${d.future ? ' is-future' : ''}`}
          role="listitem"
          aria-label={`${d.label}: ${d.read ? 'день читання' : 'не зараховано'}, ${d.minutes} хв`}
        >
          <span className="week__dot">{d.read && <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>
          <span className="week__label">{d.label}</span>
        </div>
      ))}
    </div>
  )
}

/* ---------- Стовпчиковий графік хвилин ---------- */

const H = 120
const TOP = 22

function niceMax(v: number): number {
  if (v <= 10) return 10
  const steps = [15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 480, 600, 900, 1200, 1800, 2400, 3600, 6000]
  return steps.find((s) => s >= v) ?? Math.ceil(v / 1000) * 1000
}

export function MinutesChart({ bars, defaultIndex }: { bars: Bar[]; defaultIndex: number }) {
  const [selected, setSelected] = useState<number | null>(null)
  const active = selected ?? defaultIndex
  const max = niceMax(Math.max(...bars.map((b) => b.minutes), 1))
  const n = bars.length
  const gap = n > 12 ? 2 : 6
  const W = 100 // ширина у відсотках: кожен стовпчик — частка
  const slot = W / n
  const sel = bars[active]

  return (
    <div className="chart">
      <div className="chart__tip" aria-live="polite">
        {sel && (
          <>
            <span className="chart__tip-value">{sel.minutes} хв</span>
            <span className="chart__tip-label">{sel.title}</span>
          </>
        )}
      </div>
      <div className="chart__plot" style={{ height: H + TOP }} onPointerLeave={() => setSelected(null)}>
        {/* Ледь помітна лінія максимуму з підписом */}
        <div className="chart__grid" style={{ top: TOP }}>
          <span>{max} хв</span>
        </div>
        <div className="chart__base" />
        {bars.map((b, i) => {
          const h = b.minutes > 0 ? Math.max(4, (b.minutes / max) * H) : 0
          return (
            <button
              key={i}
              className={`chart__slot${i === active ? ' is-active' : ''}${b.future ? ' is-future' : ''}`}
              style={{ left: `${i * slot}%`, width: `${slot}%` }}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setSelected(i)}
              onClick={() => setSelected(i)}
              aria-label={`${b.title}: ${b.minutes} хв`}
            >
              <span className="chart__bar" style={{ height: h, left: gap / 2, right: gap / 2 }} />
            </button>
          )
        })}
      </div>
      <div className="chart__labels" aria-hidden>
        {bars.map((b, i) => (
          <span key={i} style={{ left: `${(i + 0.5) * slot}%` }}>
            {b.label}
          </span>
        ))}
      </div>
      {/* Таблиця для екранних читачів */}
      <table className="visually-hidden">
        <tbody>
          {bars.map((b, i) => (
            <tr key={i}>
              <th>{b.title}</th>
              <td>{b.minutes} хв</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
