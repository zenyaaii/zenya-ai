import * as cheerio from 'cheerio'
import { assertPublicHttpUrl } from '@/lib/ssrf'
import { apify } from '@/lib/restaurant-build/sources'

/**
 * Reads an owner's OLD website for the build wizards («موقعك السابق», Anas
 * 2026-12-04: «لو كان مطعم في معاه رابط مطعم من قبل ... فأنت تقراها كلها»).
 *
 * The home page first, then the pages that matter for a new site, found by
 * their links: the menu or price list, «من نحن», contact, gallery. A site whose
 * pages are drawn by script (most restaurant sites: no prices in the raw HTML
 * of three Saudi chains tried on 12-04) is opened once more in a real browser
 * through Apify's website-content-crawler, ≈20 s.
 *
 * Words, pictures, PDF links and the facts a page states in its own markup
 * (JSON-LD: phone, address, hours, menu) are returned as found. Nothing here is
 * judged or placed: /api/site/read hands them to the model, and the wizard
 * shows the owner every finding before it is used.
 */

const UA = 'Mozilla/5.0 (compatible; BeynounReader/1.0; +https://beynoun.com)'
const MAX_PAGES = 6

export type SiteImg = { url: string; alt: string }
export type SitePage = { url: string; title: string; text: string }
export type SiteMaterial = {
  url: string
  host: string
  title: string
  pages: SitePage[]
  images: SiteImg[]
  pdfs: string[]
  socials: Record<string, string>
  phones: string[]
  emails: string[]
  /** schema.org facts the site states about itself (Restaurant, LocalBusiness, Menu…). */
  facts: string[]
  /** Read through a real browser because the plain page was empty. */
  rendered: boolean
  /** The address sent us to another site (not www, not a language path): shown to the owner to check. */
  moved_to?: string
}

/** The pages worth reading after the home page, by what their link says. */
const WANTED = /(menu|منيو|قائم|الطعام|المأكولات|food|dishes|أطباق|price|أسعار|الأسعار|services|خدمات|about|من نحن|قصتنا|عن(?:ا| المطعم| المحل)|contact|تواصل|اتصل|gallery|المعرض|صور|branches|فروع)/i
const MENU_LINK = /(menu|منيو|قائم|الطعام|المأكولات|food|price|أسعار)/i

/** «www.x.com», «x.com/ar» or a full address → a public http(s) URL, or null. */
export async function siteUrl(raw: unknown): Promise<URL | null> {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const t = raw.trim()
  try { return await assertPublicHttpUrl(/^https?:\/\//i.test(t) ? t : 'https://' + t) } catch { return null }
}

async function getHtml(u: string, ms: number): Promise<{ html: string; url: string } | null> {
  try {
    await assertPublicHttpUrl(u)
    const res = await fetch(u, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8' }, signal: AbortSignal.timeout(ms), redirect: 'follow' })
    if (!res.ok || !/html/i.test(res.headers.get('content-type') || 'text/html')) return null
    // A redirect may not leave the public internet either.
    await assertPublicHttpUrl(res.url)
    return { html: (await res.text()).slice(0, 3_000_000), url: res.url }
  } catch { return null }
}

const sameSite = (h: string, base: string) => {
  try { return new URL(h).host.replace(/^www\./, '') === new URL(base).host.replace(/^www\./, '') } catch { return false }
}

/** One page, taken apart. */
function parse(html: string, base: string, m: SiteMaterial) {
  const $ = cheerio.load(html)
  const abs = (h?: string) => { if (!h) return ''; try { return new URL(h, base).toString() } catch { return '' } }
  const seen = new Set(m.images.map((x) => x.url.split('?')[0]))
  const add = (src: string, alt: string) => {
    if (!src || !/^https?:/.test(src) || /\.svg(\?|$)/i.test(src) || /(pixel|tracking|spacer|blank|sprite|icon|favicon)/i.test(src)) return
    const key = src.split('?')[0]
    if (seen.has(key)) return
    seen.add(key); m.images.push({ url: src, alt: alt.replace(/\s+/g, ' ').trim().slice(0, 120) })
  }
  const og = $('meta[property="og:image"]').attr('content')
  if (og) add(abs(og), 'og')
  $('img').each((_, el) => {
    const e = $(el)
    // The largest picture a srcset offers, else src (lazy pages keep it in data-src).
    const set = (e.attr('srcset') || e.attr('data-srcset') || '').split(',').map((s) => s.trim().split(/\s+/)).filter((p) => p[0])
    const big = set.sort((a, b) => parseInt(b[1] || '0') - parseInt(a[1] || '0'))[0]?.[0]
    add(abs(big || e.attr('data-src') || e.attr('data-lazy-src') || e.attr('src') || ''), e.attr('alt') || '')
  })
  $('[style*="background"]').each((_, el) => {
    const u = /url\(["']?([^"')]+)["']?\)/.exec($(el).attr('style') || '')?.[1]
    if (u) add(abs(u), '')
  })
  // The facts a site states about itself for search engines: often the cleanest phone, hours and menu.
  $('script[type="application/ld+json"]').each((_, el) => {
    const t = $(el).text().trim()
    if (t && m.facts.join('').length < 12000) m.facts.push(t.slice(0, 6000))
  })
  const links = $('a[href]').map((_, el) => ({ h: abs($(el).attr('href')), t: `${$(el).text()} ${$(el).attr('aria-label') || ''} ${$(el).attr('title') || ''}`.replace(/\s+/g, ' ').trim() })).get()
  for (const { h } of links) {
    if (/\.pdf(\?|#|$)/i.test(h) && !m.pdfs.includes(h)) m.pdfs.push(h)
    if (h.startsWith('tel:')) m.phones.push(decodeURIComponent(h.slice(4)).trim())
    else if (h.startsWith('mailto:')) m.emails.push(h.slice(7).split('?')[0])
    else if (/instagram\.com\/[^/?#]+/i.test(h) && !m.socials.instagram) m.socials.instagram = h.split('?')[0]
    else if (/tiktok\.com\/@/i.test(h) && !m.socials.tiktok) m.socials.tiktok = h.split('?')[0]
    else if (/snapchat\.com\/(add|@)/i.test(h) && !m.socials.snapchat) m.socials.snapchat = h.split('?')[0]
    else if (/facebook\.com\//i.test(h) && !/sharer/i.test(h) && !m.socials.facebook) m.socials.facebook = h
    else if (/(twitter|x)\.com\/[^/?#]+/i.test(h) && !/intent|share/i.test(h) && !m.socials.x) m.socials.x = h.split('?')[0]
    else if (/youtube\.com\/(@|channel|c\/)/i.test(h) && !m.socials.youtube) m.socials.youtube = h
    else if (/(wa\.me|api\.whatsapp\.com)/i.test(h) && !m.socials.whatsapp) m.socials.whatsapp = h
    else if (/maps\.app\.goo\.gl|google\.[a-z.]+\/maps|goo\.gl\/maps/i.test(h) && !m.socials.maps) m.socials.maps = h
  }
  const title = $('title').text().trim()
  $('script,style,noscript,svg,iframe').remove()
  const text = $('body').text().replace(/[ \t ]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
  return { title, text, links }
}

/** Reads the site: the home page and up to five pages it links to. Null when it cannot be reached at all. */
export async function readOldSite(start: URL): Promise<SiteMaterial | null> {
  const home = await getHtml(start.toString(), 15000)
  const m: SiteMaterial = { url: home?.url || start.toString(), host: start.host.replace(/^www\./, ''), title: '', pages: [], images: [], pdfs: [], socials: {}, phones: [], emails: [], facts: [], rendered: false }
  if (home) {
    const p = parse(home.html, home.url, m)
    m.title = p.title
    m.pages.push({ url: home.url, title: p.title, text: p.text.slice(0, 9000) })
    // The menu first, then the rest of what a site is built from.
    const next = p.links
      .filter((l) => sameSite(l.h, home.url) && !/\.(pdf|jpe?g|png|webp|zip)(\?|$)/i.test(l.h) && WANTED.test(`${l.t} ${decodeURIComponent(l.h)}`))
      .map((l) => ({ h: l.h.split('#')[0], menu: MENU_LINK.test(`${l.t} ${decodeURIComponent(l.h)}`) }))
      .filter((l, i, all) => l.h !== home.url.split('#')[0] && all.findIndex((x) => x.h === l.h) === i)
      // The menu first; among menu links the shortest address, so «/menu» comes before one dish's own page.
      .sort((a, b) => Number(b.menu) - Number(a.menu) || a.h.length - b.h.length)
      .slice(0, MAX_PAGES - 1)
    const got = await Promise.all(next.map((l) => getHtml(l.h, 10000)))
    got.forEach((g, i) => {
      if (!g) return
      const q = parse(g.html, g.url, m)
      // A menu page is read whole: a long menu is the reason to read the site.
      m.pages.push({ url: g.url, title: q.title, text: q.text.slice(0, next[i].menu ? 24000 : 7000) })
    })
  }
  // An empty shell: the page is drawn by script. Open it in a real browser.
  const words = m.pages.reduce((n, p) => n + p.text.length, 0)
  if (words < 800) {
    const items = await apify('apify~website-content-crawler', {
      startUrls: [{ url: m.url }], maxCrawlPages: MAX_PAGES, maxCrawlDepth: 1, crawlerType: 'playwright:adaptive',
      saveHtml: true, saveMarkdown: false, removeCookieWarnings: true, maxConcurrency: 6,
    }, 75_000)
    // The menu first, as above.
    items.sort((a: any, b: any) => Number(MENU_LINK.test(String(b?.url || ''))) - Number(MENU_LINK.test(String(a?.url || ''))))
    for (const it of items.slice(0, MAX_PAGES)) {
      if (!it?.url || typeof it.html !== 'string') continue
      m.rendered = true
      const q = parse(it.html, it.url, m)
      const text = typeof it.text === 'string' && it.text.length > q.text.length ? it.text : q.text
      if (!m.title) m.title = q.title || it.metadata?.title || ''
      if (!m.pages.some((p) => p.url === it.url && p.text.length >= text.length)) m.pages = [...m.pages.filter((p) => p.url !== it.url), { url: it.url, title: q.title, text: text.slice(0, 9000) }]
    }
  }
  if (!m.pages.length) return null
  const base = (h: string) => h.replace(/^(www|ar|en)\./, '').split('.').slice(-3).join('.')
  const landed = (() => { try { return new URL(m.url).host.replace(/^www\./, '') } catch { return m.host } })()
  if (base(landed) !== base(m.host) && landed.split('.')[0] !== m.host.split('.')[0]) m.moved_to = landed
  m.phones = [...new Set(m.phones)].slice(0, 4)
  m.emails = [...new Set(m.emails)].slice(0, 3)
  m.pdfs = m.pdfs.slice(0, 3)
  m.images = m.images.slice(0, 40)
  return m
}
