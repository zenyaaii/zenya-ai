/**
 * Colour arithmetic every Beynoun template and build step shares: parsing,
 * WCAG contrast, HSL, and the two moves the colour system is built on, a
 * readable ink for a ground and a tone of a colour that reads on a ground.
 * Pure: safe in client components (no sharp, no Node).
 */

export type RGB = [number, number, number]

export function rgbOf(hex: string | null | undefined): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const hexOf = (c: RGB): string =>
  '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')

export function luminance([r, g, b]: RGB): number {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

const asRgb = (c: RGB | string): RGB => (typeof c === 'string' ? rgbOf(c) || [0, 0, 0] : c)

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: RGB | string, b: RGB | string): number {
  const x = luminance(asRgb(a)), y = luminance(asRgb(b))
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

export function toHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

export function fromHsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}

/** The same hue at another lightness, its saturation capped. */
export const withL = (c: RGB, l: number, sMax = 1): RGB => { const [h, s] = toHsl(c); return fromHsl(h, Math.min(s, sMax), l) }

/** Hue distance in degrees, 0 to 180. */
export const hueGap = (a: RGB, b: RGB): number => { const d = Math.abs(toHsl(a)[0] - toHsl(b)[0]) % 360; return Math.min(d, 360 - d) }

/** White or near-black, whichever reads better on this ground; white wins a tie it can pass. */
export function inkOn(ground: string, dark = '#141414'): string {
  return contrast('#ffffff', ground) >= 4.5 || contrast('#ffffff', ground) >= contrast(dark, ground) ? '#ffffff' : dark
}

/**
 * This colour, darkened or lightened in its own hue until it reads on
 * `ground` at `min`:1 (and on each of `also`). It moves away from the ground:
 * darker on a light ground, lighter on a dark one. Returns the colour itself
 * when it already reads.
 */
export function readableTone(colour: string, ground: string, min = 4.5, also: string[] = []): string {
  const c = rgbOf(colour)
  if (!c) return colour
  const grounds = [ground, ...also]
  const ok = (x: RGB) => grounds.every((g) => contrast(x, g) >= min)
  if (ok(c)) return hexOf(c)
  const [h, s, l0] = toHsl(c)
  const down = luminance(asRgb(ground)) > 0.18
  for (let l = l0; down ? l >= 0 : l <= 1; l += down ? -0.01 : 0.01) {
    // judged as the hex it is drawn in: the unrounded tone passed 4.5 and its
    // hex did not («واشلي»'s button #1681a0 read 4.49, paid run 2026-12-01)
    const x = rgbOf(hexOf(fromHsl(h, s, l)))!
    if (ok(x)) return hexOf(x)
  }
  return down ? '#141414' : '#ffffff'
}

/** The calm system: the seven slots every template shares, plus the second colour. */
export type CalmPalette = {
  primary: string
  accent: string
  secondary: string
  background: string
  surface: string
  text: string
  muted: string
  border: string
}

/**
 * The calm palette in the keys each template reads (each named its colours
 * before the roles existed):
 *   restaurant  accent = buttons, `secondary` = prices and small titles
 *   niche       accent = buttons, `accent2` = the second colour (barber,
 *               beauty, car, photo studio, gym)
 *   general     primary = buttons («--sv-brand»), accent = the second colour
 *               (badges, ticks): the general services site
 */
export function calmFor(kind: 'restaurant' | 'niche' | 'general', p: CalmPalette): Record<string, string> {
  const { secondary, ...seven } = p
  if (kind === 'restaurant') return { ...seven, secondary }
  if (kind === 'niche') return { ...seven, accent2: secondary }
  return { ...seven, accent: secondary }
}
