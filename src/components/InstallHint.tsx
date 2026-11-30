import { useEffect } from 'react'
import { useSettings } from '../app/settings'
import { useUI } from '../app/ui'
import { isIOS, isStandalone } from '../lib/platform'
import { Sheet } from './Sheet'

/** Ілюстрація: кнопка «Поділитися» в Safari → пункт «На початковий екран» */
function Illustration() {
  return (
    <svg className="install-art" viewBox="0 0 300 150" aria-hidden>
      {/* панель Safari з кнопкою «Поділитися» */}
      <rect x="10" y="20" width="130" height="52" rx="14" className="install-art__bar" />
      <g transform="translate(60 30)" className="install-art__accent">
        <rect x="2" y="12" width="26" height="22" rx="5" fill="none" strokeWidth="2.4" />
        <path d="M15 2 V22 M8 9 L15 2 L22 9" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M150 46 H176" className="install-art__arrow" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M170 40 L177 46 L170 52" className="install-art__arrow" fill="none" strokeWidth="2.4" strokeLinecap="round" />
      {/* меню з пунктом «На початковий екран» */}
      <rect x="184" y="8" width="108" height="134" rx="14" className="install-art__bar" />
      <rect x="194" y="22" width="88" height="10" rx="5" className="install-art__line" />
      <rect x="194" y="44" width="70" height="10" rx="5" className="install-art__line" />
      <rect x="190" y="64" width="96" height="34" rx="9" className="install-art__highlight" />
      <g transform="translate(198 71)" className="install-art__accent">
        <rect x="0" y="0" width="20" height="20" rx="5" fill="none" strokeWidth="2.2" />
        <path d="M10 5 V15 M5 10 H15" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <rect x="224" y="77" width="54" height="8" rx="4" className="install-art__accent-fill" />
      <rect x="194" y="110" width="80" height="10" rx="5" className="install-art__line" />
    </svg>
  )
}

/**
 * Підказка встановлення для iPhone: при першому відкритті в Safari
 * і на вимогу з «Профілю».
 */
export function InstallHint() {
  const open = useUI((s) => s.installHintOpen)
  const setOpen = useUI((s) => s.setInstallHintOpen)
  const dismissed = useSettings((s) => s.installHintDismissed)
  const set = useSettings((s) => s.set)

  useEffect(() => {
    if (!dismissed && isIOS() && !isStandalone()) {
      const t = window.setTimeout(() => setOpen(true), 800)
      return () => window.clearTimeout(t)
    }
  }, [dismissed, setOpen])

  const close = () => {
    setOpen(false)
    set({ installHintDismissed: true })
  }

  return (
    <Sheet open={open} onClose={close} title="Встановіть ABooks">
      <div className="install">
        <Illustration />
        <ol className="install__steps">
          <li>
            Натисніть <b>«Поділитися»</b> — квадрат зі стрілкою вгору. У новому Safari він ховається за кнопкою з
            трьома крапками внизу праворуч.
          </li>
          <li>
            Оберіть <b>«На початковий екран»</b> (за потреби прокрутіть меню). Якщо є перемикач «Відкривати як
            вебпрограму» — залиште його ввімкненим і натисніть «Додати».
          </li>
          <li>Відкривайте ABooks з іконки — як звичайний застосунок, навіть без інтернету.</li>
        </ol>
        <p className="install__note">
          Так iPhone зберігає ваші книжки й прогрес надійніше. Важливо: Safari і встановлений застосунок мають
          <b> окремі</b> сховища — тож додавайте книжки вже у встановленому ABooks.
        </p>
        <button className="pill pill--block" onClick={close}>
          Зрозуміло
        </button>
      </div>
    </Sheet>
  )
}
