/**
 * Геометрія загину сторінки.
 *
 * Ідея: кут сторінки C тягнуть у точку P. Лінія згину — серединний перпендикуляр до відрізка C→P.
 * Частина сторінки за лінією згину «піднімається» і віддзеркалюється відносно цієї лінії —
 * це зворот сторінки, на якому ледь видно дзеркальний текст. Під нею відкривається наступна сторінка.
 *
 * Усе робиться лише трансформаціями (translate/rotate/scale) і overflow: hidden на повернутих
 * обгортках — такі анімації браузер виконує на відеокарті, тож на iPhone вони плавні (60 fps).
 */

export interface Pt {
  x: number
  y: number
}

export type Corner = 'top' | 'bottom'

export interface CurlFrame {
  /** Розмір квадратних обгорток-«ножиць» */
  size: number
  /** Трансформація обгорток (лицьова сторінка і зворот) */
  wrap: string
  /** Трансформація лицьової сторінки всередині обгортки (щоб вона лишилась на місці) */
  front: string
  /** Трансформація звороту — дзеркальне відображення сторінки відносно лінії згину */
  flap: string
  /** Смужка тіні на наступній сторінці вздовж лінії згину */
  shadow: string
  /** Затінення звороту (градієнт у координатах сторінки) */
  flapShade: string
  /** Легке затемнення лицьової сторінки біля згину */
  frontShade: string
}

export function cornerPoint(corner: Corner, w: number, h: number): Pt {
  return { x: w, y: corner === 'bottom' ? h : 0 }
}

/**
 * Природний шлях кута при перегортанні: t = 0 — сторінка лежить, t = 1 — повністю перегорнута.
 * Кут трохи піднімається до середини (як справжній папір).
 */
export function curlPoint(t: number, corner: Corner, w: number, h: number, dy = 0): Pt {
  const lift = Math.sin(Math.PI * t) * h * 0.09
  const cy = corner === 'bottom' ? h - lift : lift
  return { x: w - 2 * w * t, y: cy + dy }
}

/** Сторінка прикріплена до корінця: кут не може відійти далі, ніж дозволяє папір */
export function constrain(p: Pt, corner: Corner, w: number, h: number): Pt {
  const near = { x: 0, y: corner === 'bottom' ? h : 0 }
  const far = { x: 0, y: corner === 'bottom' ? 0 : h }
  let q = { ...p }
  const limit = (center: Pt, r: number) => {
    const dx = q.x - center.x
    const dy = q.y - center.y
    const d = Math.hypot(dx, dy)
    if (d > r) q = { x: center.x + (dx * r) / d, y: center.y + (dy * r) / d }
  }
  limit(near, w)
  limit(far, Math.hypot(w, h))
  return q
}

/** Лінійний градієнт CSS, спрямований уздовж n, зі стопами у пікселях від лінії згину */
function gradientFrom(w: number, h: number, m: Pt, n: Pt, stops: [number, string][]): string {
  const angle = Math.atan2(n.x, -n.y) // 0deg = вгору, 90deg = праворуч
  const len = Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))
  const fold = (m.x - w / 2) * n.x + (m.y - h / 2) * n.y + len / 2
  const parts = stops.map(([d, c]) => `${c} ${(fold + d).toFixed(1)}px`)
  return `linear-gradient(${((angle * 180) / Math.PI).toFixed(2)}deg, ${parts.join(', ')})`
}

/**
 * Обчислює всі трансформації кадру загину для сторінки w×h, кута C і точки P.
 * Повертає null, якщо сторінка ще (майже) не загнута.
 */
export function computeCurl(w: number, h: number, c: Pt, p: Pt, dark: boolean): CurlFrame | null {
  const dx = c.x - p.x
  const dy = c.y - p.y
  const len = Math.hypot(dx, dy)
  if (len < 0.5) return null
  const n = { x: dx / len, y: dy / len } // від P до кута
  const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 } // точка на лінії згину
  const phi = Math.atan2(-n.x, n.y)
  const deg = (phi * 180) / Math.PI
  const size = Math.ceil(Math.hypot(w, h) * 2.2)
  const f = (v: number) => v.toFixed(2)

  const wrap = `translate(${f(m.x)}px, ${f(m.y)}px) rotate(${f(deg)}deg) translate(${-size / 2}px, ${-size}px)`
  const front = `translate(${size / 2}px, ${size}px) rotate(${f(-deg)}deg) translate(${f(-m.x)}px, ${f(-m.y)}px)`
  const flap = `translate(${size / 2}px, ${size}px) scaleY(-1) rotate(${f(-deg)}deg) translate(${f(-m.x)}px, ${f(-m.y)}px)`
  const shadow = `translate(${f(m.x)}px, ${f(m.y)}px) rotate(${f(deg)}deg) translate(${-size / 2}px, 0px)`

  // Зворот: майже непрозорий колір паперу (крізь нього ледь видно дзеркальний текст),
  // світліший гребінь біля згину і легка тінь до краю
  const k = dark ? 0.6 : 1
  const flapShade = gradientFrom(w, h, m, n, [
    [0, `rgba(0,0,0,${0.16 * k})`],
    [10, `rgba(255,255,255,${dark ? 0.03 : 0.22})`],
    [Math.max(30, len * 0.18), `rgba(0,0,0,${0.03 * k})`],
    [Math.max(60, len / 2), `rgba(0,0,0,${0.1 * k})`],
  ])
  const frontShade = gradientFrom(w, h, m, n, [
    [-28, 'rgba(0,0,0,0)'],
    [0, `rgba(0,0,0,${0.13 * k})`],
  ])
  return { size, wrap, front, flap, shadow, flapShade, frontShade }
}
