import { useApplyTheme } from './app/theme'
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

  return (
    <>
      <main className="tabs">
        <Library active={tab === 'library'} />
        <Wishlist active={tab === 'wishlist'} />
        <Profile active={tab === 'profile'} />
      </main>
      <TabBar />
      {readerBookId && <Reader key={readerBookId} bookId={readerBookId} onClose={closeReader} />}
      <Toasts />
      <UpdatePrompt />
      <InstallHint />
    </>
  )
}
