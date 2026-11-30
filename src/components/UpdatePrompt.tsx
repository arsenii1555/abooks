import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { toast } from '../app/ui'

/**
 * Реєструє service worker (роботу офлайн) і показує плашку, коли вийшла нова версія.
 * Оновлення не перезавантажує сторінку саме — щоб не перервати читання.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Раз на годину перевіряємо, чи не вийшла нова версія
      if (registration) window.setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000)
    },
  })

  useEffect(() => {
    if (offlineReady) {
      toast('ABooks готовий працювати без інтернету', 'success')
      setOfflineReady(false)
    }
  }, [offlineReady, setOfflineReady])

  if (!needRefresh) return null
  return (
    <div className="update-banner" role="status">
      <span>Доступна нова версія ABooks</span>
      <button className="text-btn" onClick={() => setNeedRefresh(false)}>
        Пізніше
      </button>
      <button className="pill pill--small" onClick={() => updateServiceWorker(true)}>
        Оновити
      </button>
    </div>
  )
}
