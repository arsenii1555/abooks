import { Heart } from 'lucide-react'
import { Screen } from '../../components/Screen'

/** Вкладка «Бажані» — повністю з'явиться на етапі 4 */
export function Wishlist({ active }: { active: boolean }) {
  return (
    <Screen title="Бажані" active={active}>
      <div className="empty" style={{ paddingTop: '12vh' }}>
        <Heart className="empty__icon" size={60} strokeWidth={1.1} />
        <div className="empty__title">Що хочеться прочитати</div>
        <div className="empty__text">
          Тут ви збиратимете твори, які хочете прочитати, і одним натисканням шукатимете їх у Каталозі ABooks. Ця
          вкладка з'явиться в одному з наступних оновлень.
        </div>
      </div>
    </Screen>
  )
}
