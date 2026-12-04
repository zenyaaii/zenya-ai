/**
 * The owner's old website in the wizards: what /api/site/read hands back, and
 * the words the wizards show about it. Pure, safe in client components.
 */

export type SiteMenu = { name: string; items: { name: string; price: string; description: string }[] }[]
export type SiteFound = {
  url: string
  host: string
  pages: number
  name: string
  about: string
  since: string
  contact: { phone: string; whatsapp: string; email: string; address: string }
  hours: string
  order_links: { label: string; url: string }[]
  menu: SiteMenu
  currency: string
  photos: string[]
  hero?: string
  menu_pages: string[]
  pdf?: string
  socials: Record<string, string>
  /** The link sent us to another site: the owner checks it is his. */
  moved_to?: string
}

const pics = (n: number) => (n === 1 ? 'صورة واحدة' : n === 2 ? 'صورتان' : `${n.toLocaleString('ar')} صور`)

export const itemsOf = (m: SiteMenu | undefined) => (m || []).reduce((n, c) => n + c.items.length, 0)

/** Reads the site; the failure in the owner's words. */
export async function readOldSite(url: string, kind: 'restaurant' | 'services', demo: boolean): Promise<{ ok: true; site: SiteFound } | { ok: false; msg: string }> {
  try {
    const res = await fetch('/api/site/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim(), kind, demo }) })
    const j = await res.json().catch(() => ({}))
    if (res.ok && j && typeof j.url === 'string') {
      return { ok: true, site: { ...j, menu: Array.isArray(j.menu) ? j.menu : [], photos: Array.isArray(j.photos) ? j.photos : [], menu_pages: Array.isArray(j.menu_pages) ? j.menu_pages : [], order_links: Array.isArray(j.order_links) ? j.order_links : [], contact: j.contact || {}, socials: j.socials || {} } }
    }
    const e = j?.error
    return {
      ok: false,
      msg: e === 'bad_url' ? 'هذا الرابط لا يفتح موقعًا. عدّله من الخطوة الأولى.'
        : e === 'site_unreachable' ? 'لم نستطع فتح موقعك السابق. تأكد من الرابط، أو تابع بدونه.'
        : e === 'too_many' ? 'محاولات كثيرة. انتظر قليلًا ثم أعد قراءة موقعك.'
        : e === 'sign_in' ? 'سجّل الدخول لنقرأ موقعك السابق.'
        : 'تعذّرت قراءة موقعك السابق الآن. تابع، أو أعد المحاولة بعد قليل.',
    }
  } catch {
    return { ok: false, msg: 'تعذّرت قراءة موقعك السابق الآن. تابع، أو أعد المحاولة بعد قليل.' }
  }
}

/** One line for the link's card: what we found in it. */
export function siteSummary(s: SiteFound, list = 'قائمة'): string {
  const n = itemsOf(s.menu)
  const bits = [
    n ? `${list} فيها ${n.toLocaleString('ar')} صنفًا` : s.menu_pages.length ? `صور ${list}` : '',
    s.photos.length ? pics(s.photos.length) : '',
    s.contact.phone ? 'الهاتف' : '',
    s.contact.email ? 'البريد' : '',
    s.hours ? 'الأوقات' : '',
    s.about ? 'نبذة عنكم' : '',
    s.order_links.length ? 'روابط الطلب' : '',
  ].filter(Boolean)
  const moved = s.moved_to ? `انتبه: الرابط ينقلنا إلى ${s.moved_to}، فتأكد أنه موقعك. ` : ''
  return moved + (bits.length ? `قرأنا ${s.pages.toLocaleString('ar')} صفحات منه: ${bits.join('، ')}.` : 'فتحنا موقعك، لكن لم نجد فيه ما نستعمله.')
}

/** The rows «راجع ما وجدناه» shows for the site. */
export function siteRows(s: SiteFound, where: { menu?: string; photos: string; about?: string }): { what: string; from: string; where: string }[] {
  const from = 'من موقعك'
  const rows: { what: string; from: string; where: string }[] = []
  const n = itemsOf(s.menu)
  if (n && where.menu) rows.push({ what: `${n.toLocaleString('ar')} صنفًا بأسعارها`, from, where: where.menu })
  else if (s.menu_pages.length && where.menu) rows.push({ what: `${pics(s.menu_pages.length)} من قائمتك`, from, where: where.menu })
  if (s.photos.length) rows.push({ what: pics(s.photos.length), from, where: where.photos })
  if (s.contact.phone) rows.push({ what: 'الهاتف', from, where: '⁦' + s.contact.phone + '⁩' })
  if (s.contact.email) rows.push({ what: 'البريد', from, where: s.contact.email })
  if (s.hours) rows.push({ what: 'الأوقات كما في موقعك', from, where: s.hours })
  if (s.about && where.about) rows.push({ what: 'نبذة عنكم', from, where: s.about.length > 120 ? s.about.slice(0, 117) + '…' : s.about })
  for (const l of s.order_links) rows.push({ what: l.label, from, where: l.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) })
  return rows
}

const norm = (s: string) => s.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * His price list into the services step: a service he already has gets its
 * price, one he does not is added, switched on. Nothing else changes.
 */
export function pricesInto<T extends { id: string; name: string; price: string; on: boolean }>(services: T[], menu: SiteMenu, make: (name: string, price: string) => T): T[] {
  const out = services.map((s) => ({ ...s }))
  for (const c of menu) for (const it of c.items) {
    const hit = out.find((s) => norm(s.name) === norm(it.name))
    if (hit) { if (it.price) hit.price = it.price; hit.on = true }
    else out.push(make(it.name, it.price))
  }
  return out
}
