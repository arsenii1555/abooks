import { Check } from 'lucide-react'
import { useUI } from '../app/ui'
import { isNew, useCatalog, useOwnedCatalog } from './catalog'
import { CatalogCover } from './CatalogCover'

/** Полиця «Каталог ABooks» у бібліотеці: нові книжки каталогу й кнопка «Усі» */
export function CatalogShelf() {
  const books = useCatalog((s) => s.books)
  const owned = useOwnedCatalog()
  const openCatalog = useUI((s) => s.openCatalog)
  const openCard = useUI((s) => s.openCard)
  if (!books.length) return null

  return (
    <section className="shelf">
      <div className="section-head">
        <h2 className="section-title">Каталог ABooks</h2>
        <button className="section-link" onClick={openCatalog}>
          Усі
        </button>
      </div>
      <div className="shelf__scroller">
        {books.slice(0, 12).map((b) => (
          <button
            key={b.id}
            className="shelf__item shelf__item--catalog no-callout"
            onClick={() => openCard({ kind: 'catalog', id: b.id })}
            aria-label={`${b.title}, ${b.author}`}
          >
            <CatalogCover entry={b} />
            {owned.has(b.id) ? (
              <span className="shelf__badge" aria-label="У бібліотеці">
                <Check size={14} strokeWidth={3} />
              </span>
            ) : (
              isNew(b) && <span className="badge-new">Нове</span>
            )}
            <div className="shelf__meta">
              <span className="status">{owned.has(b.id) ? 'У бібліотеці' : `≈${b.pages} с.`}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
