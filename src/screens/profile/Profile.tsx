/**
 * Вкладка «Профіль»: ціль на рік, дні читання цього тижня, статистика за тиждень/місяць/рік,
 * трофеї (прочитані книжки), налаштування, резервна копія і сховище.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Moon, Plus, Sun } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSettings, type ThemePref } from '../../app/settings'
import { useResolvedTheme } from '../../app/theme'
import { toast, useUI } from '../../app/ui'
import { createBackup, readBackup, restoreBackup, saveFile, BackupError, type BackupSummary, type ParsedBackup } from '../../backup/backup'
import { BookCover } from '../../components/BookCover'
import { Screen } from '../../components/Screen'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Sheet } from '../../components/Sheet'
import { Switch } from '../../components/Switch'
import { db } from '../../db/db'
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from '../../db/storage'
import { formatBytes, plural } from '../../lib/format'
import { isStandalone } from '../../lib/platform'
import { GoalRing, MinutesChart, WeekDots, type WeekDay } from '../../stats/charts'
import { addDays, byDay, dayKey, formatMinutes, periodStats, readingDays, startOfWeek, streaks, type Period } from '../../stats/stats'
import './profile.css'

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'Як у системі' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
]

const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Тиждень' },
  { value: 'month', label: 'Місяць' },
  { value: 'year', label: 'Рік' },
]

const THRESHOLDS = [1, 3, 5, 10, 15, 20, 30, 45, 60]
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']

function Stepper({ value, onChange, min, max, label }: { value: string; onChange: (d: -1 | 1) => void; min: boolean; max: boolean; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button onClick={() => onChange(-1)} disabled={min} aria-label="Менше">
        <Minus size={18} />
      </button>
      <span className="stepper__value">{value}</span>
      <button onClick={() => onChange(1)} disabled={max} aria-label="Більше">
        <Plus size={18} />
      </button>
    </div>
  )
}

function Tile({ value, unit, label }: { value: string | number; unit?: string; label: string }) {
  return (
    <div className="tile">
      <div className="tile__value">
        {value}
        {unit && <span className="tile__unit"> {unit}</span>}
      </div>
      <div className="tile__label">{label}</div>
    </div>
  )
}

const shortDate = (ts: number) => new Date(ts).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })

export function Profile({ active }: { active: boolean }) {
  const theme = useSettings((s) => s.theme)
  const threshold = useSettings((s) => s.dayThresholdMinutes)
  const yearGoal = useSettings((s) => s.yearGoal)
  const set = useSettings((s) => s.set)
  const resolved = useResolvedTheme()
  const setInstallHintOpen = useUI((s) => s.setInstallHintOpen)
  const openCard = useUI((s) => s.openCard)
  const [period, setPeriod] = useState<Period>('week')
  const [storage, setStorage] = useState<StorageInfo | null>(null)

  const books = useLiveQuery(() => db.books.toArray(), [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])

  useEffect(() => {
    if (active) getStorageInfo().then(setStorage)
  }, [active, books?.length])

  const now = new Date()
  const year = now.getFullYear()
  const days = useMemo(() => byDay(sessions ?? []), [sessions])
  const reading = useMemo(() => readingDays(days, threshold), [days, threshold])
  const streak = useMemo(() => streaks(reading), [reading])
  const stats = useMemo(() => periodStats(period, days, books ?? [], threshold), [period, days, books, threshold])
  const finished = useMemo(
    () => (books ?? []).filter((b) => b.status === 'finished' && b.finishedAt).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)),
    [books],
  )
  const finishedThisYear = finished.filter((b) => new Date(b.finishedAt!).getFullYear() === year).length

  const week: WeekDay[] = useMemo(() => {
    const start = startOfWeek()
    const today = dayKey(new Date())
    return WEEKDAYS.map((label, i) => {
      const d = addDays(start, i)
      const key = dayKey(d)
      return { label, read: reading.has(key), today: key === today, future: d > new Date(), minutes: Math.round((days.get(key)?.seconds ?? 0) / 60) }
    })
  }, [reading, days])
  const todayMinutes = week.find((d) => d.today)?.minutes ?? 0

  // Стовпчик «зараз» вибраний за замовчуванням
  const defaultBar = period === 'week' ? (now.getDay() + 6) % 7 : period === 'month' ? now.getDate() - 1 : now.getMonth()
  const total = formatMinutes(stats.minutes)

  /* ---------- Резервна копія ---------- */
  const [withFiles, setWithFiles] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [ready, setReady] = useState<{ file: File; summary: BackupSummary } | null>(null)
  const [readyOpen, setReadyOpen] = useState(false)
  const [restore, setRestore] = useState<ParsedBackup | null>(null)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const makeBackup = async () => {
    setBusy('Готую копію…')
    try {
      const result = await createBackup(withFiles)
      setReady(result)
      setReadyOpen(true)
    } catch (e) {
      console.error(e)
      toast('Не вдалося створити копію', 'error')
    } finally {
      setBusy(null)
    }
  }

  const pickRestore = async (file: File) => {
    try {
      const parsed = await readBackup(file)
      setRestore(parsed)
      setRestoreOpen(true)
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'Не вдалося прочитати файл', 'error')
    }
  }

  const doRestore = async () => {
    if (!restore) return
    setRestoreOpen(false)
    setBusy('Відновлюю…')
    try {
      const r = await restoreBackup(restore, (text) => setBusy(text))
      const missing = r.missing.length ? ` Не знайдено: ${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? '…' : ''} — додайте ці файли й відновіть ще раз.` : ''
      toast(`Відновлено: ${r.books} ${plural(r.books, ['книжка', 'книжки', 'книжок'])}, ${r.highlights} виділень.${missing}`, r.missing.length ? 'info' : 'success')
    } catch (e) {
      console.error(e)
      toast('Не вдалося відновити копію', 'error')
    } finally {
      setBusy(null)
    }
  }

  const askPersist = async () => {
    await requestPersistentStorage()
    setStorage(await getStorageInfo())
  }

  const thresholdIndex = Math.max(0, THRESHOLDS.indexOf(threshold))

  return (
    <Screen
      title="Профіль"
      active={active}
      actions={
        <button
          className="icon-btn theme-toggle"
          aria-label={resolved === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
          onClick={() => set({ theme: resolved === 'dark' ? 'light' : 'dark' })}
        >
          <span key={resolved} className="theme-toggle__icon">
            {resolved === 'dark' ? <Sun size={24} /> : <Moon size={23} />}
          </span>
        </button>
      }
    >
      {/* Ціль на рік */}
      <section className="pcard goal">
        <GoalRing done={finishedThisYear} goal={yearGoal} />
        <div className="goal__text">
          <div className="goal__title">Ціль на {year}</div>
          <div className="goal__sub">
            {finishedThisYear >= yearGoal
              ? 'Ціль досягнуто — вітаємо!'
              : `Ще ${yearGoal - finishedThisYear} ${plural(yearGoal - finishedThisYear, ['книжка', 'книжки', 'книжок'])} до цілі`}
          </div>
          <div className="goal__streak">
            Серія: <b>{streak.current}</b> {plural(streak.current, ['день', 'дні', 'днів'])} поспіль
          </div>
        </div>
      </section>

      {/* Цей тиждень */}
      <section className="pcard">
        <div className="pcard__head">
          <h2 className="pcard__title">Цей тиждень</h2>
          <span className="pcard__hint">
            Сьогодні {todayMinutes} хв · день від {threshold} хв
          </span>
        </div>
        <WeekDots days={week} />
      </section>

      {/* Статистика */}
      <section className="pcard">
        <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} ariaLabel="Період" />
        <div className="tiles">
          <Tile value={total.value} unit={total.unit} label="читання" />
          <Tile value={stats.pages} label={plural(stats.pages, ['сторінка', 'сторінки', 'сторінок'])} />
          <Tile value={stats.finished} label={`${plural(stats.finished, ['книжка', 'книжки', 'книжок'])} прочитано`} />
          <Tile value={stats.readingDays} label={plural(stats.readingDays, ['день читання', 'дні читання', 'днів читання'])} />
          <Tile value={streak.current} label="поточна серія" />
          <Tile value={streak.longest} label="найдовша серія" />
        </div>
        <h3 className="pcard__subtitle">Хвилини читання</h3>
        <MinutesChart key={period} bars={stats.bars} defaultIndex={defaultBar} />
      </section>

      {/* Трофеї */}
      <h2 className="group-title">Трофеї</h2>
      {finished.length ? (
        <div className="trophies">
          {finished.map((b) => (
            <button key={b.id} className="trophy no-callout" onClick={() => openCard({ kind: 'book', id: b.id })} aria-label={`${b.title}, прочитано ${shortDate(b.finishedAt!)}`}>
              <BookCover book={b} />
              <span className="trophy__date">{shortDate(b.finishedAt!)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="group-footer">Тут стоятимуть прочитані книжки. Дочитавши книжку, позначте її прочитаною.</p>
      )}

      {/* Налаштування */}
      <h2 className="group-title">Налаштування</h2>
      <div className="group group--padded">
        <div className="setting-label">Тема</div>
        <SegmentedControl options={THEMES} value={theme} onChange={(v) => set({ theme: v })} ariaLabel="Тема застосунку" />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <div className="row">
          <span className="row__main">
            Ціль на рік
            <span className="row__sub">книжок за {year}</span>
          </span>
          <Stepper
            label="Ціль на рік"
            value={String(yearGoal)}
            min={yearGoal <= 1}
            max={yearGoal >= 365}
            onChange={(d) => set({ yearGoal: Math.min(365, Math.max(1, yearGoal + d)) })}
          />
        </div>
        <div className="row">
          <span className="row__main">
            День читання
            <span className="row__sub">скільки хвилин зараховують день</span>
          </span>
          <Stepper
            label="Поріг дня читання"
            value={`${threshold} хв`}
            min={thresholdIndex <= 0}
            max={thresholdIndex >= THRESHOLDS.length - 1}
            onChange={(d) => set({ dayThresholdMinutes: THRESHOLDS[Math.min(THRESHOLDS.length - 1, Math.max(0, thresholdIndex + d))] })}
          />
        </div>
      </div>

      {/* Резервна копія */}
      <h2 className="group-title">Резервна копія</h2>
      <div className="group">
        <div className="row">
          <span className="row__main">
            Разом з файлами книжок
            <span className="row__sub">Більший файл, зате все відновиться без інтернету</span>
          </span>
          <Switch checked={withFiles} onChange={setWithFiles} label="Разом з файлами книжок" />
        </div>
        <button className="row" onClick={makeBackup} disabled={!!busy}>
          <span className="row__main" style={{ color: 'var(--accent)' }}>
            Створити резервну копію
          </span>
        </button>
        <button className="row" onClick={() => fileInput.current?.click()} disabled={!!busy}>
          <span className="row__main" style={{ color: 'var(--accent)' }}>
            Відновити з копії
          </span>
        </button>
      </div>
      <p className="group-footer">
        {busy ??
          'Копія — один файл з прогресом, закладками, нотатками, статистикою, бажаними й налаштуваннями. Збережіть його у «Файли» або надішліть собі — і на новому телефоні відновіть тут.'}
      </p>
      <input
        ref={fileInput}
        type="file"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pickRestore(f)
        }}
      />

      {/* Сховище */}
      <h2 className="group-title">Сховище</h2>
      <div className="group">
        <div className="row">
          <span className="row__main">Постійне сховище</span>
          {storage?.persisted ? (
            <span className="row__value">Увімкнено</span>
          ) : (
            <button className="text-btn" onClick={askPersist}>
              Увімкнути
            </button>
          )}
        </div>
        <div className="row">
          <span className="row__main">Зайнято</span>
          <span className="row__value">{storage?.usage != null ? formatBytes(storage.usage) : '—'}</span>
        </div>
        <div className="row">
          <span className="row__main">Режим</span>
          <span className="row__value">{isStandalone() ? 'Застосунок' : 'Браузер'}</span>
        </div>
        <button className="row" onClick={() => setInstallHintOpen(true)}>
          <span className="row__main" style={{ color: 'var(--accent)' }}>
            Як встановити на iPhone
          </span>
        </button>
      </div>

      <p className="version">ABooks {__APP_VERSION__}</p>

      {/* Копію створено → зберегти (окреме натискання: iPhone дозволяє «Поділитися» лише з дотику) */}
      <Sheet open={readyOpen} onClose={() => setReadyOpen(false)} title="Копію створено">
        {ready && (
          <>
            <p className="sheet-text">
              {ready.summary.books} {plural(ready.summary.books, ['книжка', 'книжки', 'книжок'])}, {ready.summary.highlights}{' '}
              {plural(ready.summary.highlights, ['виділення', 'виділення', 'виділень'])}, {ready.summary.bookmarks}{' '}
              {plural(ready.summary.bookmarks, ['закладка', 'закладки', 'закладок'])}, статистика за {ready.summary.days}{' '}
              {plural(ready.summary.days, ['день', 'дні', 'днів'])}. Розмір: {formatBytes(ready.file.size)}.
            </p>
            <div className="sheet-actions">
              <button
                className="pill pill--block"
                onClick={async () => {
                  const r = await saveFile(ready.file)
                  if (r !== 'cancelled') {
                    setReadyOpen(false)
                    toast(r === 'shared' ? 'Копію збережено' : 'Файл копії завантажено', 'success')
                  }
                }}
              >
                Зберегти або надіслати
              </button>
            </div>
          </>
        )}
      </Sheet>

      {/* Підтвердження відновлення */}
      <Sheet open={restoreOpen} onClose={() => setRestoreOpen(false)} title="Відновити з копії?">
        {restore && (
          <>
            <p className="sheet-text">
              Копія від {new Date(restore.summary.exportedAt).toLocaleString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}:{' '}
              {restore.summary.books} {plural(restore.summary.books, ['книжка', 'книжки', 'книжок'])}, {restore.summary.highlights}{' '}
              {plural(restore.summary.highlights, ['виділення', 'виділення', 'виділень'])}, статистика за {restore.summary.days}{' '}
              {plural(restore.summary.days, ['день', 'дні', 'днів'])}, бажаних: {restore.summary.wishlist}.
            </p>
            <p className="sheet-text">
              Дані з копії додадуться до тих, що вже є, — нічого не видалиться.{' '}
              {restore.summary.withFiles
                ? 'Книжки відновляться з файлів у копії.'
                : 'Файлів книжок у копії немає: книжки з каталогу завантажаться знову (потрібен інтернет), а власні файли додайте самі — і відновіть копію ще раз.'}
            </p>
            <div className="sheet-actions">
              <button className="pill pill--block" onClick={doRestore}>
                Відновити
              </button>
              <button className="pill pill--block pill--secondary" onClick={() => setRestoreOpen(false)}>
                Скасувати
              </button>
            </div>
          </>
        )}
      </Sheet>
    </Screen>
  )
}
