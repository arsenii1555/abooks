/**
 * Нормалізація для пошуку: без регістру, ё=е, ґ=г, ї=і.
 * Тож «Ёжик», «ежик» і «ЁЖИК» знаходяться однаково, а «ґанок» знаходиться за «ганок».
 */
export function normalizeForSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/ё/g, 'е')
    .replace(/ґ/g, 'г')
    .replace(/ї/g, 'і')
    .replace(/[́­]/g, '') // наголоси й м'які переноси
}

/** Чи містить текст усі слова із запиту (у будь-якому порядку) */
export function matchesQuery(haystack: string, query: string): boolean {
  const q = normalizeForSearch(query).trim()
  if (!q) return true
  const h = normalizeForSearch(haystack)
  return q.split(/\s+/).every((word) => h.includes(word))
}
