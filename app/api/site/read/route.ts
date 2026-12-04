import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'
import { createHash } from 'crypto'
import { serviceClient } from '@/lib/handover'
import { createClient } from '@/utils/supabase/server'
import { aiKey } from '@/lib/ai-client'
import { AI_MODEL, AI_MODEL_FAST } from '@/lib/ai'
import { anthropicOutage, noteDown, noteUp } from '@/lib/service-health'
import { assertPublicHttpUrl } from '@/lib/ssrf'
import { readOldSite, siteUrl } from '@/lib/site-reader'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 150

/**
 * POST /api/site/read — the owner's old website, for «روابطك أولًا».
 *
 * Body: { url, kind: 'restaurant' | 'services', demo? }. We read the site
 * (lib/site-reader), and one model call turns it into the wizard's answers:
 * name, contact, hours, «من نحن» in his words, delivery links, and the menu or
 * price list when the site writes it out (text or a PDF it links to). Its
 * pictures are sorted in the same call; dishes, the place and his work are
 * copied to our storage and offered in the photos step, and a picture of a
 * menu page goes to the menu step to be read there. Pictures of people are
 * left out (photo rule).
 *
 * The old site is the owner's own source (Anas, 2026-12-01), so its menu and
 * photos may be used. Nothing is placed on the new site without him: the
 * wizard shows every finding and the menu is filled only after «نعم».
 *
 * About $0.05–0.10 a site: one Sonnet read, plus ≈$0.01 of Apify when the
 * site is drawn by script. Signed in, or the public try page (throttled).
 */

const MAX_PER_HOUR = 6
const DEMO_PER_HOUR = 2
const hits = new Map<string, number[]>()
function throttled(who: string, max: number) {
  const now = Date.now()
  const recent = (hits.get(who) || []).filter((t) => now - t < 3_600_000)
  if (recent.length >= max) { hits.set(who, recent); return true }
  recent.push(now); hits.set(who, recent); return false
}

const UA = 'Mozilla/5.0 (compatible; BeynounReader/1.0; +https://beynoun.com)'

type Pic = { src: string; buf: Buffer; thumb: string; w: number; h: number }
async function fetchPic(u: string): Promise<Pic | null> {
  try {
    await assertPublicHttpUrl(u)
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
    if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return null
    const raw = Buffer.from(await r.arrayBuffer())
    if (raw.length > 15_000_000) return null
    const base = sharp(raw).rotate()
    const meta = await base.metadata()
    if ((meta.width || 0) < 400 || (meta.height || 0) < 300) return null
    const buf = await base.clone().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 84 }).toBuffer()
    const thumb = (await base.clone().resize({ width: 360, height: 360, fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 70 }).toBuffer()).toString('base64')
    return { src: u, buf, thumb, w: meta.width || 0, h: meta.height || 0 }
  } catch { return null }
}

/** Into theme-uploads, so the new site keeps them when the old one goes. */
async function store(p: Pic, dir: string): Promise<string> {
  const name = `${createHash('sha1').update(p.src).digest('hex').slice(0, 16)}.jpg`
  try {
    const sb = serviceClient().storage.from('theme-uploads')
    const { error } = await sb.upload(`${dir}/${name}`, p.buf, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' })
    if (!error) return sb.getPublicUrl(`${dir}/${name}`).data.publicUrl
  } catch { /* fall through */ }
  // No storage on a local dev server (no service key): keep the file under public/ so the flow can be tried.
  if (process.env.NODE_ENV === 'development') {
    try {
      const { mkdir, writeFile } = await import('fs/promises')
      await mkdir(`${process.cwd()}/public/_dev-uploads`, { recursive: true })
      await writeFile(`${process.cwd()}/public/_dev-uploads/${name}`, p.buf)
      return `/_dev-uploads/${name}`
    } catch { /* fall through */ }
  }
  return ''
}

const PROMPT = (kind: string) => `You read a small business's OWN old website (a ${kind === 'restaurant' ? 'restaurant, café or sweets shop' : 'local service business'}) and fill a website builder's questions for its new site.

Rules:
- Use ONLY what the material says. Missing → empty string or empty list. Never invent prices, dishes, years, people, places or reviews.
- Write values in clear Modern Standard Arabic. Where the site has the same thing in Arabic and English, take the Arabic. Keep a name exactly as the business writes it. name: the business's own name only (no slogan, no city); when the site gives it in Arabic and Latin letters («ALBAIK | البيك»), the Arabic form alone.
- menu: ${kind === 'restaurant' ? 'the menu' : 'the price list of services'}, ONLY when the material writes it out (page text, the site\'s structured data, or the attached PDF). Sections in the order given, each item with its name, price exactly as written (digits and decimals, no currency word; keep «من» before it when the site says «من 35»), and a short description when given. At most 12 sections and 40 items per section. A menu that only appears inside a picture is NOT read here: mark that picture "menu" instead.
- currency: the currency the prices are in, as an ISO code (SAR, AED, KWD, EGP, QAR, BHD, OMR, JOD, USD…) when the site shows it, else empty.
- about: 1–3 short sentences on who they are, from the site's own «about» words only.
- hours: the opening hours as the site writes them, one short line; empty if not stated.
- order_links: delivery or ordering pages the site links to (its own ordering page, HungerStation, Jahez, Talabat, Careem, Keeta, Deliveroo, Zomato…), with an Arabic label.
- pictures: one word for each numbered PICTURE: "food" (a dish or drink), "menu" (a page of the menu or a price list, readable), "place" (inside or outside the shop), "work" (their product or finished work, no person's face), "people" (any person, face or body), "logo", "text" (a banner, offer, poster or graphic mostly of words), or "other" (icons, maps, stock-looking decorations, duplicates of an earlier picture).
- hero: the number of the best wide, sharp "food", "place" or "work" picture for the top of the new site, with no words written on it, or -1.

Answer with one JSON object:
{"name":"","about":"","since":"","contact":{"phone":"","whatsapp":"","email":"","address":""},"hours":"","order_links":[{"label":"","url":""}],
"menu":[{"name":"","items":[{"name":"","price":"","description":""}]}],"currency":"","pictures":["food"],"hero":-1,
"found":"what you used, in Arabic, one short line"}`

export async function POST(req: NextRequest) {
  let body: { url?: unknown; kind?: unknown; demo?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }
  const { data: { user } } = await createClient().auth.getUser().catch(() => ({ data: { user: null } }))
  const demo = !user && body.demo === true
  if (!user && !demo) return NextResponse.json({ error: 'sign_in' }, { status: 401 })
  if (!aiKey()) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  const start = await siteUrl(body.url)
  if (!start) return NextResponse.json({ error: 'bad_url' }, { status: 400 })
  const kind = body.kind === 'restaurant' ? 'restaurant' : 'services'
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  if (throttled(user ? user.id : 'demo:' + ip, demo ? DEMO_PER_HOUR : MAX_PER_HOUR)) return NextResponse.json({ error: 'too_many' }, { status: 429 })

  const site = await readOldSite(start)
  if (!site) return NextResponse.json({ error: 'site_unreachable' }, { status: 422 })

  // Pictures: fetched while nothing else waits on them; the largest first.
  const pics = (await Promise.all(site.images.slice(0, 32).map((m) => fetchPic(m.url)))).filter((p): p is Pic => !!p).slice(0, 24)
  // A menu PDF is read whole by the model; the first PDF whose name says menu, else the first.
  const pdf = site.pdfs.find((p) => /menu|منيو|قائم|food|coffee|drink|dessert|مشروب|حلويات/i.test(decodeURIComponent(p))) || site.pdfs[0]

  const parts: Anthropic.ContentBlockParam[] = []
  if (pdf) parts.push({ type: 'document', source: { type: 'url', url: pdf }, title: 'PDF from the site' })
  pics.forEach((p, i) => {
    parts.push({ type: 'text', text: `PICTURE ${i}:` })
    parts.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.thumb } })
  })
  parts.push({
    type: 'text',
    text: [
      `WEBSITE ${site.url}`,
      ...site.pages.map((p) => `PAGE ${p.url}\nTITLE: ${p.title}\n${p.text}`),
      site.facts.length ? `STRUCTURED DATA THE SITE STATES:\n${site.facts.join('\n').slice(0, 12000)}` : '',
      site.phones.length ? `PHONE LINKS: ${site.phones.join(', ')}` : '',
      site.emails.length ? `EMAIL LINKS: ${site.emails.join(', ')}` : '',
      PROMPT(kind),
    ].filter(Boolean).join('\n\n').slice(0, 90000),
  })

  const client = new Anthropic({ apiKey: aiKey(), maxRetries: 1, timeout: 110_000 })
  let out: Record<string, any> = {}
  try {
    const res = await client.messages.create({ model: AI_MODEL, max_tokens: 12000, messages: [{ role: 'user', content: parts }] })
    void noteUp('anthropic')
    const t = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('')
    out = await parseOrMend(client, t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))
    console.log('[site/read]', site.host, 'pages', site.pages.length, 'pics', pics.length, 'pdf', !!pdf, 'rendered', site.rendered, 'tokens', res.usage.input_tokens, res.usage.output_tokens)
  } catch (e) {
    const o = anthropicOutage(e)
    if (o) { await noteDown(o); return NextResponse.json({ error: 'ai_unavailable' }, { status: 503 }) }
    console.error('[site/read]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'read_failed' }, { status: 502 })
  }

  const kinds: string[] = Array.isArray(out.pictures) ? out.pictures.map(String) : []
  const keep = (i: number) => ['food', 'place', 'work'].includes(kinds[i])
  const dir = `${user ? 'owners/' + user.id : 'demo'}/site/${site.host.replace(/[^A-Za-z0-9.-]/g, '')}`
  const urls = await Promise.all(pics.map((p, i) => (keep(i) || kinds[i] === 'menu' ? store(p, dir) : Promise.resolve(''))))
  const heroAt = typeof out.hero === 'number' && keep(out.hero) ? out.hero : -1

  const str = (v: unknown, n = 400) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const menu = (Array.isArray(out.menu) ? out.menu : []).slice(0, 12).map((c: any) => ({
    name: str(c?.name, 80),
    items: (Array.isArray(c?.items) ? c.items : []).slice(0, 40).map((it: any) => ({ name: str(it?.name, 120), price: str(it?.price, 20), description: str(it?.description, 240) })).filter((it: any) => it.name),
  })).filter((c: any) => c.name && c.items.length)
  const links = (Array.isArray(out.order_links) ? out.order_links : []).filter((l: any) => typeof l?.url === 'string' && /^https?:\/\//.test(l.url)).slice(0, 4).map((l: any) => ({ label: str(l.label, 40) || 'اطلب الآن', url: l.url.slice(0, 500) }))

  return NextResponse.json({
    url: site.url,
    host: site.host,
    pages: site.pages.length,
    moved_to: site.moved_to,
    rendered: site.rendered,
    name: str(out.name, 80),
    about: str(out.about, 600),
    since: str(out.since, 8),
    contact: { phone: str(out.contact?.phone, 40) || site.phones[0] || '', whatsapp: str(out.contact?.whatsapp, 40), email: str(out.contact?.email, 120) || site.emails[0] || '', address: str(out.contact?.address, 200) },
    hours: str(out.hours, 200),
    order_links: links,
    menu,
    currency: /^[A-Z]{3}$/.test(str(out.currency, 3)) ? str(out.currency, 3) : '',
    photos: urls.filter((u, i) => u && keep(i)),
    hero: heroAt >= 0 ? urls[heroAt] || undefined : undefined,
    menu_pages: urls.filter((u, i) => u && kinds[i] === 'menu'),
    pdf: pdf || undefined,
    socials: site.socials,
    found: str(out.found, 200),
  })
}

/** A stray quote in a long answer breaks JSON.parse; the small model mends it rather than losing the whole read. */
async function parseOrMend(client: Anthropic, t: string): Promise<Record<string, any>> {
  try { return JSON.parse(t) } catch {
    const r = await client.messages.create({ model: AI_MODEL_FAST, max_tokens: 12000, messages: [{ role: 'user', content: `Fix this so it is valid JSON. Change nothing else. Answer with the JSON only.\n\n${t}` }] })
    const f = r.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('')
    return JSON.parse(f.slice(f.indexOf('{'), f.lastIndexOf('}') + 1))
  }
}
