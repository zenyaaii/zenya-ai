import sharp from 'sharp'
import { AiClient } from '@/lib/ai-client'
import { AI_MODEL, AI_MODEL_FAST } from '@/lib/ai'
import { logAiUsage } from '@/lib/ai-usage'
import { BUILD_RULES, withBuildRules } from '@/lib/build-rules'
import { analyzeOne, mergeResults, parseJsonSafe, withTimeout, type Category, type Legibility } from '@/lib/menu-ocr'
import { cleanPhotos, contactSheet, applyVerdicts, choose, judgePrompt, hamming, type Judged, type Pic } from './photos'
import { instagramMenuHighlight, type RawPhoto } from './sources'
import { dishKey } from '@/lib/menu-match'
import { rolesFromJudged, calmPalette, type BrandRoles, type CalmPalette } from '@/lib/build/brand-colors'

/**
 * «نبحث عن قائمتك»: the wizard's menu step fills itself from the owner's own
 * pages, so he does not photograph a menu he already published.
 *
 * Where the menu is looked for, in Anas's order (2026-11-29), stopping at the
 * first that has it:
 *  1 Google, the owner's own photos: the photos he put on his Maps page
 *    («دار الشيباني»: 4 menu pages among 16). The photos his links gave us
 *    (Google's 10, his Instagram posts) are looked at on the same sheet.
 *  2 Instagram, the highlight he named for his menu («لبش»: "Menu", the whole
 *    menu on two pages). Fetched only when 1 found no menu.
 *  3 Nothing: the wizard asks him for photos of his menu, reads them, and he
 *    completes and corrects the rest.
 * Visitors' menu photos are never read («لبش»: the same menu shot 39 times,
 * $0.63 to read). At most MAX_MENU_PAGES photos are read, and the reading
 * stops when two photos in a row add no new dish.
 *
 *  look  every photo on one numbered contact sheet, with the visitor's and the
 *        photographer's eye (judgePrompt): which are a menu, which are dishes,
 *        which break the photo rules (women, faces, tattoos, 3D, posters), and
 *        which ones the site should show where.
 *  read  each menu photo at full size, a wide or very tall one in two
 *        overlapping halves. The reader says how sure it is; nothing fills
 *        until the owner confirms the pages (Anas, 2026-11-14).
 *  text  no menu photo anywhere, but his captions carry a priced list.
 *  dress dishes recognised in clean, appetising photos, for the menu item of
 *        the same name.
 *
 * Nothing is invented: what is not printed stays empty for the owner.
 */

export type MenuPage = {
  url: string
  /** Read in full: every name and price on it, for certain. */
  clear: boolean
  /** Why it is not clear, in Arabic, for the owner. */
  why?: string
  /** When it was published (YYYY-MM-DD), so an old menu can be told from the current one. */
  date?: string
  categories: Category[]
}

export type MenuSource = 'google-owner' | 'photos' | 'instagram-highlight' | 'captions' | 'none'

export type FoundMenu = {
  /** The menu photos found, best first, each already read. The owner confirms before anything fills. */
  pages: MenuPage[]
  /** Where the pages (or the caption list) came from, for the owner's message. */
  source: MenuSource
  /** A priced list in the Instagram captions, when no menu photo was found. */
  captions: Category[]
  /** Clean dish photos the visitor's eye recognised, to sit beside the menu item of that name. */
  dishes: { url: string; dish: string }[]
  /** Every photo looked at, with the verdict: the wizard drops the rejected ones from its picks. */
  photos: { url: string; ok: boolean; kind: string; why?: string; text?: boolean }[]
  /**
   * The business's own colours, read from what the judge sorted: its menu
   * pages first, then its designed posts and profile picture, its logo, its
   * room (lib/build/brand-colors). Null when none has a colour of its own.
   */
  brand?: { roles: BrandRoles; calm: CalmPalette } | null
  /** The picture for the home page's big photo, when one is good enough. */
  hero?: string
  /** The picture for «من نحن»: inside the place, or hands at work. Never stock. */
  story?: string
  /** The gallery, best and most varied first (up to 8). */
  gallery: string[]
  /** The owner's own Google photos copied to our storage for the site (the wizard offers them with the rest). */
  added: string[]
}

/** At most this many menu photos are read for one place (Anas, 2026-11-29: «لو بيكلف ... لا تسويش»). */
export const MAX_MENU_PAGES = 6
/** Read two at a time: quick, and two photos in a row that add nothing end the reading. */
const READ_AT_ONCE = 2
const WIDE = 1.2
const TALL = 1.7
const SHEET_MAX = 30
const GOOGLE_IMAGE = /^https:\/\/[a-z0-9.-]*(googleusercontent|ggpht|gstatic)\.com\//i

async function fetchImage(url: string): Promise<Buffer | null> {
  try {
    const r = await withTimeout(fetch(url, { cache: 'no-store' }), 12_000, 'menu_photo')
    if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return null
    const b = Buffer.from(await r.arrayBuffer())
    return b.length > 2000 ? b : null
  } catch { return null }
}

/**
 * A wide menu in two overlapping halves (right first), a very tall one in two
 * overlapping halves (top first), so the text reaches the reader at a size it
 * can read.
 */
async function parts(j: Pic): Promise<string[]> {
  const url = (b: Buffer) => `data:image/jpeg;base64,${b.toString('base64')}`
  if (j.w > j.h * WIDE) {
    const half = Math.round(j.w * 0.56)
    const [a, b] = await Promise.all([
      sharp(j.jpeg).extract({ left: j.w - half, top: 0, width: half, height: j.h }).jpeg({ quality: 88 }).toBuffer(),
      sharp(j.jpeg).extract({ left: 0, top: 0, width: half, height: j.h }).jpeg({ quality: 88 }).toBuffer(),
    ])
    return [url(a), url(b)]
  }
  if (j.h > j.w * TALL) {
    const half = Math.round(j.h * 0.56)
    const [a, b] = await Promise.all([
      sharp(j.jpeg).extract({ left: 0, top: 0, width: j.w, height: half }).jpeg({ quality: 88 }).toBuffer(),
      sharp(j.jpeg).extract({ left: 0, top: j.h - half, width: j.w, height: half }).jpeg({ quality: 88 }).toBuffer(),
    ])
    return [url(a), url(b)]
  }
  return [url(j.jpeg)]
}

/** Runs fn over items, at most n at a time, keeping the order. */
async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) }
  }))
  return out
}

const CAPTION_PROMPT = withBuildRules(`You are given the captions a restaurant posted on its own Instagram. Some may list dishes with prices.
Extract ONLY dishes that appear with an explicit price in the captions. Never invent a dish, a price or a description; keep names exactly as written, in their language. Prices with Western digits, currency as written.
Group under the section names the captions use; otherwise one section named "القائمة".
If fewer than three priced dishes are written, return an empty categories array.
Return strict JSON: { "categories": [ { "name": "", "description": "", "items": [ { "name": "", "price": "", "description": "", "badge": "" } ] } ] }`)

const priced = (t: string) => (t.match(/\d{1,4}(?:[.,]\d{1,2})?\s*(?:ج\.?م|جنيه|ر\.?س|ريال|د\.?إ|درهم|د\.?ك|دينار|ل\.?ل|ليرة|\$|€|£|EGP|SAR|AED|KWD|JOD|QAR|BHD|OMR|LBP|USD)/gi) || []).length

const AR_LETTER = /[؀-ۿ]/g
const LAT_LETTER = /[A-Za-z]/g
/** Share of a page's dish names written in Arabic letters. */
function arabicShare(cats: Category[]): number {
  const t = cats.flatMap((c) => c.items.map((i) => i.name)).join(' ')
  const a = (t.match(AR_LETTER) || []).length, l = (t.match(LAT_LETTER) || []).length
  return a + l ? a / (a + l) : 0
}

/**
 * The same menu printed twice, once in Arabic and once in English («لبش»'s
 * highlight): keep the Arabic pages. English pages stay when they hold more
 * than the Arabic ones do, or when there is no Arabic page at all: then the
 * English is the owner's own menu (Anas, 2026-11-29: English is fine when the
 * owner wants it).
 */
export function dropTranslations(pages: MenuPage[]): MenuPage[] {
  const n = (p: MenuPage) => p.categories.reduce((k, c) => k + c.items.length, 0)
  const ar = pages.filter((p) => arabicShare(p.categories) >= 0.5)
  const en = pages.filter((p) => arabicShare(p.categories) < 0.5)
  if (!ar.length || !en.length) return pages
  const arItems = ar.reduce((k, p) => k + n(p), 0), enItems = en.reduce((k, p) => k + n(p), 0)
  return arItems >= enItems * 0.7 ? ar : pages
}

/** Read menu photos in order, two at a time, until MAX_MENU_PAGES or two photos in a row add no new dish. */
async function readPages(ai: AiClient, list: { pic: Pic; date?: string }[], cuisine: string | undefined, userId: string | null): Promise<MenuPage[]> {
  const pages: MenuPage[] = []
  const seen = new Set<string>()
  const todo = list.slice(0, MAX_MENU_PAGES)
  for (let i = 0; i < todo.length; i += READ_AT_ONCE) {
    const batch = todo.slice(i, i + READ_AT_ONCE)
    const read = await Promise.all(batch.map(async ({ pic, date }): Promise<MenuPage | null> => {
      const ps = await parts(pic)
      const reads = await Promise.all(ps.map((p) => analyzeOne(ai, p, cuisine, userId, { judge: true, half: ps.length > 1 })))
      const categories = mergeResults(reads.map((r) => r.categories))
      const items = categories.flatMap((c) => c.items)
      const withPrice = items.filter((x) => /\d/.test(x.price)).length
      const legs = reads.map((r) => r.legibility as Legibility | undefined)
      // A cover, a poster or an unreadable photo is not shown as the menu at all.
      if (!items.length || (legs.every((l) => l === 'poor') && items.length < 3)) return null
      const why = reads.some((r) => !r.ok) ? 'لم نقرأها كلها'
        : legs.some((l) => l !== 'full') ? 'بعض الأسماء أو الأسعار غير واضحة أو مقطوعة'
        : withPrice < Math.ceil(items.length * 0.6) ? 'أسعارها غير واضحة'
        : undefined
      return { url: pic.url, clear: !why, why, categories, date }
    }))
    let fresh = 0
    for (const pg of read) {
      if (!pg) continue
      pages.push(pg)
      for (const it of pg.categories.flatMap((c) => c.items)) {
        const k = dishKey(it.name)
        if (k && !seen.has(k)) { seen.add(k); fresh++ }
      }
    }
    // Two photos that add no dish we did not have: the rest is the same menu again.
    if (pages.length && !fresh) break
  }
  return dropTranslations(pages)
}

export type MenuRead = {
  pages: MenuPage[]
  source: MenuSource
  /** A priced list in the Instagram captions, when no menu photo was found. */
  captions: Category[]
}

/**
 * The menu, from photos already looked at, in Anas's order: the owner's own
 * menu pages on Google (newest first), then a menu photo among his links'
 * photos, then the highlight he named for his menu on Instagram, then a
 * priced list in his captions. Nothing found: the caller asks the owner for
 * photos of his menu. Shared by the wizard (findMenu) and the lead build,
 * which has already judged its photos and should not pay for a second look.
 */
export async function readMenu(
  ai: AiClient,
  judged: Judged[],
  opts: {
    /** When each of the owner's Google photos was put up (YYYY-MM-DD), by photo id. */
    dates?: Map<string, string | undefined>
    /** His Instagram account (a handle or a profile URL): its menu highlight is read when Google has no menu. */
    instagram?: string
    captions?: string[]
    cuisine?: string
    userId: string | null
    /** Copies a photo to our storage. Instagram's addresses expire within hours: the wizard shows our copy. */
    keep?: (p: Pic) => Promise<string | null>
  },
): Promise<MenuRead> {
  const date = (j: Judged) => opts.dates?.get(j.id) || ''
  const isMenu = (j: Judged) => j.v.kind === 'menu' && !j.v.cgi && !j.v.tattoo && j.v.people !== 'women' && j.v.people !== 'faces'
  const menus = [
    ...judged.filter((j) => j.owner && isMenu(j)).sort((a, b) => date(b).localeCompare(date(a)) || b.v.quality - a.v.quality),
    // Then a menu among his own posts (Instagram, Facebook). Never a visitor's
    // photo on Google: the menu is the owner's own or none (Anas, 2026-12-01).
    ...judged.filter((j) => !j.owner && (j.src === 'instagram' || j.src === 'facebook') && isMenu(j)).sort((a, b) => b.v.quality - a.v.quality),
  ].filter((j, i, all) => all.findIndex((x) => hamming(x.hash, j.hash) <= 8) === i)
  let pages = await readPages(ai, menus.map((pic) => ({ pic, date: date(pic) || undefined })), opts.cuisine, opts.userId)
  let source: MenuSource = !pages.length ? 'none'
    : pages.some((p) => menus.find((m) => m.url === p.url)?.owner) ? 'google-owner' : 'photos'

  // Then his Instagram highlight, only now: it costs a little, and Google may already have had it.
  if (!pages.length && opts.instagram) {
    const frames = await instagramMenuHighlight(opts.instagram, MAX_MENU_PAGES).catch(() => [])
    const raw = (await pool(frames, 4, async (f) => {
      const buf = await fetchImage(f.url)
      return buf ? { id: `h${f.url.length}${f.url.slice(-8).replace(/[^A-Za-z0-9]/g, '')}`, src: 'instagram' as RawPhoto['src'], url: f.url, buf } : null
    })).filter(Boolean) as RawPhoto[]
    const hl = await cleanPhotos(raw, MAX_MENU_PAGES)
    pages = await readPages(ai, hl.map((pic) => ({ pic, date: frames.find((f) => f.url === pic.url)?.date })), opts.cuisine, opts.userId)
    if (pages.length) {
      source = 'instagram-highlight'
      const keep = opts.keep
      if (keep) pages = await Promise.all(pages.map(async (pg) => {
        const pic = hl.find((x) => x.url === pg.url)
        const u = pic ? await keep(pic).catch(() => null) : null
        return u ? { ...pg, url: u } : pg
      }))
    }
  }

  // No menu photo at all: the captions, when they carry prices.
  let categories: Category[] = []
  const captions = (opts.captions || []).map((c) => String(c || '').trim()).filter(Boolean).slice(0, 12)
  if (!pages.length && captions.length && priced(captions.join('\n')) >= 3) {
    const res = await withTimeout(ai.chat.completions.create({
      model: AI_MODEL_FAST, max_tokens: 3000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: CAPTION_PROMPT }, { role: 'user', content: captions.map((c, i) => `#${i + 1}\n${c.slice(0, 1200)}`).join('\n\n') }],
    }), 40_000, 'menu_captions').catch(() => null)
    if (res) {
      await logAiUsage({ operation: 'menu-find-captions', userId: opts.userId, model: AI_MODEL_FAST }, res.usage)
      try {
        const got = mergeResults([((parseJsonSafe(res.choices?.[0]?.message?.content || '{}')?.categories) || [])
          .map((c: any) => ({ name: String(c?.name || '').slice(0, 40), description: '', items: (Array.isArray(c?.items) ? c.items : [])
            .map((i: any) => ({ name: String(i?.name || '').trim().slice(0, 80), price: String(i?.price || '').trim().slice(0, 30), description: String(i?.description || '').trim().slice(0, 220), badge: '' }))
            .filter((i: any) => i.name && /\d/.test(i.price)) }))
          .filter((c: Category) => c.name && c.items.length)])
        // A priced dish must appear in the captions as written: nothing the reader made up.
        const all = dishKey(captions.join(' '))
        categories = got.map((c) => ({ ...c, items: c.items.filter((i) => all.includes(dishKey(i.name))) })).filter((c) => c.items.length)
        if (categories.reduce((n, c) => n + c.items.length, 0) < 3) categories = []
      } catch { categories = [] }
    }
    if (categories.length) source = 'captions'
  }
  return { pages, source, captions: categories }
}

export async function findMenu(
  ai: AiClient,
  opts: {
    /** Photos already in our storage: Google's 10 and the Instagram posts. */
    photos: string[]
    /** The owner's own photos on Google (googleOwnerPhotos), newest first. */
    owner?: { url: string; date?: string }[]
    /** His Instagram account: its menu highlight is read when Google has no menu. */
    instagram?: string
    captions?: string[]
    cuisine?: string
    userId: string | null
    /** Copies a photo to our storage, for the site. Without it the owner's Google photos are judged and read, never shown. */
    keep?: (p: Pic) => Promise<string | null>
    /** His Instagram profile picture, in our storage: read for his colours. */
    logo?: string
  }
): Promise<FoundMenu> {
  // 1 — fetch and look, all on one sheet: the owner's own Google photos first,
  // then what the links gave us.
  const owned = (opts.owner || []).slice(0, 16)
  const dates = new Map(owned.map((x, i) => [`o${i + 1}`, x.date]))
  const [ownerRaw, linkRaw] = await Promise.all([
    pool(owned, 6, async (x, i) => {
      const buf = await fetchImage(x.url)
      return buf ? { id: `o${i + 1}`, src: 'google' as RawPhoto['src'], url: x.url, buf, owner: true } : null
    }),
    Promise.all(opts.photos.slice(0, 22).map(async (url, i) => {
      const buf = await fetchImage(url)
      // A picture from his old website (/api/site/read) is his own, like the photos he put on Google himself.
      return buf ? { id: `u${i}`, src: (/\/instagram\//.test(url) ? 'instagram' : 'google') as RawPhoto['src'], url, buf, ...(/\/site\//.test(url) ? { owner: true } : {}) } : null
    })),
  ])
  const [ownerPics, linkPics] = await Promise.all([
    cleanPhotos(ownerRaw.filter(Boolean) as RawPhoto[], 16),
    cleanPhotos(linkRaw.filter(Boolean) as RawPhoto[], 22),
  ])
  // A photo that is both his and among the links' (Google's 10 often are his)
  // is one photo: his mark, and the address of the copy the wizard already has,
  // so the owner never sees the same photo twice.
  const twin = (o: Pic) => linkPics.find((l) => hamming(l.hash, o.hash) <= 6)
  const pics: Pic[] = [
    ...ownerPics.map((o) => { const l = twin(o); return l ? { ...o, url: l.url, src: l.src } : o }),
    ...linkPics.filter((l) => !ownerPics.some((o) => hamming(o.hash, l.hash) <= 6)),
  ].slice(0, SHEET_MAX)
  let verdict: any = {}
  if (pics.length) {
    const sheet = await contactSheet(pics)
    const res = await withTimeout(ai.chat.completions.create({
      model: AI_MODEL, max_tokens: 4000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: BUILD_RULES }, { role: 'user', content: [
        { type: 'text', text: judgePrompt('restaurant') },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${sheet.toString('base64')}`, detail: 'high' } },
      ] }],
    }), 60_000, 'menu_judge').catch(() => null)
    if (res) {
      await logAiUsage({ operation: 'menu-find-photos', userId: opts.userId, model: AI_MODEL }, res.usage)
      try { verdict = parseJsonSafe(res.choices?.[0]?.message?.content || '{}') } catch { verdict = {} }
    }
  }
  const judged = applyVerdicts(pics, verdict)
  const picks = choose(judged, Number(verdict?.hero) || 0, Number(verdict?.story) || 0, Array.isArray(verdict?.gallery) ? verdict.gallery.map(Number) : [])

  // 2 — the menu, in Anas's order.
  const menu = await readMenu(ai, judged, { dates, instagram: opts.instagram, captions: opts.captions, cuisine: opts.cuisine, userId: opts.userId, keep: opts.keep })

  // 3 — the site's photos. The owner's own Google photos are copied to our
  // storage only when the site will show them (a site never points at Google).
  const shown = new Map<string, string>()
  const urlOf = async (j?: Judged): Promise<string | undefined> => {
    if (!j) return undefined
    // Already ours (a link photo, or the owner's photo that was also among them): shown as it is.
    if (!j.owner || !GOOGLE_IMAGE.test(j.url)) return j.url
    if (shown.has(j.id)) return shown.get(j.id)
    const u = opts.keep ? await opts.keep(j).catch(() => null) : null
    if (u) shown.set(j.id, u)
    return u || undefined
  }
  const dishPicks = judged.filter((j) => j.ok && (j.v.kind === 'food' || j.v.kind === 'drink') && j.v.dish && j.v.quality >= 6 && j.v.appetite >= 6)
    .sort((a, b) => b.v.appetite - a.v.appetite).slice(0, 8)
  const [hero, story, gallery, dishes] = await Promise.all([
    urlOf(picks.hero),
    urlOf(picks.story),
    Promise.all(picks.gallery.map(urlOf)).then((xs) => xs.filter((x): x is string => !!x)),
    Promise.all(dishPicks.map(async (j) => ({ url: await urlOf(j), dish: j.v.dish }))).then((xs) => xs.filter((x): x is { url: string; dish: string } => !!x.url)),
  ])

  // 4 — his colours, from what was just looked at: no new call, no cost.
  // The pages of an Instagram highlight were never on the sheet: their
  // copies are fetched back; so is his profile picture.
  const back = async (urls: string[]) => (await Promise.all(urls.map((u) => fetchImage(u)))).filter((b): b is Buffer => !!b)
  const brand = await withTimeout((async () => {
    const roles = await rolesFromJudged(judged, {
      menu: menu.source === 'instagram-highlight' ? await back(menu.pages.slice(0, 4).map((p) => p.url)) : [],
      logo: opts.logo ? await back([opts.logo]) : [],
    }, Array.isArray(verdict?.identity) ? verdict.identity.filter((x: unknown) => typeof x === 'string') : [])
    return roles ? { roles, calm: calmPalette(roles) } : null
  })(), 20_000, 'brand_colours').catch(() => null)

  return {
    ...menu,
    dishes,
    brand,
    // The verdict on every photo the wizard already has (his Google-only photos it never had).
    photos: judged.filter((j) => !GOOGLE_IMAGE.test(j.url)).map((j) => ({ url: j.url, ok: j.ok, kind: j.v.kind, why: j.why, text: j.v.text || undefined })),
    hero,
    story,
    gallery,
    added: Array.from(new Set(shown.values())),
  }
}

const TIDY_PROMPT = `You are given ONE restaurant's menu, read off several overlapping photos of its printed menu (some may be older versions). The same section or dish therefore appears several times: in another language ("Hummus" vs "حمص"), in both ("Hummus / حمص"), in other capitals, another spelling, or with a small typo. Sections (s-ids) and dishes (i-ids) are listed newest photo first.

Group the duplicates. Do NOT rewrite the menu; only say which ids are the same thing:
- "sections": every group of s-ids that are the same section, with the name to show: the Arabic name if one of them is Arabic, else one of their names as written. Include every s-id exactly once (a section with no duplicate is a group of one).
- "dishes": only groups of 2+ i-ids that are the SAME dish (same food, same size/kind), with the name to show: the Arabic name if one of them has Arabic, else one of their names as written. Different dishes that look alike ("Chicken" under Pizza and "Chicken" under Fatayer) are NOT the same dish.
- If there are more than 12 section groups, put the smallest related ones together (leftover "Menu"/"القائمة" sections into the section their dishes belong to) so there are at most 12.

Return strict JSON only: { "sections": [ { "name": "", "ids": ["s1"] } ], "dishes": [ { "name": "", "ids": ["i1", "i7"] } ] }`

/**
 * One clean menu from the pages the owner kept: the same dish read off three
 * photos in two languages becomes one dish, at the newest price. The model
 * only GROUPS what was read (ids in, ids out); the menu is rebuilt here, so a
 * dish can never be dropped, invented or re-priced by the tidy-up.
 */
export async function tidyMenu(ai: AiClient, cats: Category[], userId: string | null): Promise<Category[]> {
  type Row = { id: string; sec: string; item: Category['items'][number] }
  const secs = cats.map((c, i) => ({ id: `s${i + 1}`, name: c.name, description: c.description }))
  const rows: Row[] = cats.flatMap((c, i) => c.items.map((item) => ({ id: '', sec: `s${i + 1}`, item })))
  rows.forEach((r, i) => { r.id = `i${i + 1}` })
  const input = cats.map((c, ci) => `${secs[ci].id} ${c.name}\n` + rows.filter((r) => r.sec === secs[ci].id).map((r) => `  ${r.id} ${r.item.name} | ${r.item.price}`).join('\n')).join('\n')
  const res = await withTimeout(ai.chat.completions.create({
    model: AI_MODEL, max_tokens: 12000, response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: withBuildRules(TIDY_PROMPT) }, { role: 'user', content: input.slice(0, 80_000) }],
  }), 150_000, 'menu_tidy')
  await logAiUsage({ operation: 'menu-tidy', userId, model: AI_MODEL }, res.usage)
  const ai_ = parseJsonSafe(res.choices?.[0]?.message?.content || '{}')

  // Sections: each s-id to its group's name (an id the model skipped keeps its own).
  const secName = new Map<string, string>()
  for (const g of Array.isArray(ai_?.sections) ? ai_.sections : []) {
    const ids: string[] = (Array.isArray(g?.ids) ? g.ids : []).map(String).filter((x: string) => secs.some((s) => s.id === x))
    const name = String(g?.name || '').trim().slice(0, 40)
    // The name shown must be one of the group's own names, or at least Arabic text the model chose among them.
    const own = ids.map((x) => secs.find((s) => s.id === x)!.name)
    let pick = own.find((n) => n === name) || (name.length >= 2 ? name : own[0])
    // "MEZZE - COLD / مقبلات باردة" → the Arabic half.
    if (/[\u0600-\u06FF]/.test(pick) && /[A-Za-z]/.test(pick) && /[/|]/.test(pick)) pick = pick.split(/[/|]/).map((x) => x.trim()).find((x) => /[\u0600-\u06FF]/.test(x)) || pick
    for (const x of ids) if (!secName.has(x)) secName.set(x, pick)
  }
  // Dishes: each i-id to its group (first member = newest = the one kept).
  const groupOf = new Map<string, { name: string; ids: string[] }>()
  for (const g of Array.isArray(ai_?.dishes) ? ai_.dishes : []) {
    const ids: string[] = (Array.isArray(g?.ids) ? g.ids : []).map(String).filter((x: string) => rows.some((r) => r.id === x) && !groupOf.has(x))
    if (ids.length < 2) continue
    const members = ids.map((x) => rows.find((r) => r.id === x)!)
    const name = String(g?.name || '').trim()
    // Only a name one of them carries (or a part of it, e.g. the Arabic half of "Hummus / حمص").
    const shown = members.map((m) => m.item.name).find((n) => n === name)
      || (members.some((m) => m.item.name.includes(name) && name.length >= 2) ? name : members[0].item.name)
    const grp = { name: shown.slice(0, 80), ids: [...ids].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) }
    for (const x of ids) groupOf.set(x, grp)
  }

  const out = new Map<string, { name: string; description: string; items: Category['items'] }>()
  const done = new Set<string>()
  for (const r of rows) {
    if (done.has(r.id)) continue
    const grp = groupOf.get(r.id)
    const members = grp ? grp.ids.map((x) => rows.find((y) => y.id === x)!) : [r]
    members.forEach((m) => done.add(m.id))
    const first = members[0]
    const sec = secName.get(first.sec) || secs.find((s) => s.id === first.sec)!.name
    const entry = out.get(sec) || { name: sec, description: secs.find((s) => s.id === first.sec)!.description, items: [] }
    out.set(sec, entry)
    entry.items.push({
      name: grp ? grp.name : first.item.name,
      price: members.find((m) => m.item.price)?.item.price || '',
      description: members.find((m) => m.item.description)?.item.description || '',
      badge: members.find((m) => m.item.badge)?.item.badge || '',
    })
  }
  // A last pass for exact repeats the grouping left.
  const merged = mergeAll(Array.from(out.values()))
  return merged.length ? merged : cats
}

/** mergeResults without its 12-section cap: the owner sees everything, and the step tells him if it is too long. */
function mergeAll(cats: Category[]): Category[] {
  const by = new Map<string, Category>()
  for (const c of cats) {
    const k = dishKey(c.name) || c.name
    const e = by.get(k) || { name: c.name, description: c.description, items: [] }
    by.set(k, e)
    for (const i of c.items) if (!e.items.some((x) => dishKey(x.name) === dishKey(i.name) && dishKey(i.name))) e.items.push(i)
  }
  return Array.from(by.values())
}
