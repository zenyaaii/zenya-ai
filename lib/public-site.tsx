import type { Metadata } from 'next'
import { siteImages } from '@/lib/site-images'
import { headers } from 'next/headers'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import PublicSiteRenderer from '@/components/PublicSiteRenderer'
import MadeWithZenya from '@/components/MadeWithZenya'
import SiteBeacon from '@/components/site/SiteBeacon'
import SiteCookieBanner from '@/components/site/SiteCookieBanner'
import { cookieLookOf } from '@/components/site/cookie-looks'
import { nicheOf } from '@/lib/site-pages'
import { resolveSitePalette } from '@/lib/site-palette'
import { BookingProvider } from '@/components/site/BookingContext'
import { bookingAccess } from '@/lib/booking-entitlement'
import { bookingsPaused, reviewsHidden, switchesOf, waFloatOn, waHref, waNumber } from '@/lib/site-switches'
import { withoutReviews } from '@/lib/reviews-bank'
import SiteWhatsApp from '@/components/site/SiteWhatsApp'
import { sectionStylesToCss } from '@/utils/theme-editor-types'
import { resolveSeo, buildJsonLd } from '@/lib/seo'
import { publicSiteUrl } from '@/lib/portal-urls'
import type { SitePage } from '@/lib/site-pages'
import {
  browserFromUA, deviceFromUA, isBotUA, osFromUA, pathFromLegacySlug, referrerHost,
} from '@/lib/analytics-core'
import { clientIpFrom, visitorHash } from '@/lib/analytics-server'

/**
 * Shared server helpers for the public customer site. Used by both the home
 * route (`app/s/[slug]/page.tsx`) and the per-page route
 * (`app/s/[slug]/[page]/page.tsx`) so lookup, metadata, and rendering never
 * drift between them.
 */

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

export type PublicTheme = {
  id: string
  product_name: string | null
  slug: string
  content: any
  template_type: string
  user_id: string
  owner_has_hosting: boolean
  /** Whether the owner may run the interactive booking form (Pro or in the
   *  one-month free trial). When false the templates fall back to their plain
   *  CTA so the site still works. */
  bookings_enabled: boolean
  /** The owner's own live domain, if one is bound to this site. */
  custom_domain: string | null
}

/**
 * The owner's own domain for a site, when one is live. Oldest first, so the
 * domain they bought first stays the address Google is told about.
 */
async function liveCustomDomain(a: ReturnType<typeof admin>, themeId: string): Promise<string | null> {
  try {
    const { data } = await a
      .from('domains')
      .select('domain')
      .eq('theme_id', themeId)
      .eq('status', 'live')
      .order('created_at', { ascending: true })
      .limit(1)
    const d = data?.[0]?.domain
    return typeof d === 'string' && d ? d.toLowerCase() : null
  } catch {
    return null
  }
}

/**
 * The address a site's sitemap and robots.txt should name: the owner's own
 * domain when one is live, else slug.beynoun.com.
 */
export async function siteBaseUrl(slug: string): Promise<string> {
  const a = admin()
  const { data } = await a
    .from('themes')
    .select('id')
    .ilike('slug', slug)
    .eq('is_published', true)
    .maybeSingle()
  const domain = data?.id ? await liveCustomDomain(a, data.id) : null
  return domain ? `https://${domain}` : publicSiteUrl(slug)
}

export async function lookupPublishedTheme(slug: string): Promise<PublicTheme | null> {
  if (!slug) return null
  const a = admin()
  const { data, error } = await a
    .from('themes')
    .select('id, product_name, slug, content, template_type, user_id, is_published')
    .ilike('slug', slug)
    .eq('is_published', true)
    .maybeSingle()

  if (error || !data) return null

  const [{ data: profile }, custom_domain] = await Promise.all([
    a
      .from('profiles')
      .select('has_hosting, plan, bookings_trial_started_at')
      .eq('id', data.user_id)
      .maybeSingle(),
    liveCustomDomain(a, data.id),
  ])

  const owner_has_hosting = !!profile?.has_hosting || profile?.plan === 'admin'
  const bookings_enabled = bookingAccess(profile).entitled

  return {
    id: data.id,
    product_name: data.product_name,
    slug: data.slug,
    content: data.content,
    template_type: data.template_type,
    user_id: data.user_id,
    owner_has_hosting,
    bookings_enabled,
    custom_domain,
  }
}

/**
 * Server-side pageview record.
 *
 * This fires on every render, including for visitors with JavaScript off, so
 * it stays the reliable floor. It cannot see the referrer (stripped on most
 * social/in-app navigations) or the session — the browser beacon fills those
 * in afterwards by enriching this exact row rather than inserting a second
 * one; see analytics_ingest_view().
 *
 * `slug` arrives as either "my-site" or "my-site/menu"; the page path is
 * derived from it so per-page analytics works without a schema change at the
 * call sites.
 */
export async function recordView(themeId: string, slug: string) {
  const h = await headers()
  const country = h.get('x-vercel-ip-country') || null
  const referrer = h.get('referer') || null
  const userAgent = h.get('user-agent') || null
  const bot = isBotUA(userAgent)

  const a = admin()
  try {
    const writes: PromiseLike<unknown>[] = [
      a.from('site_views').insert({
        theme_id: themeId,
        slug,
        path: pathFromLegacySlug(slug),
        country,
        referrer,
        referrer_host: referrerHost(referrer),
        user_agent: userAgent,
        is_bot: bot,
        device: deviceFromUA(userAgent),
        browser: browserFromUA(userAgent),
        os: osFromUA(userAgent),
        visitor_hash: visitorHash({ ip: clientIpFrom(h), userAgent, themeId }),
      }),
    ]

    // Only humans move the public view counter. Googlebot hitting the site
    // forty times is not forty customers, and that counter is shown to the
    // owner as "المشاهدات".
    if (!bot) {
      writes.push(
        a.rpc('increment_theme_views', { p_theme_id: themeId }).then(
          () => {},
          async () => {
            await a.from('themes').update({ last_viewed_at: new Date().toISOString() }).eq('id', themeId)
          },
        ),
      )
    }

    await Promise.all(writes)
  } catch {
    // intentionally swallow — analytics must never break rendering
  }
}

function businessTypeOf(theme: PublicTheme): string {
  const c = theme.content
  return (c && typeof c === 'object' && (c as any).business_type) || theme.template_type
}

/**
 * Page-aware metadata. Pass `page` for a sub-page (menu, about, …) to get a
 * unique title/description/canonical; omit it (or pass the home page) for the
 * root. Every page stays on the clean subdomain URL.
 */
export function buildSiteMetadata(theme: PublicTheme, page?: SitePage | null): Metadata {
  const businessType = businessTypeOf(theme)
  const seo = resolveSeo({
    product_name: theme.product_name,
    slug: theme.slug,
    content: theme.content,
    template_type: theme.template_type,
    is_published: true,
    custom_domain: theme.custom_domain,
  })
  const siteName = theme.product_name || theme.slug
  const isSub = !!page && page.slug !== ''
  const canonical = isSub ? `${seo.canonical}/${page!.slug}` : seo.canonical
  const title = isSub ? `${page!.label} — ${siteName}` : seo.title
  const description = isSub
    ? `${page!.label} — ${siteName}. ${seo.description}`.slice(0, 160)
    : seo.description

  // The site is the owner's. The root layout describes Beynoun's own site and
  // a page inherits whatever it does not set, so every field that names Beynoun
  // there (app name, author, publisher, generator, category, the tab icon) is
  // set again here to the business, or cleared.
  return {
    title: { absolute: title },
    applicationName: siteName,
    authors: [{ name: siteName }],
    creator: siteName,
    publisher: siteName,
    generator: null,
    category: null,
    // The tab icon is the owner's uploaded logo, or nothing. Empty lists still
    // drop the root layout's app/icon.png and apple-icon.png (Beynoun's mark);
    // the root favicon.ico link Next always adds goes to the same logo, or
    // 404s, on customer hosts (middleware siteIconRewrite).
    icons: seo.logo
      ? {
          icon: [
            { url: `${seo.canonical}/site-icon?s=32`, sizes: '32x32', type: 'image/png' },
            { url: `${seo.canonical}/site-icon?s=192`, sizes: '192x192', type: 'image/png' },
          ],
          apple: [{ url: `${seo.canonical}/site-icon?s=180`, sizes: '180x180', type: 'image/png' }],
          shortcut: [],
        }
      : { icon: [], apple: [], shortcut: [] },
    description,
    keywords: seo.keywords,
    metadataBase: new URL(seo.canonical),
    alternates: { canonical },
    robots: seo.index ? { index: true, follow: true } : { index: false, follow: false },
    ...(seo.gscVerification ? { verification: { google: seo.gscVerification } } : {}),
    openGraph: {
      title,
      description,
      type: 'website',
      url: canonical,
      siteName,
      locale: 'ar_AR',
      ...(seo.ogImage ? { images: [{ url: seo.ogImage }] } : {}),
    },
    twitter: {
      card: seo.ogImage ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(seo.ogImage ? { images: [seo.ogImage] } : {}),
    },
    other: { 'zenya-template': businessType },
  }
}

/**
 * The site body — JSON-LD + section styles + the themed renderer + footer.
 * `view` selects which page the template renders (home by default). Client
 * nav between pages is wired via PublicSiteRenderer's routing.
 */
/**
 * One of the signed-in owner's own sites, published or not, for the
 * dashboard's phone (app/preview/frame). The owner check is here, on the
 * admin client: user_id must be the caller's.
 */
export async function lookupOwnTheme(id: string, userId: string): Promise<PublicTheme | null> {
  if (!id || !userId) return null
  const a = admin()
  const { data, error } = await a
    .from('themes')
    .select('id, product_name, slug, content, template_type, user_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data) return null
  const { data: profile } = await a.from('profiles').select('has_hosting, plan').eq('id', userId).maybeSingle()
  return {
    id: data.id,
    product_name: data.product_name,
    slug: data.slug || '',
    content: data.content,
    template_type: data.template_type,
    user_id: data.user_id,
    owner_has_hosting: !!profile?.has_hosting || profile?.plan === 'admin',
    // A still picture: no form is ever opened from it.
    bookings_enabled: false,
    custom_domain: null,
  }
}

/** still: the owner's picture of the site (app/preview/frame). It counts no
 *  visit, asks no cookie question and floats no WhatsApp button. */
export function PublicSiteBody({ theme, view, still = false }: { theme: PublicTheme; view: string; still?: boolean }) {
  const c = theme.content || {}
  const businessType = businessTypeOf(theme)
  const presetId = (typeof c === 'object' && (c as any).style_preset) || undefined
  const typographyPreset = (typeof c === 'object' && (c as any).typography_preset) || undefined
  const colorOverrides = (typeof c === 'object' && (c as any).color_overrides) || undefined
  const sectionStyles = (typeof c === 'object' && (c as any).section_styles) || undefined
  const stored = (typeof c === 'object' && (c as any)[businessType]) || c
  // «قسم التقييمات» off in the dashboard: the section is left out.
  const shown = reviewsHidden(c) ? withoutReviews(businessType, stored) : stored
  const templateContent = siteImages(businessType === 'services' && switchesOf(c).wa_float === false ? { ...shown, hide_wa_float: true } : shown)
  // The services template draws its own floating button and reads the switch itself.
  const wa = businessType !== 'services' && waFloatOn(businessType, c) ? waHref(waNumber(businessType, c) || '') : null
  const cookiePalette = resolveSitePalette(businessType, presetId, colorOverrides, typographyPreset)

  const seo = resolveSeo({
    product_name: theme.product_name,
    slug: theme.slug,
    content: theme.content,
    template_type: theme.template_type,
    is_published: true,
    custom_domain: theme.custom_domain,
  })
  const jsonLd = buildJsonLd(
    { product_name: theme.product_name, slug: theme.slug, content: theme.content, template_type: theme.template_type },
    seo,
  )

  return (
    <>
      {jsonLd.map((node, i) => (
        <script
          key={i}
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(node) }}
        />
      ))}
      {sectionStyles && Object.keys(sectionStyles).length > 0 && (
        <style
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: sectionStylesToCss(sectionStyles) }}
        />
      )}
      <BookingProvider slug={theme.slug} enabled={theme.bookings_enabled && !bookingsPaused(c)}>
        <PublicSiteRenderer
          businessType={businessType}
          content={templateContent}
          presetId={presetId}
          typographyPreset={typographyPreset}
          colorOverrides={colorOverrides}
          productName={theme.product_name || undefined}
          logo={seo.logo}
          view={view}
          enableRouting
        />
      </BookingProvider>
      <MadeWithZenya hide={theme.owner_has_hosting} />
      {wa && !still && <SiteWhatsApp href={wa} />}
      {!still && <SiteBeacon slug={theme.slug} />}
      {cookiePalette && !still && <SiteCookieBanner palette={cookiePalette} look={businessType === 'services' ? cookieLookOf(nicheOf(c, businessType)) : undefined} />}
    </>
  )
}
