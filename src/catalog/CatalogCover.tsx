import { useState } from 'react'
import { BookCover } from '../components/BookCover'
import { catalogUrl, type CatalogBook } from './catalog'

/** Обкладинка книжки з каталогу (з сайту; без інтернету — з кешу, інакше згенерована) */
export function CatalogCover({ entry, className = '' }: { entry: CatalogBook; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <BookCover book={{ id: entry.id, title: entry.title, author: entry.author }} className={className} />
  return (
    <div className={`cover ${className}`} data-catalog-id={entry.id} style={entry.color ? { background: entry.color } : undefined}>
      <img src={catalogUrl(entry.cover)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />
    </div>
  )
}
