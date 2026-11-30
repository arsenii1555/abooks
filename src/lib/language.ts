/**
 * Мови книжок: підписи, нормалізація кодів і автоматичне визначення мови за текстом.
 */

export interface LangInfo {
  /** Коротка позначка на картці книжки */
  short: string
  /** Назва для фільтрів і меню */
  name: string
}

export const LANGUAGES: Record<string, LangInfo> = {
  uk: { short: 'УКР', name: 'Українська' },
  ru: { short: 'РОС', name: 'Російська' },
  en: { short: 'ENG', name: 'Англійська' },
  de: { short: 'DEU', name: 'Німецька' },
  fr: { short: 'FRA', name: 'Французька' },
  pl: { short: 'POL', name: 'Польська' },
  es: { short: 'ESP', name: 'Іспанська' },
  it: { short: 'ITA', name: 'Італійська' },
  be: { short: 'БІЛ', name: 'Білоруська' },
  cs: { short: 'CES', name: 'Чеська' },
  pt: { short: 'POR', name: 'Португальська' },
  ja: { short: 'JPN', name: 'Японська' },
  la: { short: 'LAT', name: 'Латина' },
}

export function langShort(code: string): string {
  return LANGUAGES[code]?.short ?? code.toUpperCase().slice(0, 3)
}

export function langName(code: string): string {
  return LANGUAGES[code]?.name ?? code.toUpperCase()
}

/** Трилітерні коди, що трапляються в метаданих EPUB/FB2 */
const ISO3: Record<string, string> = {
  ukr: 'uk', rus: 'ru', eng: 'en', deu: 'de', ger: 'de', fra: 'fr', fre: 'fr', pol: 'pl',
  spa: 'es', ita: 'it', bel: 'be', ces: 'cs', cze: 'cs', por: 'pt', jpn: 'ja', lat: 'la',
}

/** 'uk-UA' → 'uk', 'rus' → 'ru', 'EN' → 'en' */
export function normalizeLangCode(code: string | null | undefined): string | null {
  if (!code) return null
  const c = code.trim().toLowerCase().split(/[-_]/)[0]
  if (!c) return null
  if (ISO3[c]) return ISO3[c]
  return /^[a-z]{2}$/.test(c) ? c : null
}

const CYRILLIC_LANGS = new Set(['uk', 'ru', 'be', 'bg', 'sr', 'mk'])

/** Невеликі списки частих слів для латинських мов */
const STOPWORDS: Record<string, string[]> = {
  en: ['the', 'and', 'of', 'to', 'in', 'was', 'he', 'that', 'it', 'his'],
  de: ['der', 'die', 'und', 'das', 'ist', 'nicht', 'ich', 'ein', 'zu', 'sie'],
  fr: ['le', 'la', 'les', 'et', 'des', 'est', 'une', 'que', 'dans', 'il'],
  es: ['el', 'la', 'que', 'los', 'del', 'las', 'una', 'por', 'con', 'se'],
  it: ['il', 'che', 'di', 'la', 'non', 'per', 'una', 'del', 'sono', 'gli'],
  pl: ['nie', 'się', 'że', 'jest', 'na', 'to', 'jak', 'ale', 'tak', 'był'],
}

/**
 * Визначає мову за зразком тексту.
 * Українська й російська розрізняються дуже надійно за «своїми» літерами:
 * і/ї/є/ґ — українські, ы/э/ъ/ё — російські.
 */
export function detectLanguage(sample: string): string {
  const s = sample.slice(0, 30000).toLowerCase()
  let cyr = 0
  let lat = 0
  let uk = 0
  let ru = 0
  for (const ch of s) {
    if (ch >= 'а' && ch <= 'я') cyr++
    else if (ch >= 'a' && ch <= 'z') lat++
    if (ch === 'і' || ch === 'ї' || ch === 'є' || ch === 'ґ') {
      uk++
      cyr++
    } else if (ch === 'ы' || ch === 'э' || ch === 'ъ' || ch === 'ё') {
      ru++
    }
  }
  if (cyr > lat) return uk >= ru ? 'uk' : 'ru'
  if (lat === 0) return 'uk'

  const words = s.split(/[^a-zà-žß]+/u)
  let best = 'en'
  let bestScore = 0
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list)
    let score = 0
    for (const w of words) if (set.has(w)) score++
    if (score > bestScore) {
      best = lang
      bestScore = score
    }
  }
  return best
}

/**
 * Обирає мову книжки: метадані + перевірка за текстом.
 * Конвертери часто пишуть у метадані неправильну мову (напр. 'en' для російської книжки),
 * тому для кирилиці довіряємо тексту, а для латинських мов — метаданим.
 */
export function chooseLanguage(metaCode: string | null | undefined, textSample: string): string {
  const meta = normalizeLangCode(metaCode)
  const detected = detectLanguage(textSample)
  if (!meta) return detected
  const detectedCyr = CYRILLIC_LANGS.has(detected)
  if (detectedCyr) return detected
  if (CYRILLIC_LANGS.has(meta)) return detected
  return meta
}
