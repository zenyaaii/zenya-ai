import { NextRequest, NextResponse } from 'next/server'
import { AiClient, aiKey } from '@/lib/ai-client'
import { createClient } from '@/utils/supabase/server'
import { pickPhotos } from '@/lib/build/pick-photos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * POST /api/photos/pick — the photographer chooses the site's photos.
 *
 * «خدمة أخرى» calls this once per set of photos, after the owner's links are
 * read: the Google photos and Instagram posts already in our storage, and his
 * Instagram profile picture for his colours. It returns the home page's big
 * photo, the «من نحن» photo and the gallery, the verdict on every photo, and
 * his own colours (lib/build/pick-photos). One vision call, about $0.02.
 *
 * Signed in only. Only our own storage is fetched, so this is never a door
 * to fetch any address.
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

  const photos: string[] = (Array.isArray(body?.photos) ? body.photos : []).filter(ours).slice(0, 22)
  const logo = ours(body?.logo) ? body.logo : undefined
  const about = typeof body?.about === 'string' ? body.about.trim().slice(0, 80) : ''
  if (!photos.length) return NextResponse.json({ error: 'no_photos' }, { status: 400 })
  if (throttled(user.id)) return NextResponse.json({ error: 'too_many' }, { status: 429 })
  const apiKey = aiKey()
  if (!apiKey) return NextResponse.json({ error: 'not_configured' }, { status: 503 })

  try {
    const picked = await pickPhotos(new AiClient({ apiKey }), { photos, logo, niche: 'services', about: about || undefined, userId: user.id })
    return NextResponse.json(picked)
  } catch (e) {
    console.error('[photos/pick]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'pick_failed' }, { status: 502 })
  }
}
