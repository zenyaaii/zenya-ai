import { AiClient } from '@/lib/ai-client'
import { AI_MODEL } from '@/lib/ai'
import { logAiUsage } from '@/lib/ai-usage'
import { BUILD_RULES } from '@/lib/build-rules'
import { parseJsonSafe, withTimeout } from '@/lib/menu-ocr'
import { cleanPhotos, contactSheet, applyVerdicts, choose, judgePrompt, type Niche } from '@/lib/restaurant-build/photos'
import type { RawPhoto } from '@/lib/restaurant-build/sources'
import { rolesFromJudged, calmPalette, type BrandRoles, type CalmPalette } from '@/lib/build/brand-colors'

/**
 * The photographer's pick for a site with no menu to read («خدمة أخرى», plan
 * §٧ option «أ»): one look at a numbered contact sheet of the photos the
 * owner's links gave us, by the same judge and under the same build rules
 * as the restaurant's (lib/restaurant-build/photos). It casts the home
 * page's big photo, the «من نحن» photo and the gallery, turns down a woman,
 * a face, a tattoo, a poster or a render, and reads the business's own
 * colours from what it sorted (lib/build/brand-colors): its designed posts
 * and profile picture, its logo or sign, its front and room; never its work
 * photos. One vision call, about $0.02.
 */

export type PickedPhotos = {
  hero?: string
  story?: string
  gallery: string[]
  /** Every photo looked at, with the verdict: the wizard starts the turned-down ones hidden. */
  photos: { url: string; ok: boolean; kind: string; why?: string }[]
  brand: { roles: BrandRoles; calm: CalmPalette } | null
}

async function fetchImage(url: string): Promise<Buffer | null> {
  try {
    const r = await withTimeout(fetch(url, { cache: 'no-store' }), 12_000, 'pick_photo')
    if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return null
    const b = Buffer.from(await r.arrayBuffer())
    return b.length > 2000 ? b : null
  } catch { return null }
}

export async function pickPhotos(ai: AiClient, opts: {
  /** In our storage: the Google photos first, then the Instagram posts. */
  photos: string[]
  /** His Instagram profile picture, in our storage: read for his colours. */
  logo?: string
  niche: Niche
  /** What the business is, in the owner's words («مغسلة ملابس»): the judge knows what it is looking at. */
  about?: string
  userId: string | null
}): Promise<PickedPhotos> {
  const raw = (await Promise.all(opts.photos.slice(0, 22).map(async (url, i) => {
    const buf = await fetchImage(url)
    return buf ? { id: `u${i}`, src: (/\/instagram\//.test(url) ? 'instagram' : 'google') as RawPhoto['src'], url, buf } : null
  }))).filter(Boolean) as RawPhoto[]
  const pics = await cleanPhotos(raw, 22)
  let verdict: any = {}
  if (pics.length) {
    const sheet = await contactSheet(pics)
    const about = opts.about ? `This business: ${opts.about.slice(0, 80)}.\n\n` : ''
    const res = await withTimeout(ai.chat.completions.create({
      model: AI_MODEL, max_tokens: 4000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: BUILD_RULES }, { role: 'user', content: [
        { type: 'text', text: about + judgePrompt(opts.niche) },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${sheet.toString('base64')}`, detail: 'high' } },
      ] }],
    }), 60_000, 'photo_judge').catch(() => null)
    if (res) {
      await logAiUsage({ operation: 'pick-photos', userId: opts.userId, model: AI_MODEL }, res.usage)
      try { verdict = parseJsonSafe(res.choices?.[0]?.message?.content || '{}') } catch { verdict = {} }
    }
  }
  const judged = applyVerdicts(pics, verdict)
  const looked = Object.keys(verdict).length > 0
  const picks = looked ? choose(judged, Number(verdict?.hero) || 0, Number(verdict?.story) || 0, Array.isArray(verdict?.gallery) ? verdict.gallery.map(Number) : []) : null

  const logo = opts.logo ? await fetchImage(opts.logo) : null
  const brand = await withTimeout((async () => {
    const roles = await rolesFromJudged(looked ? judged : [], { logo: logo ? [logo] : [] }, Array.isArray(verdict?.identity) ? verdict.identity.filter((x: unknown) => typeof x === 'string') : [])
    return roles ? { roles, calm: calmPalette(roles) } : null
  })(), 20_000, 'brand_colours').catch(() => null)

  return {
    hero: picks?.hero?.url,
    story: picks?.story?.url,
    gallery: (picks?.gallery || []).map((j) => j.url),
    // Not looked at (the call failed): no verdicts, so the wizard hides nothing.
    photos: looked ? judged.map((j) => ({ url: j.url, ok: j.ok, kind: j.v.kind, why: j.why })) : [],
    brand,
  }
}
