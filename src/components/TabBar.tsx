import { Heart, Library, UserRound, type LucideIcon } from 'lucide-react'
import { useUI, type Tab } from '../app/ui'

const TABS: { id: Tab; label: string; Icon: LucideIcon }[] = [
  { id: 'library', label: 'Бібліотека', Icon: Library },
  { id: 'wishlist', label: 'Бажані', Icon: Heart },
  { id: 'profile', label: 'Профіль', Icon: UserRound },
]

/** Нижня панель вкладок: напівпрозора з розмиттям, тонкі контурні іконки */
export function TabBar() {
  const tab = useUI((s) => s.tab)
  const setTab = useUI((s) => s.setTab)
  return (
    <nav className="tabbar" role="tablist" aria-label="Розділи">
      {TABS.map(({ id, label, Icon }) => {
        const active = tab === id
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            className={`tabbar__item${active ? ' is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon size={26} strokeWidth={active ? 2 : 1.6} aria-hidden />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
