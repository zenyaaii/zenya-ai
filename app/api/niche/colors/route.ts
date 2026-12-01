import { NextRequest, NextResponse } from 'next/server'
import { measure, identityFromPixels, logoInk, paletteOf } from '@/lib/restaurant-build/palette'
import { brandRoles, calmPalette, SOURCE_ORDER, type BrandSource } from '@/lib/build/brand-colors'

/**
 * The owner's own colours, for the build wizard's colour list. No AI is
 * called: the pixels choose. Only our storage host is fetched, so this cannot
 * be pointed at anything else.
 *
 * Two readings, one call:
 *   roles + calm  (lib/build/brand-colors) from the pictures sorted by where
 *                 they came from, in Anas's order: `menu`, `social` (his posts),
 *                 `logo` (his profile picture, his sign), `place` (his room).
 *                 The calm palette is what every site is built in now
 *                 («ج · هادئ لكل المواقع», 2026-11-30)
 *   day + night   the older reading of up to four kept `photos` (and a
 *                 `logo`), still used by the brand-story wizard
 */

const PER_HOUR = 30
const hits = new Map<string, number[]>()
function throttled(key: string): boolean {
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((t) => now - t < 3_600_000)
  if (recent.length >= PER_HOUR) { hits.set(key, recent); return true }
  recent.push(now)
  hits.set(key, recent)
  return false
}

/** Local dev only: pictures the brand reader kept under public/_dev-uploads (no storage key there). */
const devFile = (u: string) => process.env.NODE_ENV === 'development' && /^\/_dev-uploads\/[0-9a-f]{16}\.(png|jpg)$/.test(u)

function ours(u: unknown): u is string {
  if (typeof u !== 'string') return false
  if (devFile(u)) return true
  try {
    const url = new URL(u)
    const store = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://invalid.invalid')
    return url.protocol === 'https:' && url.host === store.host && url.pathname.startsWith('/storage/v1/object/public/')
  } catch {
    return false
  }
}

async function fetchImage(u: string): Promise<Buffer | null> {
  try {
    if (devFile(u)) return await (await import('fs/promises')).readFile(`${process.cwd()}/public${u}`)
    const r = await fetch(u, { signal: AbortSignal.timeout(8000) })
    if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return null
    const len = Number(r.headers.get('content-length') || 0)
    if (len > 12_000_000) return null
    const buf = Buffer.from(await r.arrayBuffer())
    return buf.length > 12_000_000 ? null : buf
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'anon'
  if (throttled(ip)) return NextResponse.json({ error: 'busy' }, { status: 429 })
  let body: { photos?: unknown; logo?: unknown } & Partial<Record<BrandSource, unknown>>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'bad' }, { status: 400 }) }
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter(ours).slice(0, n)
  const typed: Record<BrandSource, string[]> = { menu: list(body.menu, 6), social: list(body.social, 8), logo: list(body.logo, 2), place: list(body.place, 4) }
  const urls = list(body.photos, 4)
  if (!urls.length && !SOURCE_ORDER.some((k) => typed[k].length)) return NextResponse.json({ error: 'no_photos' }, { status: 400 })

  // The owner's own colours, sources in order (the kept photos stand in for his room when nothing else was sent).
  let roles: Awaited<ReturnType<typeof brandRoles>> = null
  if (SOURCE_ORDER.some((k) => typed[k].length) || urls.length) {
    const got = async (us: string[]) => (await Promise.all(us.map(fetchImage))).filter((b): b is Buffer => !!b)
    roles = await brandRoles({
      menu: await got(typed.menu), social: await got(typed.social), logo: await got(typed.logo),
      place: await got(typed.place.length || SOURCE_ORDER.slice(0, 3).some((k) => typed[k].length) ? typed.place : urls),
    }).catch(() => null)
  }
  const calm = roles ? calmPalette(roles) : null
  if (!urls.length) {
    if (!roles) return NextResponse.json({ error: 'no_colour' }, { status: 422 })
    return NextResponse.json({ roles, calm })
  }

  const bufs = (await Promise.all(urls.map(fetchImage))).filter((b): b is Buffer => !!b)
  const measured = (await Promise.all(bufs.map((b) => measure(b).catch(() => [])))).flat()
  const { identity, seconds } = identityFromPixels(measured)
  // A brand's logo colour is its identity: it leads when there is one (brand-story template).
  if (ours(body.logo)) {
    const lb = await fetchImage(body.logo)
    const ink = lb ? await logoInk(lb).catch(() => null) : null
    if (ink) identity.splice(1, identity.length, ink)
  }
  if (!identity.length) return roles ? NextResponse.json({ roles, calm }) : NextResponse.json({ error: 'no_colour' }, { status: 422 })
  return NextResponse.json({ day: paletteOf(identity, 'light'), night: paletteOf(identity, 'dark'), seconds, roles, calm })
}
