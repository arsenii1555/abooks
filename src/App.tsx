import { useEffect } from 'react'
import { useApplyTheme } from './app/theme'
import { BookCardSheet } from './catalog/BookCard'
import { useCatalog } from './catalog/catalog'
import { CatalogScreen } from './catalog/CatalogScreen'
import { useUI } from './app/ui'
import { InstallHint } from './components/InstallHint'
import { TabBar } from './components/TabBar'
import { Toasts } from './components/Toasts'
import { UpdatePrompt } from './components/UpdatePrompt'
import { Reader } from './reader/Reader'
import { Library } from './screens/library/Library'
import { Profile } from './screens/profile/Profile'
import { Wishlist } from './screens/wishlist/Wishlist'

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
      {readerBookId && <Reader key={readerBookId} bookId={readerBookId} onClose={closeReader} />}
      <BookCardSheet />
      <Toasts />
      <UpdatePrompt />
      <InstallHint />
    </>
  )
}
