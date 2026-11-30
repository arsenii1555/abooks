import { useLiveQuery } from 'dexie-react-hooks'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSettings, type ThemePref } from '../../app/settings'
import { useResolvedTheme } from '../../app/theme'
import { useUI } from '../../app/ui'
import { Screen } from '../../components/Screen'
import { SegmentedControl } from '../../components/SegmentedControl'
import { db } from '../../db/db'
import { getStorageInfo, requestPersistentStorage, type StorageInfo } from '../../db/storage'
import { formatBytes, plural } from '../../lib/format'
import { isStandalone } from '../../lib/platform'
import './profile.css'

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'Як у системі' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
]

/** Вкладка «Профіль»: поки — підсумки бібліотеки, тема, сховище. Статистика — етап 4. */
export function Profile({ active }: { active: boolean }) {
  const theme = useSettings((s) => s.theme)
  const set = useSettings((s) => s.set)
  const resolved = useResolvedTheme()
  const setInstallHintOpen = useUI((s) => s.setInstallHintOpen)
  const [storage, setStorage] = useState<StorageInfo | null>(null)

  const counts = useLiveQuery(async () => {
    const books = await db.books.toArray()
    return {
      total: books.length,
      reading: books.filter((b) => b.status === 'reading').length,
      finished: books.filter((b) => b.status === 'finished').length,
    }
  }, [])

  useEffect(() => {
    if (active) getStorageInfo().then(setStorage)
  }, [active])

  const askPersist = async () => {
    await requestPersistentStorage()
    setStorage(await getStorageInfo())
  }

  return (
    <Screen
      title="Профіль"
      active={active}
      actions={
        <button
          className="icon-btn theme-toggle"
          aria-label={resolved === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
          onClick={() => set({ theme: resolved === 'dark' ? 'light' : 'dark' })}
        >
          {/* key змушує іконку з'являтися з анімацією при кожній зміні */}
          <span key={resolved} className="theme-toggle__icon">
            {resolved === 'dark' ? <Sun size={24} /> : <Moon size={23} />}
          </span>
        </button>
      }
    >
      <div className="stats">
        <div className="stat">
          <div className="stat__value">{counts?.total ?? 0}</div>
          <div className="stat__label">{plural(counts?.total ?? 0, ['книжка', 'книжки', 'книжок'])} у бібліотеці</div>
        </div>
        <div className="stat">
          <div className="stat__value">{counts?.reading ?? 0}</div>
          <div className="stat__label">читаю зараз</div>
        </div>
        <div className="stat">
          <div className="stat__value">{counts?.finished ?? 0}</div>
          <div className="stat__label">прочитано</div>
        </div>
      </div>
      <p className="group-footer">Ціль на рік, дні читання, статистика й трофеї з'являться в наступних оновленнях.</p>

      <h2 className="group-title">Тема</h2>
      <div className="group group--padded">
        <SegmentedControl options={THEMES} value={theme} onChange={(v) => set({ theme: v })} ariaLabel="Тема застосунку" />
      </div>

      <h2 className="group-title">Сховище</h2>
      <div className="group">
        <div className="row">
          <span className="row__main">Постійне сховище</span>
          {storage?.persisted ? (
            <span className="row__value">Увімкнено</span>
          ) : (
            <button className="text-btn" onClick={askPersist}>
              Увімкнути
            </button>
          )}
        </div>
        <div className="row">
          <span className="row__main">Зайнято</span>
          <span className="row__value">{storage?.usage != null ? formatBytes(storage.usage) : '—'}</span>
        </div>
        <div className="row">
          <span className="row__main">Режим</span>
          <span className="row__value">{isStandalone() ? 'Застосунок' : 'Браузер'}</span>
        </div>
        <button className="row" onClick={() => setInstallHintOpen(true)}>
          <span className="row__main" style={{ color: 'var(--accent)' }}>
            Як встановити на iPhone
          </span>
        </button>
      </div>
      <p className="group-footer">
        Книжки й прогрес зберігаються лише на цьому пристрої. Резервна копія (щоб перенести все на новий телефон)
        з'явиться в наступних оновленнях.
      </p>

      <p className="version">ABooks {__APP_VERSION__}</p>
    </Screen>
  )
}
