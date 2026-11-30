/** Дрібні помічники для роботи з XML/XHTML (EPUB, FB2) */

export function parseXml(text: string): Document {
  return new DOMParser().parseFromString(text, 'application/xml')
}

export function hasParseError(doc: Document): boolean {
  return doc.getElementsByTagName('parsererror').length > 0
}

/**
 * Розбирає XHTML-сторінку книжки. Якщо файл «кривий» (часто трапляється &nbsp; без DTD
 * чи незакриті теги), розбираємо його поблажливим HTML-парсером.
 */
export function parseXhtml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xhtml+xml')
  if (!hasParseError(doc)) return doc
  return new DOMParser().parseFromString(text, 'text/html')
}

/** Усі елементи з таким локальним ім'ям у будь-якому просторі імен (dc:title → title) */
export function byLocal(root: Document | Element | null | undefined, name: string): Element[] {
  if (!root) return []
  return Array.from(root.getElementsByTagNameNS('*', name))
}

/** Прямі дочірні елементи з таким локальним ім'ям */
export function childrenByLocal(el: Element | null | undefined, name: string): Element[] {
  if (!el) return []
  return Array.from(el.children).filter((c) => c.localName.toLowerCase() === name)
}

export function textOf(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/')
  return i >= 0 ? path.slice(0, i + 1) : ''
}

/** Розв'язує відносне посилання (href) відносно папки base всередині архіву */
export function resolvePath(base: string, href: string): string {
  let clean = href.split('#')[0].split('?')[0]
  try {
    clean = decodeURIComponent(clean)
  } catch {
    /* залишаємо як є */
  }
  if (clean.startsWith('/')) clean = clean.slice(1)
  else clean = base + clean
  const parts: string[] = []
  for (const part of clean.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.' && part !== '') parts.push(part)
  }
  return parts.join('/')
}

export function fragmentOf(href: string): string | undefined {
  const i = href.indexOf('#')
  if (i < 0) return undefined
  try {
    return decodeURIComponent(href.slice(i + 1)) || undefined
  } catch {
    return href.slice(i + 1) || undefined
  }
}
