/** Бажані твори: додати, змінити, видалити, змінити порядок */
import { uid } from '../lib/id'
import { db } from './db'
import type { WishItem } from './types'

export async function addWish(data: Pick<WishItem, 'title' | 'author' | 'note' | 'priority'>): Promise<void> {
  // Новий твір — нагорі списку
  const first = await db.wishlist.orderBy('order').first()
  await db.wishlist.add({ id: uid(), createdAt: Date.now(), order: (first?.order ?? 0) - 1, ...data })
}

export async function updateWish(id: string, patch: Partial<WishItem>): Promise<void> {
  await db.wishlist.update(id, patch)
}

export async function deleteWish(id: string): Promise<void> {
  await db.wishlist.delete(id)
}

/** Зберігає новий порядок після перетягування */
export async function reorderWishes(ids: string[]): Promise<void> {
  await db.transaction('rw', db.wishlist, async () => {
    for (let i = 0; i < ids.length; i++) await db.wishlist.update(ids[i], { order: i })
  })
}
