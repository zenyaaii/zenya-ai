import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { AiClient, aiKey } from '@/lib/ai-client'
import { createClient } from '@/utils/supabase/server'
import { serviceClient } from '@/lib/handover'
import { findMenu } from '@/lib/restaurant-build/find-menu'
import type { Pic } from '@/lib/restaurant-build/photos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * POST /api/menu/find — «نبحث عن قائمتك».
 *
 * The restaurant wizard calls this once, the first time the owner lands on
 * the menu step, with the photos its links already gave it (Google's 10 and
 * his Instagram posts, in our storage), the photos he put on Google himself
 * (/api/menu/photos), his Instagram account and his captions. It looks at
 * every photo once, as a photographer and a visitor would, finds and reads
 * his menu in Anas's order (his Google photos, then his Instagram highlight;
 * else the wizard asks him for photos of it), and picks the site's photos;
 * see lib/restaurant-build/find-menu.ts.
 *
 * Signed in only: it costs one look at a contact sheet plus one read per menu
 * page, at most MAX_MENU_PAGES (6). Only our own storage and Google's image
 * host are fetched, so this is never a door to fetch any address. The public
 * demo reads its bundled sample through /api/analyze-menu instead.
 */

const MAX_PER_HOUR = 6
const hits = new Map<string, number[]>()
function throttled(who: string): boolean {
  const now = Date.now()
  const recent = (hits.get(who) || []).filter((t) => now - t < 3_600_000)
  if (recent.length >= MAX_PER_HOUR) { hits.set(who, recent); return true }
  recent.push(now); hits.set(who, recent)
  return false
}

function ours(u: unknown): u is string {
  if (typeof u !== 'string') return false
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return false
  try {
    const a = new URL(u), b = new URL(base)
    return a.protocol === 'https:' && a.host === b.host && a.pathname.startsWith('/storage/v1/object/public/theme-uploads/')
  } catch { return false }
}

export async function POST(req: NextRequest) {
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }
  const { data: { user } } = await createClient().auth.getUser().catch(() => ({ data: { user: null } }))
  if (!user) return NextResponse.json({ error: 'sign_in' }, { status: 401 })

  const photos: string[] = (Array.isArray(body?.photos) ? body.photos : []).filter(ours)
  // The owner's own photos on Google, as /api/menu/photos listed them: Google's image host only.
  const owner: { url: string; date?: string }[] = (Array.isArray(body?.owner) ? body.owner : [])
    .map((x: any) => (typeof x === 'string' ? { url: x } : { url: String(x?.url || ''), date: typeof x?.date === 'string' ? x.date.slice(0, 10) : undefined }))
    .filter((x: { url: string }) => /^https:\/\/[a-z0-9.-]*(googleusercontent|ggpht|gstatic)\.com\//i.test(x.url))
    .slice(0, 16)
  // His Instagram account, a handle or a profile link: Apify reads its highlights, we never fetch it.
  const ig = typeof body?.instagram === 'string' ? body.instagram.trim().slice(0, 200) : ''
  const instagram = /^https?:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{2,30}\/?(\?.*)?$/i.test(ig) || /^@?[A-Za-z0-9._]{2,30}$/.test(ig) ? ig : undefined
  const captions: string[] = (Array.isArray(body?.captions) ? body.captions : []).filter((c: unknown) => typeof c === 'string').slice(0, 12)
  const cuisine = typeof body?.cuisine === 'string' && body.cuisine.trim() ? body.cuisine.trim().slice(0, 60) : undefined
  // His Instagram profile picture, as /api/niche/social copied it: read for his colours.
  const logo = ours(body?.logo) ? body.logo : undefined
  if (!photos.length && !owner.length && !instagram && !captions.length) {
    return NextResponse.json({ pages: [], source: 'none', captions: [], dishes: [], photos: [], gallery: [], added: [] })
  }

  const apiKey = aiKey()
  if (!apiKey) return NextResponse.json({ error: 'no_api_key' }, { status: 503 })
  if (throttled(user.id)) return NextResponse.json({ error: 'too_many' }, { status: 429 })

  try {
    // Our copy of a photo the site or the wizard will show: his Google photos
    // (a site never points at Google) and his highlight's menu pages (their
    // Instagram addresses expire within hours).
    const sb = serviceClient().storage.from('theme-uploads')
    const keep = async (p: Pic): Promise<string | null> => {
      const name = createHash('sha1').update(p.url).digest('hex').slice(0, 24)
      const path = p.src === 'instagram' ? `owners/${user.id}/instagram/menu-${name}.jpg` : `owners/${user.id}/google-owner/${name}.jpg`
      const { error } = await sb.upload(path, p.jpeg, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' })
      return error ? null : sb.getPublicUrl(path).data.publicUrl
    }
    const found = await findMenu(new AiClient({ apiKey }), { photos, owner, instagram, captions, cuisine, userId: user.id, keep, logo })
    return NextResponse.json(found)
  } catch (e) {
    console.error('[menu/find]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'find_failed' }, { status: 502 })
  }
}
