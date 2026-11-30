/**
 * Джерело розділів для читалки: бере HTML розділів і картинки з IndexedDB
 * і тримає їх у пам'яті, щоб гортання між розділами було миттєвим.
 */
import { db } from '../db/db'

export class ChapterSource {
  private html = new Map<number, string>()
  private pending = new Map<number, Promise<string>>()
  private imageUrls = new Map<string, Promise<string | null>>()
  private created: string[] = []

  constructor(
    readonly bookId: string,
    readonly count: number,
  ) {}

  /** HTML розділу, якщо він уже завантажений (синхронно) */
  get(index: number): string | undefined {
    return this.html.get(index)
  }

  load(index: number): Promise<string> {
    const ready = this.html.get(index)
    if (ready !== undefined) return Promise.resolve(ready)
    let p = this.pending.get(index)
    if (!p) {
      p = db.chapters.get([this.bookId, index]).then((rec) => {
        const html = rec?.html ?? ''
        this.html.set(index, html)
        this.pending.delete(index)
        return html
      })
      this.pending.set(index, p)
    }
    return p
  }

  /** Підвантажити сусідні розділи заздалегідь */
  preload(index: number) {
    for (const i of [index + 1, index - 1]) if (i >= 0 && i < this.count) void this.load(i)
  }

  private imageUrl(key: string): Promise<string | null> {
    let p = this.imageUrls.get(key)
    if (!p) {
      p = db.images.get([this.bookId, key]).then((rec) => {
        if (!rec) return null
        const url = URL.createObjectURL(rec.blob)
        this.created.push(url)
        return url
      })
      this.imageUrls.set(key, p)
    }
    return p
  }

  /** Підставляє адреси картинок у вставлений HTML і чекає, поки вони розкодуються */
  async fillImages(root: HTMLElement): Promise<boolean> {
    const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-res]'))
    if (!imgs.length) return false
    await Promise.all(
      imgs.map(async (img) => {
        const url = await this.imageUrl(img.dataset.res ?? '')
        if (!url) return
        img.src = url
        try {
          await img.decode()
        } catch {
          /* пошкоджена картинка — пропускаємо */
        }
      }),
    )
    return true
  }

  destroy() {
    this.created.forEach((u) => URL.revokeObjectURL(u))
    this.created = []
    this.imageUrls.clear()
  }
}
