/**
 * Пошук по тексту книжки: без урахування регістру і ё/е, ґ/г, ї/і.
 */
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import type { BookContent } from '../../db/types'
import type { ChapterSource } from '../chapters'
import { blockTexts, foldForSearch, type BlockPoint } from '../textpoint'

export interface SearchHit {
  chapter: number
  start: BlockPoint
  end: BlockPoint
  before: string
  match: string
  after: string
}

const MAX_HITS = 300

interface Props {
  open: boolean
  onClose: () => void
  source: ChapterSource
  content: BookContent
  onGo: (hit: SearchHit) => void
}

export function SearchSheet({ open, onClose, source, content, onGo }: Props) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [busy, setBusy] = useState(false)
  const cache = useRef<Map<number, { raw: string[]; folded: string[] }>>(new Map())
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) window.setTimeout(() => input.current?.focus(), 350)
  }, [open])

  useEffect(() => {
    const q = foldForSearch(query.trim().replace(/́/g, ''))
    if (q.length < 2) {
      setHits([])
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setBusy(true)
      const found: SearchHit[] = []
      for (let ch = 0; ch < source.count && found.length < MAX_HITS; ch++) {
        let texts = cache.current.get(ch)
        if (!texts) {
          const raw = blockTexts(await source.load(ch))
          texts = { raw, folded: raw.map(foldForSearch) }
          cache.current.set(ch, texts)
        }
        if (cancelled) return
        texts.folded.forEach((t, block) => {
          let i = t.indexOf(q)
          while (i >= 0 && found.length < MAX_HITS) {
            const raw = texts!.raw[block]
            found.push({
              chapter: ch,
              start: { block, offset: i },
              end: { block, offset: i + q.length },
              before: raw.slice(Math.max(0, i - 40), i),
              match: raw.slice(i, i + q.length),
              after: raw.slice(i + q.length, i + q.length + 60),
            })
            i = t.indexOf(q, i + q.length)
          }
        })
      }
      if (!cancelled) {
        setHits(found)
        setBusy(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, source])

  return (
    <Sheet open={open} onClose={onClose} title="Пошук у книжці">
      <div className="search-sheet">
        <label className="search">
          <Search size={17} aria-hidden />
          <input
            ref={input}
            type="search"
            placeholder="Слово або фраза"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Пошук у книжці"
          />
        </label>
        <div className="search-sheet__count">
          {busy ? 'Шукаю…' : query.trim().length >= 2 ? (hits.length ? `Знайдено: ${hits.length}${hits.length >= MAX_HITS ? '+' : ''}` : 'Нічого не знайдено') : ''}
        </div>
        <ul className="nav__list">
          {hits.map((h, i) => (
            <li key={i}>
              <button className="search-hit" onClick={() => onGo(h)}>
                <span className="nav__title">{content.chapterTitles[h.chapter]}</span>
                <span className="search-hit__text">
                  {h.before.length >= 40 ? '…' : ''}
                  {h.before}
                  <mark>{h.match}</mark>
                  {h.after}…
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}
