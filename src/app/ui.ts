/**
 * Стан інтерфейсу, який не треба зберігати: активна вкладка, відкрита книжка, сповіщення.
 */
import { create } from 'zustand'
import { uid } from '../lib/id'

export type Tab = 'library' | 'wishlist' | 'profile'

export interface Toast {
  id: string
  text: string
  kind: 'info' | 'success' | 'error'
}

interface UIState {
  tab: Tab
  /** Лічильник «повторних натискань» на вкладку — екран прокручується вгору */
  scrollTopTick: number
  setTab: (tab: Tab) => void

  readerBookId: string | null
  /** Обкладинка, з якої відкрили книжку (для анімації відкриття/закриття) */
  readerOrigin: HTMLElement | null
  openReader: (bookId: string, origin?: HTMLElement | null) => void
  closeReader: () => void

  installHintOpen: boolean
  setInstallHintOpen: (open: boolean) => void

  toasts: Toast[]
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: string) => void
}

export const useUI = create<UIState>()((set, get) => ({
  tab: 'library',
  scrollTopTick: 0,
  setTab: (tab) => {
    if (get().tab === tab) set((s) => ({ scrollTopTick: s.scrollTopTick + 1 }))
    else set({ tab })
  },

  readerBookId: null,
  readerOrigin: null,
  openReader: (bookId, origin = null) => set({ readerBookId: bookId, readerOrigin: origin }),
  closeReader: () => set({ readerBookId: null, readerOrigin: null }),

  installHintOpen: false,
  setInstallHintOpen: (open) => set({ installHintOpen: open }),

  toasts: [],
  toast: (text, kind = 'info') => {
    const id = uid()
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] }))
    window.setTimeout(() => get().dismissToast(id), kind === 'error' ? 5000 : 2800)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

/** Скорочення для виклику поза React-компонентами */
export const toast = (text: string, kind?: Toast['kind']) => useUI.getState().toast(text, kind)
