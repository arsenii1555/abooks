/**
 * Стан інтерфейсу, який не треба зберігати: активна вкладка, відкрита книжка, сповіщення.
 */
import { create } from 'zustand'
import { uid } from '../lib/id'

export type Tab = 'library' | 'wishlist' | 'profile'

/** Що показує картка книжки: запис каталогу або книжку з бібліотеки */
export interface CardTarget {
  kind: 'catalog' | 'book'
  id: string
}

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

  /** Екран «Каталог ABooks» (відкривається поверх бібліотеки) */
  catalogOpen: boolean
  openCatalog: () => void
  closeCatalog: () => void

  /** Картка книжки */
  card: CardTarget | null
  openCard: (card: CardTarget) => void
  closeCard: () => void

  installHintOpen: boolean
  setInstallHintOpen: (open: boolean) => void

  /** Аркуш «Додати книжку» в бібліотеці */
  addBookOpen: boolean
  setAddBookOpen: (open: boolean) => void

  toasts: Toast[]
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: string) => void
}

export const useUI = create<UIState>()((set, get) => ({
  tab: 'library',
  scrollTopTick: 0,
  setTab: (tab) => {
    const s = get()
    // Повторне натискання на «Бібліотеку» з відкритим каталогом — назад до бібліотеки (як в iOS)
    if (s.tab === tab && tab === 'library' && s.catalogOpen) set({ catalogOpen: false })
    else if (s.tab === tab) set((st) => ({ scrollTopTick: st.scrollTopTick + 1 }))
    else set({ tab })
  },

  catalogOpen: false,
  openCatalog: () => set({ catalogOpen: true, tab: 'library' }),
  closeCatalog: () => set({ catalogOpen: false }),

  card: null,
  openCard: (card) => set({ card }),
  closeCard: () => set({ card: null }),

  readerBookId: null,
  readerOrigin: null,
  openReader: (bookId, origin = null) => set({ readerBookId: bookId, readerOrigin: origin }),
  closeReader: () => set({ readerBookId: null, readerOrigin: null }),

  installHintOpen: false,
  setInstallHintOpen: (open) => set({ installHintOpen: open }),

  addBookOpen: false,
  setAddBookOpen: (open) => set(open ? { addBookOpen: true, tab: 'library', catalogOpen: false } : { addBookOpen: false }),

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
