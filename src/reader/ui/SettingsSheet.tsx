/**
 * Нижній аркуш «Аа»: розмір шрифту, яскравість, тема читання, шрифт,
 * інтервал, поля, вирівнювання, режим гортання.
 */
import { Check, Sun, SunDim } from 'lucide-react'
import { useSettings, type Margins, type PageMode, type ReaderPrefs, type ReadingThemeId } from '../../app/settings'
import type { Theme } from '../../app/theme'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Sheet } from '../../components/Sheet'
import { Switch } from '../../components/Switch'
import { FONTS, READING_THEMES, themeById, type ReadingTheme } from '../themes'

const LINE_HEIGHTS: { value: string; label: string }[] = [
  { value: '1.4', label: 'Щільно' },
  { value: '1.55', label: 'Звичайно' },
  { value: '1.75', label: 'Просторо' },
]

const MARGINS: { value: Margins; label: string }[] = [
  { value: 'narrow', label: 'Вузькі' },
  { value: 'normal', label: 'Звичайні' },
  { value: 'wide', label: 'Широкі' },
]

const MODES: { value: PageMode; label: string }[] = [
  { value: 'curl', label: 'Загин' },
  { value: 'slide', label: 'Ковзання' },
  { value: 'scroll', label: 'Прокручування' },
]

const MIN_SIZE = 14
const MAX_SIZE = 32

interface Props {
  open: boolean
  onClose: () => void
  appTheme: Theme
  current: ReadingTheme
}

export function SettingsSheet({ open, onClose, appTheme, current }: Props) {
  const prefs = useSettings((s) => s.reader)
  const setReader = useSettings((s) => s.setReader)

  /** Вибір теми: якщо вона не пасує до теми застосунку — вимикаємо «Підлаштовувати» */
  const pickTheme = (id: ReadingThemeId) => {
    const t = themeById(id)
    const patch: Partial<ReaderPrefs> = { font: t.font }
    if (prefs.matchApp && t.dark === (appTheme === 'dark')) {
      if (t.dark) patch.darkTheme = id as ReaderPrefs['darkTheme']
      else patch.lightTheme = id
    } else {
      patch.matchApp = false
      patch.theme = id
    }
    setReader(patch)
  }

  const toggleMatch = (on: boolean) => {
    if (!on) return setReader({ matchApp: false, theme: current.id })
    const patch: Partial<ReaderPrefs> = { matchApp: true }
    if (current.dark) patch.darkTheme = current.id === 'black' ? 'black' : 'night'
    else patch.lightTheme = current.id
    setReader(patch)
  }

  return (
    <Sheet open={open} onClose={onClose} title="Вигляд" dim={false} className="sheet--short">
      <div className="aa">
        <div className="aa__row">
          <button
            className="aa__size"
            onClick={() => setReader({ fontSize: Math.max(MIN_SIZE, prefs.fontSize - 1) })}
            disabled={prefs.fontSize <= MIN_SIZE}
            aria-label="Зменшити шрифт"
          >
            <span style={{ fontSize: 15 }}>A</span>
          </button>
          <div className="aa__size-value">{prefs.fontSize}</div>
          <button
            className="aa__size"
            onClick={() => setReader({ fontSize: Math.min(MAX_SIZE, prefs.fontSize + 1) })}
            disabled={prefs.fontSize >= MAX_SIZE}
            aria-label="Збільшити шрифт"
          >
            <span style={{ fontSize: 24 }}>A</span>
          </button>
        </div>

        <label className="aa__brightness">
          <SunDim size={18} aria-hidden />
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.01}
            value={prefs.brightness}
            onChange={(e) => setReader({ brightness: Number(e.target.value) })}
            aria-label="Яскравість"
          />
          <Sun size={22} aria-hidden />
        </label>

        <div className="aa__themes" role="radiogroup" aria-label="Тема читання">
          {READING_THEMES.map((t) => {
            const font = FONTS.find((f) => f.id === t.font)!
            return (
              <button
                key={t.id}
                role="radio"
                aria-checked={current.id === t.id}
                className={`aa__theme${current.id === t.id ? ' is-active' : ''}`}
                onClick={() => pickTheme(t.id)}
              >
                <span className="aa__tile" style={{ background: t.bg, color: t.text, fontFamily: font.stack }}>
                  Аа
                </span>
                <span className="aa__theme-name">{t.name}</span>
              </button>
            )
          })}
        </div>

        <div className="group aa__group">
          <div className="row">
            <span className="row__main">
              Підлаштовувати під тему застосунку
              <span className="row__sub">Світла тема — обрана світла, темна — «Нічна» або «Чорна»</span>
            </span>
            <Switch checked={prefs.matchApp} onChange={toggleMatch} label="Підлаштовувати під тему застосунку" />
          </div>
        </div>

        <h3 className="aa__label">Шрифт</h3>
        <div className="group aa__group">
          {FONTS.map((f) => (
            <button key={f.id} className="row" onClick={() => setReader({ font: f.id })}>
              <span className="row__main" style={{ fontFamily: f.stack, fontSize: 18 }}>
                {f.name}
              </span>
              {prefs.font === f.id && <Check size={20} color="var(--accent)" />}
            </button>
          ))}
        </div>

        <h3 className="aa__label">Міжрядковий інтервал</h3>
        <SegmentedControl
          options={LINE_HEIGHTS}
          value={String(prefs.lineHeight)}
          onChange={(v) => setReader({ lineHeight: Number(v) })}
          ariaLabel="Міжрядковий інтервал"
        />

        <h3 className="aa__label">Поля</h3>
        <SegmentedControl options={MARGINS} value={prefs.margins} onChange={(v) => setReader({ margins: v })} ariaLabel="Поля" />

        <h3 className="aa__label">Вирівнювання</h3>
        <SegmentedControl
          options={[
            { value: 'justify', label: 'По ширині' },
            { value: 'left', label: 'По лівому краю' },
          ]}
          value={prefs.justify ? 'justify' : 'left'}
          onChange={(v) => setReader({ justify: v === 'justify' })}
          ariaLabel="Вирівнювання"
        />

        <h3 className="aa__label">Гортання</h3>
        <SegmentedControl options={MODES} value={prefs.pageMode} onChange={(v) => setReader({ pageMode: v })} ariaLabel="Режим гортання" />
        <p className="aa__hint">Яскравість тут — додаткове затемнення сторінки: змінювати яскравість екрана вебзастосунки на iPhone не можуть.</p>
      </div>
    </Sheet>
  )
}
