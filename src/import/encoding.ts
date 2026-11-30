/**
 * Визначення кодування тексту.
 * Старі російські/українські TXT часто у Windows-1251 (рідше KOI8 або DOS-866).
 */

function decode(bytes: Uint8Array, encoding: string): string {
  return new TextDecoder(encoding).decode(bytes)
}

/** Скільки в тексті малих кириличних літер — у правильно декодованому тексті їх найбільше */
function cyrillicScore(text: string): number {
  let score = 0
  for (const ch of text) {
    if ((ch >= 'а' && ch <= 'я') || ch === 'і' || ch === 'ї' || ch === 'є' || ch === 'ґ' || ch === 'ё') score++
  }
  return score
}

export function decodeText(bytes: Uint8Array): string {
  // BOM — явна позначка кодування на початку файлу
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decode(bytes.subarray(3), 'utf-8')
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode(bytes.subarray(2), 'utf-16le')
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode(bytes.subarray(2), 'utf-16be')

  // Якщо файл — коректний UTF-8, це майже напевно UTF-8
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    /* не UTF-8 — пробуємо однобайтові кодування */
  }

  const sample = bytes.subarray(0, 200_000)
  let best = 'windows-1251'
  let bestScore = -1
  for (const enc of ['windows-1251', 'koi8-u', 'ibm866']) {
    const score = cyrillicScore(decode(sample, enc))
    if (score > bestScore) {
      best = enc
      bestScore = score
    }
  }
  // Кирилиці немає взагалі — найімовірніше західноєвропейське кодування
  if (bestScore < sample.length * 0.02) best = 'windows-1252'
  return decode(bytes, best)
}

/** Кодування, вказане в XML/HTML (<?xml encoding="…"?> або <meta charset>) */
export function declaredEncoding(head: string): string | null {
  const xml = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)
  if (xml) return xml[1]
  const meta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)
  return meta ? meta[1] : null
}

/** Декодує XML/HTML з урахуванням заявленого кодування */
export function decodeMarkup(bytes: Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  const enc = declaredEncoding(head)
  if (enc && !/^utf-?8$/i.test(enc)) {
    try {
      return new TextDecoder(enc).decode(bytes)
    } catch {
      /* невідоме кодування — далі UTF-8 */
    }
  }
  return new TextDecoder('utf-8').decode(bytes)
}
