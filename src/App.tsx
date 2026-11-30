import { lazy, Suspense, useEffect } from 'react'
import { useApplyTheme } from './app/theme'
import { BookCardSheet } from './catalog/BookCard'
import { useCatalog } from './catalog/catalog'
import { CatalogScreen } from './catalog/CatalogScreen'
import { useUI } from './app/ui'
import { InstallHint } from './components/InstallHint'
import { TabBar } from './components/TabBar'
import { Toasts } from './components/Toasts'
import { UpdatePrompt } from './components/UpdatePrompt'
import { Library } from './screens/library/Library'
import { Profile } from './screens/profile/Profile'
import { Wishlist } from './screens/wishlist/Wishlist'

// Читалка — найбільша частина коду; вантажимо її окремо, щоб бібліотека відкривалась швидше
const loadReader = () => import('./reader/Reader')
const Reader = lazy(() => loadReader().then((m) => ({ default: m.Reader })))

/**
 * Каркас застосунку: три вкладки (усі змонтовані, щоб зберігалося прокручування),
 * нижня панель, читалка поверх усього, сповіщення.
 */
export default function App() {
  useApplyTheme()
  const tab = useUI((s) => s.tab)
  const readerBookId = useUI((s) => s.readerBookId)
  const closeReader = useUI((s) => s.closeReader)
  const pushed = useUI((s) => s.catalogOpen && s.tab === 'library')

  // Каталог: показуємо збережену копію і тихо оновлюємо з мережі
  useEffect(() => {
    void useCatalog.getState().init()
    // Наперед підвантажуємо читалку, коли застосунок уже показався
    const t = window.setTimeout(() => void loadReader(), 1200)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <>
      <main className="tabs" data-push={pushed ? 'on' : 'off'}>
        <Library active={tab === 'library'} />
        <Wishlist active={tab === 'wishlist'} />
        <Profile active={tab === 'profile'} />
        <CatalogScreen />
      </main>
      <TabBar />
      <Suspense fallback={null}>
        {readerBookId && <Reader key={readerBookId} bookId={readerBookId} onClose={closeReader} />}
      </Suspense>
      <BookCardSheet />
      <Toasts />
      <UpdatePrompt />
      <InstallHint />
    </>
  )
}
