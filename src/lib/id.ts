/**
 * Унікальний ідентифікатор. crypto.randomUUID працює лише на HTTPS або localhost,
 * а під час тестування з iPhone по Wi-Fi (http://192.168…) його немає — тому є запасний варіант.
 */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && window.isSecureContext) {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
