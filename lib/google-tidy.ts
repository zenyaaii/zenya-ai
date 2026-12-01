import { AiClient, aiKey } from '@/lib/ai-client'
import { AI_MODEL_FAST } from '@/lib/ai'
import { logAiUsage } from '@/lib/ai-usage'
import { withBuildRules } from '@/lib/build-rules'
import { AR, squash, hasAr, hasLat, splitName } from '@/utils/name-split'

export { squash, splitName }

/**
 * What Google says about a place, tidied before it reaches a wizard or a
 * site (Anas, 2026-11-29: «شوف حق تنظيف بيانات جوجل ... رتب في انجليزي وعربي،
 * خذ العربي»). The paid run of 29 November found Google's fields written onto
 * sites as they came: «Hlaaqi Men's Salon - صالون حلاقي للرجال» in a headline,
 * «Flat No .0001» as an address, «Alolaya» as a district, «👌🏽» as a review.
 *
 * Rules first, model second. Splitting a two-language name, dropping a flat
 * number or an emoji review is plain text work: no model, no cost. Only a
 * place name Google gave in Latin letters ("Alolaya", "1886 street 9") needs
 * a reader, and then one small call to the fast model writes it in Arabic,
 * checked: Arabic letters only, no number that was not in the input.
 *
 * Nothing is invented: a part is kept, moved or dropped, never made up.
 */

/** For comparing two place names: no diacritics, one alef, ة = ه, ى = ي, no «ال», lower-case Latin. */
export function placeKey(s: string): string {
  return squash(s).toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/^(?:محافظة|منطقة|مدينة|إمارة|امارة)\s+/, '')
    .replace(/\s+(?:governorate|province|region|city)$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

// ── addresses ──────────────────────────────────────────────────────────────

const UNIT_LAT = /^(?:flat|apt\.?|apartment|office|unit|suite|shop|store|showroom|building|bldg\.?|floor|fl\.?|villa|block|blk\.?|gate|door|plot|no\.?|number|p\.?\s?o\.?\s?box)\b/i
const UNIT_AR = /^(?:شقة|شقه|مكتب|محل|معرض|مبنى|المبنى|عمارة|عماره|طابق|الطابق|الدور|دور|بوابة|فيلا|قطعة|قسيمة|بلوك|رقم|ص\.?\s?ب)(?:\s|$)/
const COUNTRY = /^(?:السعودية|المملكة العربية السعودية|الإمارات|الامارات|الإمارات العربية المتحدة|الكويت|قطر|البحرين|عمان|عُمان|سلطنة عمان|الأردن|الاردن|مصر|لبنان|saudi arabia|ksa|united arab emirates|uae|kuwait|qatar|bahrain|oman|jordan|egypt|lebanon)$/i
// A part that is only a label with nothing after it: «حي»، «شارع»، "Street".
const BARE = /^(?:حي|شارع|طريق|ط|ش|منطقة|مدينة|street|st\.?|road|rd\.?|district)$/i

function tidyPart(p: string): string {
  return squash(p
    // Unit numbers inside a part: "Building 208", «شقة ٤».
    .replace(/\b(?:flat|apt\.?|apartment|office|unit|suite|shop|store|showroom|building|bldg\.?|floor|fl\.?|villa|block|blk\.?|plot)\s*(?:no\.?|number|#)?\s*\.?\s*[A-Za-z]?[\d٠-٩][\w\-/.]*/gi, ' ')
    .replace(/(?:شقة|شقه|مكتب|محل|معرض|مبنى|عمارة|عماره|طابق|الدور|فيلا|قطعة|قسيمة|بلوك)\s*(?:رقم)?\s*[\d٠-٩][\w\-/]*/g, ' ')
    // Plus codes ("8FX4+2Q").
    .replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/gi, ' ')
    // Building and postal numbers (4+ digits). A street number of 1–3 digits stays: «شارع 9».
    .replace(/(^|\s)[\d٠-٩]{4,}(?=\s|$)/g, '$1')
    // Google's Arabic sometimes doubles the last word: «الكبير ال كبير».
    .replace(/(ال(\S+))\s+ال\s+\2(?=\s|$)/g, '$1'))
    .replace(/^[\s.،,:;\-–—]+|[\s.،,:;\-–—]+$/g, '')
}

/**
 * A short Arabic address: street and landmark, no flat or office number, no
 * plus code, no city or country written twice. Empty when nothing real is
 * left; the caller then falls back to the district.
 */
export function cleanAddress(addr: string | undefined, ctx: { city?: string; area?: string } = {}): string {
  const s = squash(addr || '')
  if (!s) return ''
  const city = placeKey(ctx.city || ''), area = placeKey(ctx.area || '')
  const parts = s.split(/\s*[،,]\s*/).map((p) => squash(p))
    .filter((p) => !UNIT_LAT.test(p) && !UNIT_AR.test(p))
    .map(tidyPart)
    .filter((p) => p && /[\p{L}]/u.test(p) && !BARE.test(p) && !COUNTRY.test(p))
  const seen = new Set<string>()
  const kept = parts.filter((p) => {
    const k = placeKey(p)
    if (!k || seen.has(k) || (city && k === city)) return false
    seen.add(k)
    return true
  })
  // The district is shown beside the address; keep it only when it is all there is.
  const withoutArea = kept.filter((p) => !area || placeKey(p) !== area)
  return (withoutArea.length ? withoutArea : kept).join('، ')
}

/**
 * The last word on an address: a part still in Latin letters once the model
 * has had its turn goes, when an Arabic part is left to show. The paid re-run
 * of 2026-12-01 kept «43 Nuija، 330 شارع روضة الخيل» for a barber: a word the
 * model could not write in Arabic, on an Arabic site.
 */
export function arabicPartsOnly(addr: string): string {
  const parts = squash(addr).split(/\s*[،,]\s*/).filter(Boolean)
  const ar = parts.filter((p) => hasAr(p))
  return ar.length && ar.length < parts.length ? ar.join('، ') : squash(addr)
}

/** «محافظة جدة» → «جدة»; "Riyadh Province" → "Riyadh". */
export function cleanCity(c: string | undefined): string {
  return squash(c || '')
    .replace(/^(?:محافظة|منطقة|مدينة|إمارة|امارة)\s+/, '')
    .replace(/\s+(?:Governorate|Province|Region|City)$/i, '')
}

// ── reviews ────────────────────────────────────────────────────────────────

export type ReviewIn = { name: string; rating: number; text: string; when?: string; at?: string }

/** Account handles read as nobody: "ldossary lolo", "abosalem", "user_123". */
export function isHandle(name: string): boolean {
  const n = squash(name)
  if (!n || hasAr(n)) return false
  if (/[\d_@]/.test(n)) return true
  // Words that each start with a capital are a person ("Hanan", "Ahmed M.").
  if (n.split(' ').every((w) => /^[A-Z][A-Za-z'’-]*\.?$/.test(w))) return false
  // No capital at all is a login, in one word or more: the paid re-run of
  // 2026-12-01 showed "ldossary lolo" as a person, because it has a space.
  if (!/[A-Z]/.test(n)) return true
  // One word that is not a name, or a dotted login ("Mohd.ali"): a handle.
  return !/\s/.test(n)
}

export const GOOGLE_REVIEWER = 'من تقييمات جوجل'

/**
 * The reviews worth showing, best first: no emoji-only or one-word review,
 * Arabic before English, then four or five stars, then the ones that say
 * something specific (a dish, a service, a person) at a readable length.
 * A handle is not shown as a person's name.
 */
export function rankReviews<T extends ReviewIn>(list: T[], max = 5): T[] {
  const words = (t: string) => squash(t).split(' ').filter((w) => /[\p{L}]{2,}/u.test(w)).length
  const arShare = (t: string) => {
    const a = (t.match(new RegExp(AR.source, 'g')) || []).length, l = (t.match(/[A-Za-z]/g) || []).length
    return a + l ? a / (a + l) : 0
  }
  // A testimonial is a four- or five-star review that says something.
  const usable = list
    .map((r) => ({ ...r, text: squash(r.text), name: squash(r.name) }))
    .filter((r) => r.text && r.rating >= 4 && words(r.text) >= 4 && r.text.length <= 700)
  const score = (r: T) => {
    const ar = arShare(r.text) >= 0.5 ? 100 : 0
    const stars = r.rating >= 5 ? 10 : 0
    const len = r.text.length
    const fit = len >= 40 && len <= 320 ? 20 : len < 40 ? 5 : 10
    const person = isHandle(r.name) ? 0 : 5
    return ar + stars + fit + person
  }
  return usable
    .sort((a, b) => score(b) - score(a))
    .slice(0, max)
    .map((r) => (isHandle(r.name) || !r.name ? { ...r, name: GOOGLE_REVIEWER } : r))
}

// ── the place ──────────────────────────────────────────────────────────────

export type GoogleRaw = {
  name: string
  address?: string
  city?: string
  area?: string
  /** addressComponents' administrative_area_level_1, for a city Google left out. */
  region?: string
  /** ISO 3166 code, e.g. "SA". */
  country?: string
}
export type GoogleTidy = { name: string; latin: string; address: string; city: string; area: string; country?: string }

const TIDY_PROMPT = `You tidy the address fields of ONE business, as Google Maps gave them, for its Arabic website. Some words came in Latin letters.

Return strict JSON: { "address": "", "city": "", "area": "" }
- Write each field in Arabic letters, the way people there write it: "Alolaya" is العليا, "Juffair" is الجفير, "street 9" is شارع 9, "Salmiya" is السالمية.
- address: the street and landmark only, at most 6 words. No flat, office, building or shop numbers, no city, no country.
- Keep any number exactly as given, in Western digits. Never add a place, a number or a word that is not in the input.
- A field that is empty in the input stays empty. A field already in Arabic stays as it is.`

/**
 * The deterministic tidy-up, then (only when a Latin place name is left) one
 * call to the fast model to write it in Arabic. The model's answer is kept
 * only when it is Arabic and adds no number of its own.
 */
export async function tidyGoogle(raw: GoogleRaw, opts: { ai?: AiClient | null; userId?: string | null } = {}): Promise<GoogleTidy> {
  const { name, latin } = splitName(raw.name)
  let city = cleanCity(raw.city) || cleanCity(raw.region)
  let area = squash(raw.area || '')
  if (placeKey(area) && placeKey(area) === placeKey(city)) area = ''
  let address = cleanAddress(raw.address, { city, area })
  if (!address) address = area

  const needs = [address, city, area].some((x) => x && hasLat(x))
  const key = aiKey()
  if (needs && (opts.ai || key)) {
    try {
      const ai = opts.ai || new AiClient({ apiKey: key })
      const res = await ai.chat.completions.create({
        model: AI_MODEL_FAST, max_tokens: 300, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: withBuildRules(TIDY_PROMPT) },
          { role: 'user', content: JSON.stringify({ name, address, city, area }) },
        ],
      })
      await logAiUsage({ operation: 'google-tidy', userId: opts.userId ?? null, model: AI_MODEL_FAST }, res.usage)
      const out = JSON.parse(res.choices?.[0]?.message?.content || '{}')
      const digits = (s: string) => (s.match(/\d+/g) || []).sort().join(',')
      const take = (was: string, got: unknown): string => {
        const g = squash(String(got ?? ''))
        if (!was || !hasLat(was)) return was
        if (!g || !hasAr(g) || hasLat(g) || g.length > 80) return was
        // A number the model made up (or dropped) means it did more than transliterate.
        return digits(g.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) === digits(was) ? g : was
      }
      address = take(address, out?.address)
      city = take(city, out?.city)
      area = take(area, out?.area)
    } catch (e) {
      console.error('[google-tidy]', e instanceof Error ? e.message : e)
    }
  }
  return { name, latin, address: arabicPartsOnly(address), city, area, country: raw.country || undefined }
}
