import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { requestPersistentStorage } from './db/storage'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Просимо браузер не видаляти наші дані (книжки, прогрес) за браком місця
requestPersistentStorage()

// Лише під час розробки: доступ до імпорту з консолі браузера для швидких перевірок
if (import.meta.env.DEV) {
  import('./import').then((m) => {
    ;(window as unknown as { abooksImport: typeof m.importBookFile }).abooksImport = m.importBookFile
  })
}
