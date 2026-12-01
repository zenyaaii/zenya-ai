/**
 * Matching a dish seen in a photo to a menu item by name. Pure, so the
 * wizard (client) and the menu finder (server) share it.
 */

/** Loose Arabic/Latin key: no diacritics, alef/taa/yaa folded, no «ال», no punctuation. */
export function dishKey(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A price as its digits: «٢٥ ر.س» and "25 SAR" are one price. */
function priceKey(p?: string): string {
  return String(p || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d.]/g, '').replace(/^\.+|\.+$/g, '')
}

/**
 * The same dish read twice, in one section or two, at the same price or with
 * none: the second copy goes, and gives the first its price if the first had
 * none (paid re-run 2026-12-01: «سلطة يونانية» twice from one menu page). The
 * same name at two prices stays, because that is two sizes as the menu
 * prints them. A section left empty goes too.
 */
export function dropRepeats<I extends { name: string; price?: string }, C extends { items: I[] }>(cats: C[]): C[] {
  const kept = new Map<string, I[]>()
  return cats.map((c) => {
    const items: I[] = []
    for (const it of c.items) {
      const k = dishKey(it.name)
      const same = (k && kept.get(k)) || []
      const p = priceKey(it.price)
      const twin = same.find((x) => !p || !priceKey(x.price) || priceKey(x.price) === p)
      if (twin) {
        if (!priceKey(twin.price) && p) twin.price = it.price
        continue
      }
      const copy = { ...it }
      if (k) kept.set(k, [...same, copy])
      items.push(copy)
    }
    return { ...c, items }
  }).filter((c) => c.items.length)
}

export function sameDish(a: string, b: string): boolean {
  const x = dishKey(a), y = dishKey(b)
  if (x.length < 3 || y.length < 3) return false
  return x === y || x.includes(y) || y.includes(x)
}
