/**
 * A business name written in two languages, split into its two names: the
 * Arabic one is the site's name, the Latin one goes in its own field (Anas,
 * 2026-11-29: «رتب في انجليزي وعربي، خذ العربي»). Pure: used by the Google
 * tidy-up on the server and by the templates at render, for sites saved
 * before the two were kept apart («دار الشيباني للمطاعم | Dar Al-Shaibani
 * Restaurants» in one field).
 */

export const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/
const LAT = /[A-Za-z]/
// Bidi marks and the like that Google sprinkles into mixed text.
const MARKS = /[​-‏‪-‮⁦-⁩﻿]/g

export const squash = (s: string) => String(s ?? '').replace(MARKS, '').replace(/\s+/g, ' ').trim()
export const hasAr = (s: string) => AR.test(s)
export const hasLat = (s: string) => LAT.test(s)

// ── names ──────────────────────────────────────────────────────────────────

/**
 * Split runs of Arabic words from runs of Latin words, when a part has no
 * separator ("استديو ركن لمار للتصوير STUDIO PHOTO"). Only a clean two-run
 * part with two or more words on each side is split: "مطعم KFC" is one name.
 */
function scriptRuns(part: string): { ar: string; latin: string } | null {
  const words = part.split(' ')
  const tag = words.map((w) => (hasAr(w) ? 'a' : hasLat(w) ? 'l' : 'n'))
  const seq = tag.filter((t) => t !== 'n').join('').replace(/(.)\1+/g, '$1')
  if (seq !== 'al' && seq !== 'la') return null
  const firstOther = tag.findIndex((t) => t === seq[1])
  const a = words.slice(0, firstOther).join(' ').trim(), b = words.slice(firstOther).join(' ').trim()
  const count = (s: string, re: RegExp) => s.split(' ').filter((w) => re.test(w)).length
  const [ar, latin] = seq === 'al' ? [a, b] : [b, a]
  if (count(ar, AR) < 2 || count(latin, LAT) < 2) return null
  return { ar, latin }
}

/**
 * A Google name in two languages becomes two names: the Arabic one for the
 * site, the Latin one for the English-name field. A name only in English is
 * the owner's choice and stays the name. Branch notes in brackets go.
 *
 *  "Hlaaqi Men's Salon - صالون حلاقي للرجال"           → صالون حلاقي للرجال | Hlaaqi Men's Salon
 *  "دار الشيباني للمطاعم | Dar Al-Shaibani Restaurants" → دار الشيباني للمطاعم | Dar Al-Shaibani Restaurants
 *  "استديو ركن لمار للتصوير STUDIO PHOTO"               → استديو ركن لمار للتصوير | STUDIO PHOTO
 *  "Fitness Hub"                                         → Fitness Hub | (none)
 */
export function splitName(raw: string): { name: string; latin: string } {
  const s = squash(raw)
  if (!s) return { name: '', latin: '' }
  // Brackets hold branch notes and descriptions: «(فرع العليا)», "(Juffair)".
  const bare = squash(s.replace(/[([（][^)\]）]*[)\]）]/g, ' ')) || s
  const parts = bare.split(/\s+[-–—]\s+|\s*[|｜/·•]\s*/).map(squash).filter(Boolean)
  const ar: string[] = [], latin: string[] = []
  for (const p of parts) {
    if (hasAr(p) && hasLat(p)) {
      const r = scriptRuns(p)
      if (r) { ar.push(r.ar); latin.push(r.latin) } else ar.push(p)
    } else if (hasAr(p)) ar.push(p)
    else if (hasLat(p)) latin.push(p)
  }
  if (ar.length) return { name: ar[0], latin: latin[0] || '' }
  if (latin.length) return { name: latin[0], latin: '' }
  return { name: bare, latin: '' }
}
