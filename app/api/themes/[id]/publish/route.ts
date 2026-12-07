import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { validateSlug, slugErrorMessage } from '@/lib/slug'
import { sendEmail, sitePublishedEmail } from '@/lib/email'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Templates we'll host on Beynoun. E-commerce templates (Storefront/Collective)
// have to ship to Shopify — they're not in this set.
const HOSTABLE_TYPES = new Set([
  'restaurant', 'atlas', 'lookbook', 'wellness', 'studio', 'services',
])

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}

/**
 * POST /api/themes/[id]/publish
 * Body: { slug: string }
 *
 * Sets the theme's slug, flips is_published=true, stamps published_at.
 * Requires the caller to own the theme AND have plan='pro_hosting' (or admin).
 * Returns 409 on slug collision.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  let body: any = {}
  try { body = await req.json() } catch {}
  const slug = String(body?.slug || '').trim().toLowerCase()

  const v = validateSlug(slug)
  if (!v.ok) {
    return NextResponse.json(
      { error: 'invalid_slug', reason: v.reason, message: slugErrorMessage(v.reason) },
      { status: 400 }
    )
  }

  // 1. Verify ownership + check template_type/content
  const { data: theme, error: themeErr } = await supabase
    .from('themes')
    .select('id, user_id, template_type, content, slug, product_name, published_at')
    .eq('id', params.id)
    .maybeSingle()

  if (themeErr || !theme) {
    return NextResponse.json({ error: 'theme_not_found' }, { status: 404 })
  }
  if (theme.user_id !== user.id) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  const businessType =
    (theme.content && typeof theme.content === 'object' && (theme.content as any).business_type) ||
    theme.template_type
  if (!HOSTABLE_TYPES.has(businessType)) {
    return NextResponse.json(
      {
        error: 'not_hostable',
        message:
          'E-commerce templates (Storefront, Collective) deploy to Shopify, not Beynoun hosting. Use the Shopify connect or ZIP download instead.',
      },
      { status: 400 }
    )
  }

  // 2. Verify publish entitlement (admin bypass)
  const { data: profile } = await supabase
    .from('profiles')
    .select('plan, has_hosting, entry_unlocked, created_at')
    .eq('id', user.id)
    .maybeSingle()

  // New model: subdomain publishing (slug.beynoun.com) is part of the base tier.
  // Every account — the free plan (which replaced the $0.50 Entry unlock on
  // 2026-10-05) or any paid plan — can publish on its subdomain. Custom
  // domains (Starter+) and a free domain (Pro) are the paid differentiators,
  // not subdomain hosting itself.
  const PUBLISH_PLANS = new Set(['entry', 'free', 'starter', 'pro', 'pro_hosting', 'pro_onetime', 'admin'])
  const canPublish =
    !!profile &&
    (!!profile.entry_unlocked || !!profile.has_hosting || PUBLISH_PLANS.has(String(profile.plan)))
  const trialHosting = false

  if (!canPublish) {
    return NextResponse.json(
      {
        error: 'entry_required',
        message: 'تعذّر التحقق من حسابك للنشر. سجّل الدخول من جديد أو تواصل معنا.',
        cta: '/contact',
      },
      { status: 402 }
    )
  }

  // 3. Slug collision check (case-insensitive)
  const a = admin()
  const { data: existing } = await a
    .from('themes')
    .select('id, user_id')
    .ilike('slug', slug)
    .maybeSingle()

  if (existing && existing.id !== theme.id) {
    return NextResponse.json(
      { error: 'slug_taken', message: 'That slug is already taken. Try another.' },
      { status: 409 }
    )
  }

  // 4. Publish (service role to bypass RLS for the slug uniqueness path)
  const now = new Date().toISOString()
  const siteUrl = `https://${slug}.beynoun.com`

  const { error: updErr } = await a
    .from('themes')
    .update({
      slug,
      is_published: true,
      status: 'published',
      published_url: siteUrl,
      published_at: now,
      unpublished_at: null,
    })
    .eq('id', theme.id)

  if (updErr) {
    return NextResponse.json({ error: 'publish_failed', message: updErr.message }, { status: 500 })
  }

  // 5. Activity log
  await a.from('activity_logs').insert({
    user_id: user.id,
    event_type: 'theme.published',
    metadata: { theme_id: theme.id, slug, business_type: businessType, trial_hosting: trialHosting } as any,
  })

  // 5b. The free plan promises a month of bookings (pricing FAQ: «تجربة الحجوزات
  // والتحليلات لمدة شهر»), but the clock only started when the owner found the
  // button in the dashboard, so a new free site took bookings on WhatsApp only
  // while its preview showed the booking form (found by the deep check,
  // 2026-12-07; Anas: «اصلحه»). Start the month on the owner's first publish:
  // the day the site goes live. Only when it never started (a replay or a
  // second site cannot reset it), and never for a paid plan, which ignores it.
  // Owners who published before this change keep what they have.
  if (!theme.published_at && ['free', 'entry'].includes(String(profile?.plan || 'free'))) {
    try {
      await a
        .from('profiles')
        .update({ bookings_trial_started_at: now })
        .eq('id', user.id)
        .is('bookings_trial_started_at', null)
    } catch (e) {
      console.error('[publish] bookings trial start failed (non-fatal):', e)
    }
  }

  // 6. First publish only: send the live link. A re-publish (after an
  // unpublish, or a slug change) keeps published_at set and sends nothing.
  // Awaited because a serverless function can freeze once it responds; a
  // mail failure never fails the publish.
  if (!theme.published_at && user.email) {
    try {
      const meta = (user.user_metadata || {}) as any
      const tmpl = sitePublishedEmail({
        firstName: String(meta.full_name || meta.name || '').trim().split(/\s+/)[0] || null,
        siteName: (theme as any).product_name || slug,
        siteUrl,
      })
      await sendEmail({
        to: user.email,
        subject: tmpl.subject,
        text: tmpl.text,
        html: tmpl.html,
        tags: [{ name: 'type', value: 'site_published' }],
      })
    } catch (e) {
      console.error('[publish] site published email failed (non-fatal):', e)
    }
  }

  return NextResponse.json({
    ok: true,
    slug,
    url: siteUrl,
    published_at: now,
    trial_hosting: trialHosting,
  })
}

/**
 * DELETE /api/themes/[id]/publish
 * Unpublish — keeps the slug reserved on the theme so re-publish is free,
 * but flips is_published off so /s/[slug] 404s.
 */
export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const a = admin()
  const { data: theme } = await a
    .from('themes')
    .select('id, user_id, slug, is_published')
    .eq('id', params.id)
    .maybeSingle()

  if (!theme || theme.user_id !== user.id) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  const { error } = await a
    .from('themes')
    .update({
      is_published: false,
      status: 'archived',
      unpublished_at: new Date().toISOString(),
    })
    .eq('id', theme.id)

  if (error) {
    return NextResponse.json({ error: 'unpublish_failed', message: error.message }, { status: 500 })
  }

  await a.from('activity_logs').insert({
    user_id: user.id,
    event_type: 'theme.unpublished',
    metadata: { theme_id: theme.id, slug: theme.slug } as any,
  })

  return NextResponse.json({ ok: true })
}
