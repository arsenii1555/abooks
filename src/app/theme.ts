/**
 * Тема застосунку: «Як у системі» / «Світла» / «Темна».
 * Перший раз тема ставиться ще в index.html (без спалаху), а тут — при змінах.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { prefersReducedMotion } from '../lib/platform'
import { useSettings, type ThemePref } from './settings'

export type Theme = 'light' | 'dark'

/** Колір статус-бару iPhone / панелі Safari для кожної теми */
const THEME_COLORS: Record<Theme, string> = { light: '#ffffff', dark: '#000000' }

const darkQuery = () => matchMedia('(prefers-color-scheme: dark)')

function subscribeSystem(cb: () => void) {
  const mq = darkQuery()
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  if (pref === 'system') return systemDark ? 'dark' : 'light'
  return pref
}

/** Поточна фактична тема (з урахуванням системної) */
export function useResolvedTheme(): Theme {
  const pref = useSettings((s) => s.theme)
  const systemDark = useSyncExternalStore(subscribeSystem, () => darkQuery().matches)
  return resolveTheme(pref, systemDark)
}

let animationTimer = 0

/** Застосовує тему до сторінки; при зміні — з плавним переходом кольорів */
export function applyTheme(theme: Theme, animate: boolean) {
  const root = document.documentElement
  if (root.dataset.theme !== theme && animate && !prefersReducedMotion()) {
    // Клас вмикає transition кольорів лише на час перемикання, щоб не гальмувати решту анімацій
    root.classList.add('theme-anim')
    window.clearTimeout(animationTimer)
    animationTimer = window.setTimeout(() => root.classList.remove('theme-anim'), 450)
  }
  root.dataset.theme = theme
  root.style.backgroundColor = THEME_COLORS[theme]
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', THEME_COLORS[theme]))
}

/** Підключається один раз в App: стежить за налаштуванням і системною темою */
export function useApplyTheme() {
  const theme = useResolvedTheme()
  useEffect(() => {
    applyTheme(theme, true)
  }, [theme])
}

/** Колір статус-бару під час читання (під колір сторінки) */
export function setThemeColor(color: string) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color))
}

/** Повернути колір статус-бару теми застосунку */
export function restoreThemeColor() {
  const theme = (document.documentElement.dataset.theme as Theme) || 'light'
  setThemeColor(THEME_COLORS[theme])
}
