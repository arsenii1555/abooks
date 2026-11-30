/**
 * Розпізнавання заголовків розділів у тексті без розмітки (TXT, а також DOCX/HTML,
 * де «Частина перша» чи «ІV» — просто окремі абзаци без стилю заголовка).
 */

const PART_WORDS = /^(частина|часть|книга|том|part|book|volume)(?=$|[\s.:,—–-])/i
const CHAPTER_WORDS =
  /^(розділ|глава|пролог|епілог|эпилог|передмова|предисловие|вступ|введение|післямова|послесловие|chapter|prologue|epilogue|preface|introduction)(?=$|[\s.:,—–-])/i

/** Римська цифра: латиницею або кириличними «І» і «Х» (так часто набирають в українських текстах) */
function isRoman(s: string): boolean {
  const latin = s.toUpperCase().replace(/І/g, 'I').replace(/Х/g, 'X')
  return /^[IVXLCDM]{1,7}$/.test(latin) && /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(latin)
}

export type HeadingKind = 'part' | 'chapter'

/** «Частина перша» → part; «Розділ 3», «IV», «12.» → chapter; звичайний текст → null */
export function headingKind(text: string): HeadingKind | null {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t || t.length > 80) return null
  if (PART_WORDS.test(t)) return 'part'
  if (CHAPTER_WORDS.test(t)) return 'chapter'
  const bare = t.replace(/\.$/, '')
  if (/^\d{1,3}$/.test(bare) || isRoman(bare)) return 'chapter'
  return null
}

/** «* * *», «-----», «~~~» — розділювач сцен */
export function isSceneBreak(text: string): boolean {
  const t = text.trim()
  return t.length >= 3 && /^[\s*•·~_=#\-–—]+$/.test(t)
}

/** «(Переклад Анатоль Перепадя)», «Переклала: …» → ім'я перекладача */
export function translatorFrom(text: string): string | null {
  const m = /^\(?\s*(?:переклад(?:ач)?|переклала?|перевод|translated by)\s*(?:з\s+\S+\s+)?[:\-—–]?\s*(.+?)\s*\)?\.?$/i.exec(text.trim())
  return m && m[1].length < 80 ? m[1] : null
}

/** Схоже на ім'я людини: 2–4 слова з великої літери («Діно Будзаті», «Альбер Камю») */
export function looksLikePersonName(s: string): boolean {
  return /^[A-ZА-ЯІЇЄҐЁ][\p{L}'’.-]+(\s+[A-ZА-ЯІЇЄҐЁ][\p{L}'’.-]*){1,3}$/u.test(s.trim())
}
