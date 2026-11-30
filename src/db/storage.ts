/**
 * Постійне сховище. Без нього браузер може видалити дані сайту, якщо місця мало
 * або сайт давно не відкривали. Для застосунку «на початковому екрані» iOS
 * зазвичай дозволяє постійне сховище без запитань.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export interface StorageInfo {
  persisted: boolean | null
  usage: number | null
  quota: number | null
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const info: StorageInfo = { persisted: null, usage: null, quota: null }
  try {
    if (navigator.storage?.persisted) info.persisted = await navigator.storage.persisted()
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate()
      info.usage = e.usage ?? null
      info.quota = e.quota ?? null
    }
  } catch {
    /* браузер не підтримує — показуємо «невідомо» */
  }
  return info
}
