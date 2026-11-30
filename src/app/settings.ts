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

export interface SettingsValues {
  theme: ThemePref
  libraryView: LibraryView
  librarySort: LibrarySort
  /** 'all' або код мови */
  libraryLang: string
  installHintDismissed: boolean
}

interface SettingsState extends SettingsValues {
  set: (patch: Partial<SettingsValues>) => void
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
      set: (patch) => set(patch),
    }),
    { name: SETTINGS_KEY, version: 1 },
  ),
)
