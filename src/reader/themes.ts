/**
 * Теми читання: кожна — це фон, колір тексту і «свій» шрифт (як у Apple Books).
 */
import type { CSSProperties } from 'react'
import type { Margins, ReaderFont, ReaderPrefs, ReadingThemeId } from '../app/settings'

export interface ReadingTheme {
  id: ReadingThemeId
  name: string
  bg: string
  text: string
  /** Колір дрібного службового тексту (назва розділу, номер сторінки) */
  meta: string
  font: ReaderFont
  dark: boolean
}

export const READING_THEMES: ReadingTheme[] = [
  { id: 'light', name: 'Світла', bg: '#ffffff', text: '#1d1d1f', meta: 'rgba(60, 60, 67, 0.45)', font: 'literata', dark: false },
  { id: 'paper', name: 'Папір', bg: '#f8f3e8', text: '#2b2620', meta: 'rgba(84, 70, 48, 0.5)', font: 'pt-serif', dark: false },
  { id: 'sepia', name: 'Сепія', bg: '#f1e3c6', text: '#4a3824', meta: 'rgba(92, 68, 36, 0.55)', font: 'literata', dark: false },
  { id: 'calm', name: 'Спокійна', bg: '#dcdad4', text: '#34332f', meta: 'rgba(52, 51, 47, 0.5)', font: 'source-serif', dark: false },
  { id: 'night', name: 'Нічна', bg: '#1c1c1e', text: '#cfcfd4', meta: 'rgba(235, 235, 245, 0.32)', font: 'literata', dark: true },
  { id: 'black', name: 'Чорна', bg: '#000000', text: '#b4b4ba', meta: 'rgba(235, 235, 245, 0.28)', font: 'system', dark: true },
]

export const FONTS: { id: ReaderFont; name: string; stack: string }[] = [
  { id: 'literata', name: 'Literata', stack: "'Literata', Georgia, serif" },
  { id: 'pt-serif', name: 'PT Serif', stack: "'PT Serif', Georgia, serif" },
  { id: 'source-serif', name: 'Source Serif', stack: "'Source Serif 4', Georgia, serif" },
  { id: 'system', name: 'Системний', stack: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif" },
]

export function themeById(id: ReadingThemeId): ReadingTheme {
  return READING_THEMES.find((t) => t.id === id) ?? READING_THEMES[0]
}

export function fontStack(id: ReaderFont): string {
  return (FONTS.find((f) => f.id === id) ?? FONTS[0]).stack
}

/** Яка тема читання діє зараз (з урахуванням «Підлаштовувати під тему застосунку») */
export function effectiveReadingTheme(prefs: ReaderPrefs, appTheme: 'light' | 'dark'): ReadingTheme {
  if (!prefs.matchApp) return themeById(prefs.theme)
  return themeById(appTheme === 'dark' ? prefs.darkTheme : prefs.lightTheme)
}

/** Ширина полів як частка ширини екрана */
export const MARGIN_FACTOR: Record<Margins, number> = { narrow: 0.05, normal: 0.075, wide: 0.11 }

/** CSS-змінні для читалки: кольори теми, шрифт, розмір, інтервал, вирівнювання */
export function readerStyleVars(prefs: ReaderPrefs, theme: ReadingTheme): CSSProperties {
  return {
    '--rd-bg': theme.bg,
    '--rd-text': theme.text,
    '--rd-meta': theme.meta,
    '--rd-font': fontStack(prefs.font),
    '--rd-size': `${prefs.fontSize}px`,
    '--rd-lh': String(prefs.lineHeight),
    '--rd-align': prefs.justify ? 'justify' : 'left',
  } as CSSProperties
}

const FAMILY: Partial<Record<ReaderFont, string>> = {
  literata: 'Literata',
  'pt-serif': 'PT Serif',
  'source-serif': 'Source Serif 4',
}

/**
 * Чекає, поки завантажиться читацький шрифт (з кирилицею, звичайний, курсив, жирний).
 * Інакше сторінки порахувались би для запасного шрифту і «стрибнули» б після заміни.
 */
export async function waitForFont(font: ReaderFont, size: number): Promise<void> {
  const family = FAMILY[font]
  if (!family || !document.fonts?.load) return
  const sample = 'Аа Її Ґґ Ёё Aa'
  const loads = ['', 'italic ', 'bold '].map((v) => document.fonts.load(`${v}${size}px "${family}"`, sample))
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 2500))]).catch(() => undefined)
}
