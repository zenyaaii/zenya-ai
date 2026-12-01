/**
 * A business's place, written as one place and each part once.
 *
 * Two things the paid run of 2026-12-01 found. The «الحي أو المنطقة» field is a
 * district inside the city, but a brief that gave «City: الرياض, القدس» was
 * read as two places, and the laundry «واشلي» in حي القدس got «غسيل وكوي
 * الملابس في الرياض والقدس» at the top of its site. And a template that adds
 * the district and the city to an address that already is the district
 * printed it twice: «القضيبية، القضيبية، المنامة».
 *
 * Pure: safe in client components and in the generators.
 */

/** A part without its «حي» prefix, for comparing: «حي القدس» is «القدس». */
const bare = (s: string): string => s.replace(/^حيّ?\s+/, '').trim()

/**
 * The district, then the city, as one place:
 *   («الرياض», «القدس»)         → «حي القدس، الرياض»
 *   («الرياض», «حي العليا»)     → «حي العليا، الرياض»
 *   («الرياض», «منطقة الرياض»)  → «منطقة الرياض»   (it already names the city)
 *   («الرياض», «»)              → «الرياض»
 */
export function placeOf(city?: string | null, area?: string | null): string {
  const c = String(city || '').trim()
  const a = String(area || '').trim()
  if (!a) return c
  if (!c) return a
  if (bare(a) === c) return c
  if (a.includes(c)) return a
  if (/^(المملكة|دولة|إمارة|سلطنة)/.test(a)) return `${c}، ${a}` // a country, not a district
  return `${/^(حيّ?|منطقة|محافظة|ضاحية)\s/.test(a) ? a : `حي ${a}`}، ${c}`
}

/**
 * Address parts joined with «، », each part once, in the order given:
 *   («القضيبية», «القضيبية، المنامة») → «القضيبية، المنامة»
 */
export function joinPlace(...parts: Array<string | null | undefined>): string {
  const out: string[] = []
  for (const part of parts) {
    for (const bit of String(part || '').split(/[،,]/)) {
      const t = bit.trim()
      if (t && !out.some((o) => bare(o) === bare(t))) out.push(t)
    }
  }
  return out.join('، ')
}
