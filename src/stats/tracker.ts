/**
 * Таймер читання. Рахує лише «живий» час:
 *  - книжка відкрита й застосунок на екрані (Page Visibility API);
 *  - не більше 3 хвилин від останньої дії (гортання, дотик) — далі пауза.
 * Результат — сесії в IndexedDB (таблиця sessions), з яких рахується статистика.
 */
import { db } from '../db/db'
import type { ReadingSession } from '../db/types'

const IDLE_LIMIT = 3 * 60 * 1000
const TICK = 5000
/** Після такої перерви (або нового дня) починається нова сесія */
const NEW_SESSION_GAP = 30 * 60 * 1000

const dayKey = (t: number) => new Date(t).toDateString()

export class ReadingTracker {
  private session: ReadingSession | null = null
  private lastActivity = Date.now()
  private lastTick = Date.now()
  private lastCounted = 0
  private timer = 0
  private saveTimer = 0
  /** Записи йдуть по черзі, щоб одна сесія не записалась двічі як дві різні */
  private queue: Promise<void> = Promise.resolve()

  constructor(private bookId: string) {}

  start() {
    this.lastActivity = Date.now()
    this.lastTick = Date.now()
    this.timer = window.setInterval(() => this.tick(), TICK)
    // Зберігаємо раз на хвилину, щоб нічого не загубилося, якщо застосунок закриють
    this.saveTimer = window.setInterval(() => void this.flush(), 60_000)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('pointerdown', this.onActivity, { passive: true })
    window.addEventListener('keydown', this.onActivity)
  }

  /** Будь-яка дія читача (гортання, дотик) */
  activity() {
    this.lastActivity = Date.now()
  }

  /** Прочитано ще стільки символів (з гортання вперед) */
  addChars(chars: number) {
    if (chars <= 0) return
    this.activity()
    const now = Date.now()
    this.ensureSession(now).chars += chars
    this.lastCounted = now
  }

  private onActivity = () => this.activity()

  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.tick()
      void this.flush()
    } else {
      // Повернулися в застосунок: час «у фоні» не рахуємо
      this.lastTick = Date.now()
      this.lastActivity = Date.now()
    }
  }

  private ensureSession(now: number): ReadingSession {
    const s = this.session
    if (!s || dayKey(s.start) !== dayKey(now) || now - this.lastCounted > NEW_SESSION_GAP) {
      if (s) void this.flush()
      this.session = { bookId: this.bookId, start: now, end: now, seconds: 0, chars: 0 }
      this.lastCounted = now
    }
    return this.session!
  }

  private tick() {
    const now = Date.now()
    const delta = Math.min(now - this.lastTick, TICK * 2)
    this.lastTick = now
    const active = document.visibilityState === 'visible' && now - this.lastActivity <= IDLE_LIMIT
    if (!active || delta <= 0) return
    const s = this.ensureSession(now)
    s.seconds += delta / 1000
    s.end = now
    this.lastCounted = now
  }

  /** Записує поточну сесію (створює або оновлює запис) */
  flush(): Promise<void> {
    const s = this.session
    if (!s || (s.seconds < 1 && s.chars === 0)) return this.queue
    this.queue = this.queue.then(async () => {
      const id = await db.sessions.put({ ...s, seconds: Math.round(s.seconds), chars: Math.round(s.chars) })
      s.id = id as number
    })
    return this.queue
  }

  stop() {
    this.tick()
    window.clearInterval(this.timer)
    window.clearInterval(this.saveTimer)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('pointerdown', this.onActivity)
    window.removeEventListener('keydown', this.onActivity)
    void this.flush()
  }
}
