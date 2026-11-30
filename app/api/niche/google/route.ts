import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { photoLooks, type PhotoLook } from '@/lib/build/photo-looks'
import { createClient } from '@/utils/supabase/server'
import { serviceClient } from '@/lib/handover'
import { googleUrl, lookupGoogleReviews, LookupError } from '@/lib/google-reviews'
import { placeOf, googlePhotos } from '@/lib/restaurant-build/sources'
import { tidyGoogle, rankReviews, placeKey } from '@/lib/google-tidy'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

/**
 * Everything Google holds about the owner's place, for a niche wizard (the
 * barber's first, then every kind that has one): rating, count, the five
 * reviews, the weekly hours and the place's photos.
 *
 * The owner pastes their Google Maps link in step 1 (it is required). The
 * wizard then shows the reviews, fills the hours if the owner has not, and
 * offers the photos for the owner to keep or hide: the owner chooses, no
 * model is called. Photos are copied to our storage so a site never points
 * at Google.
 *
 * What Google wrote is tidied first (lib/google-tidy.ts): a two-language
 * name becomes the Arabic name plus `latin`, the address loses flat and
 * office numbers, a Latin district is written in Arabic, and the reviews come
 * best first, without emoji-only ones or account handles as names.
 *
 * Signed in, or the public try-it wizard (/demo/barber-build) with
 * `demo: true`: then it is throttled harder, by address, and its photos go to
 * a demo folder. Each call costs Places API money.
 */

const MAX_PER_HOUR = 10
const DEMO_PER_HOUR = 4
const hits = new Map<string, number[]>()
function throttled(userId: string, max = MAX_PER_HOUR): boolean {
  const now = Date.now()
  const recent = (hits.get(userId) || []).filter((t) => now - t < 3_600_000)
  if (recent.length >= max) { hits.set(userId, recent); return true }
  recent.push(now)
  hits.set(userId, recent)
  return false
}

export async function POST(req: NextRequest) {
  let body: { url?: unknown; name?: unknown; city?: unknown; photos?: unknown; demo?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }) }

  const { data: { user } } = await createClient().auth.getUser().catch(() => ({ data: { user: null } }))
  const demo = !user && body.demo === true
  if (!user && !demo) return NextResponse.json({ error: 'sign_in' }, { status: 401 })
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  const who = user ? user.id : 'demo:' + ip

  const key = process.env.GOOGLE_PLACES_API_KEY || process.env.google_places_api_key
  if (!key) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  const link = typeof body.url === 'string' ? googleUrl(body.url) : null
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : ''
  if (!link) return NextResponse.json({ error: 'not_google_link' }, { status: 400 })
  if (throttled(who, demo ? DEMO_PER_HOUR : MAX_PER_HOUR)) return NextResponse.json({ error: 'too_many' }, { status: 429 })

  try {
    const found = await lookupGoogleReviews(key, { link, name, city })
    const place = await placeOf(found.place.id, { contact: true }).catch(() => null)
    let photos: string[] = []
    // The photos the owner put on Google himself: his name is the author. They are usually the best ones.
    let owner: string[] = []
    // Two colour looks from the place's own photos (night and day), or null when the photos are grey.
    let looks: PhotoLook[] | null = null
    const tidy = tidyGoogle({
      name: found.place.name, address: place?.contact?.address, city: place?.contact?.city || city,
      area: place?.contact?.area, region: place?.contact?.region, country: place?.contact?.country,
    }, { userId: user?.id ?? null }).catch(() => null)
    if (place && body.photos !== false) try {
      const raw = await googlePhotos({ ...place, photoRefs: place.photoRefs.slice(0, 10) }).catch(() => [])
      const sb = serviceClient().storage.from('theme-uploads')
      const dir = `${user ? 'owners/' + user.id : 'demo'}/google/${found.place.id.replace(/[^A-Za-z0-9_-]/g, '')}`
      const up = await Promise.all(raw.map(async (r) => {
        try {
          const jpeg = await sharp(r.buf).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
          const meta = await sharp(jpeg).metadata()
          if ((meta.width || 0) < 500 || (meta.height || 0) < 400) return null
          const path = `${dir}/${r.id}.jpg`
          const { error } = await sb.upload(path, jpeg, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' })
          if (error) return null
          return sb.getPublicUrl(path).data.publicUrl
        } catch { return null }
      }))
      photos = up.filter((u): u is string => !!u)
      const me = placeKey(found.place.name)
      owner = up.filter((u, i): u is string => !!u && !!me && placeKey(raw[i].author || '') === me)
      looks = await photoLooks(raw.map((r) => r.buf)).catch(() => null)
    } catch (e) {
      // No photos is not a failed lookup: the facts still reach the wizard.
      console.error('[niche/google] photos', e instanceof Error ? e.message : e)
    }
    const t = await tidy
    return NextResponse.json({
      place_id: found.place.id,
      name: t?.name || found.place.name,
      latin: t?.latin || '',
      google_name: found.place.name,
      // Google's own Arabic name for the kind of place («مغسلة ملابس»): «خدمة أخرى» fills its category with it.
      type: place?.type || '',
      maps_url: found.place.url,
      rating: found.place.rating,
      count: found.place.count,
      reviews: rankReviews(found.reviews, 5),
      periods: place?.periods || [],
      contact: place?.contact ? {
        phone: place.contact.phone,
        address: t ? t.address : place.contact.address,
        city: t ? t.city : place.contact.city,
        area: t ? t.area : place.contact.area,
        country: place.contact.country,
      } : undefined,
      photos,
      owner_photos: owner,
      looks,
    })
  } catch (e) {
    if (e instanceof LookupError) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    console.error('[niche/google]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'lookup_failed' }, { status: 502 })
  }
}
