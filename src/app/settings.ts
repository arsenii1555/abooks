/**
 * Налаштування застосунку.
 *
 * Зберігаються в localStorage, а не в IndexedDB: вони маленькі, а localStorage читається
 * синхронно — тож тема й шрифт застосовуються ще до першого кадру (без «блимання»).
 * У резервну копію (етап 4) вони теж потраплять.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemePref = 'system' | 'light' | 'dark'
export type LibrarySort = 'recent' | 'title' | 'author' | 'added'
export type LibraryView = 'grid' | 'list'

export type ReadingThemeId = 'light' | 'paper' | 'sepia' | 'calm' | 'night' | 'black'
export type ReaderFont = 'literata' | 'pt-serif' | 'source-serif' | 'system'
export type PageMode = 'curl' | 'slide' | 'scroll'
export type Margins = 'narrow' | 'normal' | 'wide'

/** Налаштування читалки («Аа») */
export interface ReaderPrefs {
  /** Розмір шрифту, px */
  fontSize: number
  font: ReaderFont
  /** Тема читання, коли «Підлаштовувати під тему застосунку» вимкнено */
  theme: ReadingThemeId
  /** Підлаштовувати тему читання під світлу/темну тему застосунку */
  matchApp: boolean
  /** Тема для світлого режиму застосунку (коли matchApp) */
  lightTheme: ReadingThemeId
  /** Тема для темного режиму застосунку (коли matchApp) */
  darkTheme: 'night' | 'black'
  /** Міжрядковий інтервал */
  lineHeight: number
  margins: Margins
  /** Вирівнювання по ширині (інакше — по лівому краю) */
  justify: boolean
  pageMode: PageMode
  /** Додаткове затемнення поверх системної яскравості: 0.35…1 */
  brightness: number
  /** Моя швидкість читання (символів за хвилину) — для «N хв до кінця розділу» */
  charsPerMinute: number
}

export const DEFAULT_READER: ReaderPrefs = {
  fontSize: 19,
  font: 'literata',
  theme: 'light',
  matchApp: true,
  lightTheme: 'light',
  darkTheme: 'night',
  lineHeight: 1.55,
  margins: 'normal',
  justify: true,
  pageMode: 'curl',
  brightness: 1,
  charsPerMinute: 1000,
}

export interface SettingsValues {
  theme: ThemePref
  libraryView: LibraryView
  librarySort: LibrarySort
  /** 'all' або код мови */
  libraryLang: string
  installHintDismissed: boolean
  reader: ReaderPrefs
  /** Скільки хвилин читання потрібно, щоб день зарахувався */
  dayThresholdMinutes: number
  /** Ціль на рік — кількість книжок */
  yearGoal: number
}

interface SettingsState extends SettingsValues {
  set: (patch: Partial<SettingsValues>) => void
  setReader: (patch: Partial<ReaderPrefs>) => void
}

/** Цей ключ читає й скрипт у index.html (щоб застосувати тему до відображення) */
export const SETTINGS_KEY = 'abooks-settings'

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      libraryView: 'grid',
      librarySort: 'recent',
      libraryLang: 'all',
      installHintDismissed: false,
      reader: DEFAULT_READER,
      dayThresholdMinutes: 5,
      yearGoal: 12,
      set: (patch) => set(patch),
      setReader: (patch) => set((s) => ({ reader: { ...s.reader, ...patch } })),
    }),
    {
      name: SETTINGS_KEY,
      version: 1,
      // Нові поля налаштувань читалки отримують значення за замовчуванням
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsValues>
        return { ...current, ...p, reader: { ...DEFAULT_READER, ...(p.reader ?? {}) } }
      },
    },
  ),
)
