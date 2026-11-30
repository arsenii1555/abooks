/**
 * Статистика читання з сесій: хвилини, сторінки, дні читання, серії, прочитані книжки.
 * «Сторінка» — умовна друкована сторінка ≈ 1800 символів (як і в каталозі).
 */
import type { Book, ReadingSession } from '../db/types'

export const CHARS_PER_PAGE = 1800

export type Period = 'week' | 'month' | 'year'

const pad = (n: number) => String(n).padStart(2, '0')

/** Ключ дня за місцевим часом: «2026-11-30» */
export function dayKey(t: number | Date): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export interface DayStat {
  seconds: number
  chars: number
}

/** Сесії → статистика по днях */
export function byDay(sessions: ReadingSession[]): Map<string, DayStat> {
  const map = new Map<string, DayStat>()
  for (const s of sessions) {
    const key = dayKey(s.start)
    const d = map.get(key) ?? { seconds: 0, chars: 0 }
    d.seconds += s.seconds
    d.chars += s.chars
    map.set(key, d)
  }
  return map
}

/** Дні, коли читали не менше порогу */
export function readingDays(days: Map<string, DayStat>, thresholdMinutes: number): Set<string> {
  const set = new Set<string>()
  for (const [key, d] of days) if (d.seconds >= thresholdMinutes * 60) set.add(key)
  return set
}

/** Понеділок поточного тижня, 00:00 */
export function startOfWeek(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const shift = (d.getDay() + 6) % 7 // Пн = 0
  d.setDate(d.getDate() - shift)
  return d
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/**
 * Серії днів читання.
 * Поточна — скільки днів поспіль аж до сьогодні (якщо сьогодні ще не читали — до вчора: серія ще жива).
 */
export function streaks(days: Set<string>, now = new Date()): { current: number; longest: number } {
  let current = 0
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!days.has(dayKey(cursor))) cursor = addDays(cursor, -1)
  while (days.has(dayKey(cursor))) {
    current++
    cursor = addDays(cursor, -1)
  }

  let longest = 0
  let run = 0
  let prev: Date | null = null
  for (const key of [...days].sort()) {
    const [y, m, d] = key.split('-').map(Number)
    const date = new Date(y, m - 1, d)
    run = prev && dayKey(addDays(prev, 1)) === key ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = date
  }
  return { current, longest: Math.max(longest, current) }
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const MONTHS = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру']
const MONTHS_FULL = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']

export interface Bar {
  /** Підпис під стовпчиком (може бути порожнім, щоб не тіснити вісь) */
  label: string
  /** Повна назва для підказки: «Пн, 24 листопада» */
  title: string
  minutes: number
  /** Майбутній день/місяць — показуємо блідо */
  future: boolean
}

export interface PeriodStats {
  minutes: number
  pages: number
  finished: number
  readingDays: number
  bars: Bar[]
}

export function periodStats(
  period: Period,
  days: Map<string, DayStat>,
  books: Book[],
  thresholdMinutes: number,
  now = new Date(),
): PeriodStats {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let start: Date
  let end: Date
  const bars: Bar[] = []

  const sumDays = (from: Date, to: Date) => {
    let seconds = 0
    let chars = 0
    let reading = 0
    for (let d = new Date(from); d < to; d = addDays(d, 1)) {
      const s = days.get(dayKey(d))
      if (!s) continue
      seconds += s.seconds
      chars += s.chars
      if (s.seconds >= thresholdMinutes * 60) reading++
    }
    return { seconds, chars, reading }
  }

  if (period === 'week') {
    start = startOfWeek(now)
    end = addDays(start, 7)
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i)
      bars.push({
        label: WEEKDAYS[i],
        title: `${WEEKDAYS[i]}, ${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`,
        minutes: Math.round((days.get(dayKey(d))?.seconds ?? 0) / 60),
        future: d > today,
      })
    }
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1)
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    for (let d = new Date(start); d < end; d = addDays(d, 1)) {
      const n = d.getDate()
      bars.push({
        label: n === 1 || n % 7 === 1 ? String(n) : '',
        title: `${n} ${MONTHS_FULL[d.getMonth()]}`,
        minutes: Math.round((days.get(dayKey(d))?.seconds ?? 0) / 60),
        future: d > today,
      })
    }
  } else {
    start = new Date(now.getFullYear(), 0, 1)
    end = new Date(now.getFullYear() + 1, 0, 1)
    for (let m = 0; m < 12; m++) {
      const from = new Date(now.getFullYear(), m, 1)
      const to = new Date(now.getFullYear(), m + 1, 1)
      bars.push({
        label: MONTHS[m].slice(0, 1),
        title: `${MONTHS[m]} ${now.getFullYear()}`,
        minutes: Math.round(sumDays(from, to).seconds / 60),
        future: from > today,
      })
    }
  }

  const total = sumDays(start, end)
  const finished = books.filter((b) => b.status === 'finished' && b.finishedAt && b.finishedAt >= +start && b.finishedAt < +end).length
  return {
    minutes: Math.round(total.seconds / 60),
    pages: Math.round(total.chars / CHARS_PER_PAGE),
    finished,
    readingDays: total.reading,
    bars,
  }
}

/** «2 год 15 хв» / «45 хв» */
export function formatMinutes(min: number): { value: string; unit: string } {
  if (min < 60) return { value: String(min), unit: 'хв' }
  const h = Math.floor(min / 60)
  const m = min % 60
  return { value: m ? `${h}:${pad(m)}` : String(h), unit: 'год' }
}
