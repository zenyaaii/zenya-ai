import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'
import { DASHBOARD_HOST, dashboardPortalPath, hasDashboardPrefix } from '@/lib/portal-urls'
import { INDEXNOW_KEY, INDEXNOW_KEY_PATH } from '@/lib/indexnow-key'
import { LEGACY_DOMAIN, ROOT_DOMAIN, SITE_URL, isLegacyHost, isRootDomainHost, rootHostFor, siteUrl } from '@/lib/domain'

const APEX = ROOT_DOMAIN
const WWW_HOST = `www.${ROOT_DOMAIN}`
const ACCOUNTS_HOST = `accounts.${ROOT_DOMAIN}`
const DEMO_HOST = `demo.${ROOT_DOMAIN}`
/** account.beynoun.com, singular: the address people type for the portal. */
const ACCOUNT_ALIAS_HOST = `account.${ROOT_DOMAIN}`

// Both domains' app hosts. The old domain's are here because the paths it
// still serves itself (the Shopify app, /auth) run the own-host branch below.
const OWN_HOSTS = new Set([
  ...[ROOT_DOMAIN, LEGACY_DOMAIN].flatMap((d) => [d, `www.${d}`, `dashboard.${d}`, `accounts.${d}`, `demo.${d}`]),
  'localhost',
  'localhost:3000',
])

/**
 * zenyaai.co paths that are NOT sent to beynoun.com.
 *
 * Every page moves, but these are called by machines that were registered
 * with the old address and cannot follow a redirect: the Shopify app
 * (application_url and its OAuth/webhooks), Stripe's webhook, Supabase's
 * auth callback (the login cookie it needs lives on .zenyaai.co) and the
 * Google Search Console callback. They keep answering where they are.
 */
const LEGACY_KEEP_PREFIXES = ['/api/', '/_next/', '/auth/', '/app', '/shopify']

// Google Search Console proves ownership of the old zenyaai.co property with a
// file at its root, and refuses a redirect. Those files stay on the old domain.
const GOOGLE_VERIFY_FILE = /^\/google[0-9a-f]+\.html$/

// Subdomains that are reserved for the app (not customer sites)
const ZENYAAI_CO_APP_SUBDOMAINS = new Set([
  'www',
  'dashboard',
  'accounts',
  // The singular is what people type for the portal. Reserved so the wildcard
  // does not take it for a customer site (it is a reserved slug in lib/slug.ts
  // too, so no site can hold it) and handed to accounts.beynoun.com below.
  'account',
  // Still reserved even though the host is retired. Without the entry the
  // wildcard below claims the name and demo.beynoun.com rewrites to /s/demo —
  // a customer site that does not exist — so an old link would 404 instead of
  // reaching the hand-off that sends it to the apex.
  'demo',
])

/**
 * THE THREE PRETTY ADDRESSES demo.beynoun.com used to have.
 *
 * The subdomain is retired. It existed to hold the candidate set while the
 * restyle was under review, and that set is the site now — /pricing, /themes,
 * /about and the rest answer at the apex, so there was nothing left to
 * propose and no reason to keep a second host correct for three pages.
 *
 * The three pages themselves are NOT retired. They are the surfaces that are
 * not pages of the public site:
 *
 *   demo/dashboard  the dashboard against fixture data, so it can be looked
 *                   at without an account
 *   demo/editor     the theme editor, likewise
 *   demo/build      the restyle proposal for the restaurant wizard at
 *                   /theme/new/restaurant, which is a public route and
 *                   therefore cannot reach the generator it proposes for
 *
 * They live at beynoun.com/demo/dashboard, /demo/editor and /demo/build, which
 * is where they always lived — the subdomain was an alias, not a home.
 *
 * This set is only what the retired host needs in order to send an old link
 * to the right place: demo.beynoun.com/dashboard was the alias for
 * /demo/dashboard, so the bare segment has to be mapped back rather than
 * handed to the apex as /dashboard, which is the real logged-in dashboard.
 */
const RETIRED_DEMO_SEGMENTS = new Set(['dashboard', 'editor', 'build'])

/**
 * Cheap "is this visitor logged in?" check for routing decisions — looks for
 * the presence of a Supabase auth-token cookie (sb-<ref>-auth-token, possibly
 * chunked). We don't validate it here; middleware just needs a signal to
 * decide whether to send a returning visitor to the accounts portal.
 */
function hasAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name))
}

function isOwnHost(host: string) {
  if (!host) return true // safety: treat unknown host as own to avoid blank rewrite loops
  if (OWN_HOSTS.has(host)) return true
  if (host.endsWith('.vercel.app')) return true
  if (host.startsWith('localhost:')) return true
  return false
}

/**
 * If the host is a *.beynoun.com wildcard subdomain (not a reserved one),
 * return the subdomain slug so we can route to /s/[slug].
 * e.g. "myrestaurant.beynoun.com" → "myrestaurant"
 */
function getZenyaCoSlug(host: string): string | null {
  if (!host.endsWith(`.${ROOT_DOMAIN}`)) return null
  const sub = host.slice(0, -`.${ROOT_DOMAIN}`.length)
  if (!sub || ZENYAAI_CO_APP_SUBDOMAINS.has(sub)) return null
  return sub
}

// ── Rate limiting ──────────────────────────────────────────────────────────
// Expensive endpoints that call paid APIs (Anthropic / ScraperAPI). Without a
// throttle, anyone can loop these and run up the bill. Enforced here at the
// edge, before the route runs, keyed by client IP.
const RATE_LIMITED_PREFIXES = [
  '/api/scrape',
  '/api/generate-',
  '/api/ai/',
]
const RATE_LIMIT_MAX = 60       // requests
const RATE_LIMIT_WINDOW = 60    // seconds

function clientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return (request as any).ip || request.headers.get('x-real-ip') || 'unknown'
}

/**
 * Returns true if the request is allowed, false if it has blown the limit.
 * Fails OPEN: if the limiter itself errors (DB hiccup, missing env), we let
 * the request through rather than take legit users down — abuse protection
 * is best-effort, availability isn't.
 */
async function rateLimitOk(key: string): Promise<boolean> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!baseUrl || !svcKey) return true
  try {
    const r = await fetch(`${baseUrl}/rest/v1/rpc/check_rate_limit`, {
      method: 'POST',
      headers: {
        apikey: svcKey,
        Authorization: `Bearer ${svcKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_key: key,
        p_limit: RATE_LIMIT_MAX,
        p_window_seconds: RATE_LIMIT_WINDOW,
      }),
    })
    if (!r.ok) return true
    const allowed = await r.json()
    return allowed !== false
  } catch {
    return true
  }
}

const GOOGLE_FILE_RE = /^\/google[a-z0-9]+\.html$/i

/**
 * Serve Google Search Console's "HTML file" verification at the site root
 * (slug.beynoun.com/google<hash>.html) — but ONLY the exact filename the owner
 * saved (content.seo.gscFile), so nobody can verify someone else's site.
 * Returns a Response when the path is a google-file request (200 if it matches
 * the owner's file, 404 otherwise), or null when the path isn't one.
 */
async function gscFileResponse(slug: string, pathname: string): Promise<NextResponse | null> {
  if (!GOOGLE_FILE_RE.test(pathname)) return null
  const file = pathname.slice(1).toLowerCase()
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!baseUrl || !key) return new NextResponse('Not found', { status: 404 })
  try {
    const q = new URL(`${baseUrl}/rest/v1/themes`)
    q.searchParams.set('slug', `ilike.${slug}`)
    q.searchParams.set('is_published', 'eq.true')
    q.searchParams.set('select', 'content')
    q.searchParams.set('limit', '1')
    const r = await fetch(q.toString(), {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
    })
    if (!r.ok) return new NextResponse('Not found', { status: 404 })
    const rows = (await r.json()) as Array<{ content?: any }>
    const stored = String(rows?.[0]?.content?.seo?.gscFile || '').toLowerCase()
    if (stored && stored === file) {
      return new NextResponse(`google-site-verification: ${file}`, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      })
    }
    return new NextResponse('Not found', { status: 404 })
  } catch {
    return new NextResponse('Not found', { status: 404 })
  }
}

type LookupResult = { slug: string } | null

/**
 * Resolve a custom domain to its bound theme slug via Supabase PostgREST.
 * Uses the service-role key — required because the `domains` table is
 * RLS-locked. Cached at the edge for 60s; once a domain goes live this
 * rarely changes.
 */
async function lookupCustomDomain(host: string): Promise<LookupResult> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!baseUrl || !key) return null

  const q = new URL(`${baseUrl}/rest/v1/domains`)
  q.searchParams.set('domain', `eq.${host}`)
  q.searchParams.set('status', 'eq.live')
  q.searchParams.set('select', 'theme_id,themes(slug,is_published)')
  q.searchParams.set('limit', '1')

  try {
    const r = await fetch(q.toString(), {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 60 },
    })
    if (!r.ok) return null
    const rows = (await r.json()) as Array<{
      theme_id: string
      themes: { slug: string; is_published: boolean } | null
    }>
    const row = rows?.[0]
    if (!row?.themes?.slug || !row.themes.is_published) return null
    return { slug: row.themes.slug }
  } catch {
    return null
  }
}

/**
 * A customer site's /favicon.ico is the logo its owner uploaded, or nothing.
 * It must never be Zenya's: browsers and Google ask every host for
 * /favicon.ico, and Next links the root app/favicon.ico from every page. So on
 * a customer host the path goes to the site's icon route, which serves the
 * owner's logo or answers 404 (the browser then draws its own blank icon).
 */
function siteIconRewrite(request: NextRequest, slug: string) {
  const url = request.nextUrl.clone()
  url.pathname = `/s/${slug}/site-icon`
  url.search = '?s=48'
  return NextResponse.rewrite(url)
}

/**
 * /s/<slug>/… typed on a customer host. The route is internal; served as is,
 * one customer's address would show any other customer's site
 * (satorispa.beynoun.com/s/othersite). The site's own /s/ path goes to the
 * clean address; anyone else's is not found here.
 */
function ownSitePath(request: NextRequest, slug: string) {
  const m = request.nextUrl.pathname.match(/^\/s\/([^/]+)(\/.*)?$/)
  if (!m || m[1].toLowerCase() !== slug.toLowerCase()) {
    return new NextResponse('Not found', { status: 404 })
  }
  const url = request.nextUrl.clone()
  url.pathname = m[2] || '/'
  return NextResponse.redirect(url, 301)
}

export async function middleware(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase()
  const pathname = request.nextUrl.pathname

  // Expose the pathname to server components so the root layout can decide
  // whether to inject the Shopify App Bridge script tag for /shopify/*, and
  // whether the document is English (/en/*) or Arabic.
  const forwardedHeaders = new Headers(request.headers)
  forwardedHeaders.set('x-pathname', pathname)

  // ---- IndexNow key file ----------------------------------------------------
  // Bing checks it at the root of every host we ping for: beynoun.com, each
  // slug.beynoun.com and each live custom domain. Answered here, before any
  // redirect or customer-site rewrite, so it is the same file everywhere.
  if (pathname === INDEXNOW_KEY_PATH) {
    return new NextResponse(INDEXNOW_KEY, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
    })
  }

  // ---- RATE LIMIT (paid endpoints) ---------------------------------------
  if (
    request.method === 'POST' &&
    RATE_LIMITED_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    const ok = await rateLimitOk(`mw:${clientIp(request)}`)
    if (!ok) {
      return NextResponse.json(
        { error: 'rate_limited', message: 'Too many requests. Slow down and try again shortly.' },
        { status: 429, headers: { 'Retry-After': String(RATE_LIMIT_WINDOW) } }
      )
    }
  }

  // ---- zenyaai.co → beynoun.com ----------------------------------------------
  // The business was Zenya at zenyaai.co and is Beynoun at beynoun.com. Every
  // page on the old domain goes to the same page on the new one, subdomain
  // included: slug.zenyaai.co/menu → slug.beynoun.com/menu. 308 so Google
  // moves each page's ranking across. LEGACY_KEEP_PREFIXES stay put.
  if (isLegacyHost(host)) {
    if (pathname.startsWith('/api/') || pathname.startsWith('/_next/')) return NextResponse.next()
    if (GOOGLE_VERIFY_FILE.test(pathname)) return NextResponse.next()
    const keep = LEGACY_KEEP_PREFIXES.some((p) => {
      const base = p.replace(/\/$/, '')
      return pathname === base || pathname.startsWith(base + '/')
    })
    const target = rootHostFor(host)
    if (!keep && target) {
      return NextResponse.redirect(new URL(pathname + request.nextUrl.search, `https://${target}`), 308)
    }
  }

  // ---- /s/<slug> is never an address ---------------------------------------
  // app/s/[slug] is the internal route customer sites are rewritten to. On
  // any of Zenya's own hosts (apex, www, accounts, dashboard, demo) it would
  // be a second copy of the site under Zenya's name, so it always hands off
  // to the site's one real address, slug.beynoun.com. Customer hosts handle
  // their own /s/ paths below (ownSitePath). Preview deployments and
  // localhost have no subdomains and still serve /s/.
  if (
    pathname.startsWith('/s/') &&
    (isRootDomainHost(host) || isLegacyHost(host)) &&
    !getZenyaCoSlug(host)
  ) {
    const m = pathname.match(/^\/s\/([a-z0-9-]+)(\/.*)?$/i)
    if (m) {
      const target = new URL(`${siteUrl(m[1].toLowerCase())}${m[2] || '/'}`)
      target.search = request.nextUrl.search
      return NextResponse.redirect(target, 301)
    }
    return new NextResponse('Not found', { status: 404 })
  }

  // ---- WILDCARD *.beynoun.com → customer site by slug ----------------------
  // e.g. myrestaurant.beynoun.com → /s/myrestaurant (no DB lookup needed)
  const zenyaSlug = getZenyaCoSlug(host)
  if (zenyaSlug) {
    if (pathname.startsWith('/s/')) return ownSitePath(request, zenyaSlug)
    if (
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/api/')
    ) {
      return NextResponse.next()
    }
    // Google HTML-file verification, served from the site root.
    const gsc = await gscFileResponse(zenyaSlug, pathname)
    if (gsc) return gsc
    if (pathname === '/favicon.ico') return siteIconRewrite(request, zenyaSlug)
    const url = request.nextUrl.clone()
    url.pathname = `/s/${zenyaSlug}${pathname === '/' ? '' : pathname}`
    // Mark this as a customer site so the root layout suppresses Zenya's own
    // Organization/SoftwareApplication JSON-LD (which would otherwise tell
    // Google the customer's page is "about Zenya").
    const h = new Headers(request.headers)
    h.set('x-zenya-site', '1')
    return NextResponse.rewrite(url, { request: { headers: h } })
  }

  // Zenya's own hosts serve app/favicon.ico as a static file. The matcher no
  // longer skips /favicon.ico (customer sites need it, see siteIconRewrite), so
  // let it straight through here before any session or redirect logic.
  if (pathname === '/favicon.ico' && isOwnHost(host)) return NextResponse.next()

  // ---- demo.beynoun.com → retired -------------------------------------------
  // The subdomain existed to hold the candidate set while the restyle was
  // under review. The candidates are the site, and the three pages that were
  // still here — the dashboard and editor previews and the wizard proposal —
  // are reachable on the main domain at beynoun.com/demo/dashboard,
  // /demo/editor and /demo/build, which is where every link to them now
  // points. A second host for three pages is a second host to keep correct.
  //
  // So every path on it hands off to the same path on the apex, and the
  // allowlist is gone: there is nothing left to allow.
  //
  // STILL 307 AND NOT 308. A permanent redirect would be cached by browsers
  // that have ever visited, which makes the decision irreversible from the
  // owner's side without asking readers to clear their cache. The host is
  // being retired, not deleted, and keeping this reversible costs one
  // uncached round trip on a host that no link points at any more.
  // ---- account.beynoun.com → accounts.beynoun.com ---------------------------
  // Same path, same query. 307 for the reason the demo host below gives: it
  // stays reversible without asking anyone to clear a cache.
  if (host === ACCOUNT_ALIAS_HOST) {
    return NextResponse.redirect(new URL(pathname + request.nextUrl.search, `https://${ACCOUNTS_HOST}`), 307)
  }

  if (host === DEMO_HOST) {
    if (
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/s/')
    ) {
      return NextResponse.next()
    }

    // demo.beynoun.com/dashboard was the pretty address for /demo/dashboard,
    // so the bare segments are mapped back rather than 404ing on the apex.
    const segment = pathname === '/' ? 'demo/dashboard' : pathname.replace(/^\//, '').replace(/\/$/, '')
    const target = RETIRED_DEMO_SEGMENTS.has(segment) ? `/demo/${segment}` : `/${segment}`

    return NextResponse.redirect(
      new URL(target + request.nextUrl.search, SITE_URL),
    )
  }

  // ---- dashboard.beynoun.com → dashboard portal (like Shopify admin) ---------
  // Rewrites all paths to /dashboard/* internally so the URL bar shows
  // dashboard.beynoun.com/sites — never dashboard.beynoun.com/dashboard/sites.
  if (host === DASHBOARD_HOST || host === `dashboard.${LEGACY_DOMAIN}`) {
    if (
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/s/')
    ) {
      return NextResponse.next({ request: { headers: forwardedHeaders } })
    }

    // The doubled address. Links in the code are written /dashboard/<page>
    // (the route, and the address on localhost); on this host that prefix is
    // the rewrite's job, so a link, bookmark or server redirect that spells it
    // lands on dashboard.beynoun.com/dashboard/sites. Send it to /sites, which
    // the rewrite below serves. 308: this is the page's address for good, and
    // a cached hop can never loop — /sites rewrites, it never redirects back.
    if (hasDashboardPrefix(pathname)) {
      return NextResponse.redirect(
        new URL(dashboardPortalPath(pathname) + request.nextUrl.search, `https://${DASHBOARD_HOST}`),
        308,
      )
    }

    // Refresh auth cookies so Supabase session stays alive. The owner's
    // picture of a site (/preview/frame, the phone on the dashboard's home)
    // also needs x-pathname, so the root layout treats it as a customer site:
    // no Beynoun beacon, cookie notice or analytics inside the frame.
    const sessionRes = await updateSession(request, pathname.startsWith('/preview/frame/') ? forwardedHeaders : undefined)

    // If updateSession issued a redirect (e.g. unauthenticated → /login), honour it
    if (sessionRes.headers.get('location')) return sessionRes

    // Paths that already map to top-level routes — serve as-is (no rewrite to
    // /dashboard/*). This keeps the portal self-contained: the theme-creation
    // wizard, template browser, live preview/editor, and pricing/checkout all
    // live under app/(main)/* and would 404 if rewritten to /dashboard/<path>.
    // Serving them as-is lets dashboard.beynoun.com/theme/new (etc.) render the
    // existing pages so users never bounce back to beynoun.com.
    const PORTAL_PASSTHROUGH_PREFIXES = [
      '/login',
      '/auth',
      '/sign',
      '/theme',    // /theme/new + per-template wizards
      // The public gallery. It is /templates now, and this entry has to move
      // with it: next.config.js redirects /themes BEFORE middleware runs, so
      // a '/themes' entry here can never match anything again, and without
      // '/templates' the portal rewrites it to /dashboard/templates — which
      // does not exist. That is a 404 on dashboard.beynoun.com/templates.
      '/templates',
      '/demo',      // template demos (/demo, /demo/restaurant, …)
      '/demo-full', // full storefront demo
      '/preview',  // live preview + in-app editor (/preview/[id], /preview/[type]/[id]/edit)
      '/pricing',  // plan comparison / upgrade
      '/checkout', // subscribe flow reached from pricing
      '/build',    // one-product (Shopify) builder
      '/contact',  // support + review flow (/contact?topic=review)
      '/privacy',  // legal pages linked from settings
      '/terms',
      '/refund',
      '/cookies',
      '/subprocessors',
      '/about',
      '/faq',
    ]
    // /dashboard/* never reaches here — it was redirected to its clean form above.
    const alreadyRouted =
      PORTAL_PASSTHROUGH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'))

    if (!alreadyRouted) {
      // Rewrite: dashboard.beynoun.com/       → /dashboard
      //          dashboard.beynoun.com/sites   → /dashboard/sites
      const url = request.nextUrl.clone()
      url.pathname = pathname === '/' ? '/dashboard' : `/dashboard${pathname}`
      const rewriteRes = NextResponse.rewrite(url)
      // Forward session cookies onto the rewrite response
      sessionRes.headers.getSetCookie?.().forEach(c =>
        rewriteRes.headers.append('set-cookie', c)
      )
      return rewriteRes
    }

    return sessionRes
  }

  // ---- accounts.beynoun.com → auth portal (login / signup / chooser) ---------
  // Rewrites all paths to /accounts/* internally so the URL bar shows
  // accounts.beynoun.com/login, accounts.beynoun.com/signup, etc. These ARE the
  // auth pages, so we never redirect an unauthenticated visitor away.
  if (host === ACCOUNTS_HOST || host === `accounts.${LEGACY_DOMAIN}`) {
    if (
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/s/')
    ) {
      return NextResponse.next({ request: { headers: forwardedHeaders } })
    }

    // Refresh auth cookies (scoped to .beynoun.com) so the session carries over
    // to dashboard.beynoun.com after the user signs in / picks an account.
    const sessionRes = await updateSession(request)

    // Already under /accounts (or framework auth callbacks) — serve as-is.
    // Legal pages are allowed through so the signup consent links resolve on
    // the accounts host instead of 404ing.
    const ACCOUNTS_PASSTHROUGH = ['/terms', '/privacy', '/refund', '/cookies', '/subprocessors']
    const alreadyRouted =
      pathname.startsWith('/accounts') ||
      pathname.startsWith('/auth') ||
      ACCOUNTS_PASSTHROUGH.some((p) => pathname === p || pathname.startsWith(p + '/'))

    if (!alreadyRouted) {
      const url = request.nextUrl.clone()
      url.pathname = pathname === '/' ? '/accounts' : `/accounts${pathname}`
      const rewriteRes = NextResponse.rewrite(url)
      sessionRes.headers.getSetCookie?.().forEach((c) =>
        rewriteRes.headers.append('set-cookie', c)
      )
      return rewriteRes
    }

    return sessionRes
  }

  // ---- CUSTOM DOMAIN PATH ------------------------------------------------
  if (!isOwnHost(host)) {
    // Don't recurse / interfere with framework + API plumbing.
    if (
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/api/')
    ) {
      return NextResponse.next()
    }
    const found = await lookupCustomDomain(host)
    if (found && pathname.startsWith('/s/')) return ownSitePath(request, found.slug)
    if (pathname.startsWith('/s/')) return NextResponse.next()
    if (found) {
      // Google HTML-file verification, served from the domain root.
      const gsc = await gscFileResponse(found.slug, pathname)
      if (gsc) return gsc
      if (pathname === '/favicon.ico') return siteIconRewrite(request, found.slug)

      const url = request.nextUrl.clone()
      // sitemap.xml / robots.txt keep their path (per-site handlers); every
      // other path is a real page of the multi-page brochure and keeps its
      // pathname too so slug pages (/menu, /about…) resolve.
      url.pathname = `/s/${found.slug}${pathname === '/' ? '' : pathname}`
      const h = new Headers(request.headers)
      h.set('x-zenya-site', '1')
      return NextResponse.rewrite(url, { request: { headers: h } })
    }
    // Unknown custom host (DNS pointed at us but no `domains` row yet) —
    // fall through to the normal app so they at least see Zenya rather
    // than a generic error.
    return NextResponse.next({ request: { headers: forwardedHeaders } })
  }

  // ---- APEX: returning visitors → accounts portal ------------------------
  // A visitor who has logged in before (auth cookie present) landing on the
  // apex root is sent to accounts.beynoun.com, which shows "continue as
  // <account>" → dashboard. New visitors (no cookie) get the marketing home.
  //
  // Exception: `?home=1` is the explicit "I actually want to see the marketing
  // site" signal (e.g. the dashboard's "back to marketing site" link). Without
  // it a logged-in user could never reach the homepage — they'd bounce straight
  // to accounts every time.
  if (
    (host === APEX || host === WWW_HOST) &&
    pathname === '/' &&
    hasAuthCookie(request) &&
    request.nextUrl.searchParams.get('home') !== '1'
  ) {
    return NextResponse.redirect(`https://${ACCOUNTS_HOST}`)
  }

  // ---- DIRECT CUSTOMER-SITE ACCESS (preview deployments, localhost) -------
  // Only hosts without subdomains get here: our own hosts redirected /s/
  // at the top. Flag it so the root layout drops Zenya's own brand JSON-LD.
  if (pathname.startsWith('/s/')) {
    forwardedHeaders.set('x-zenya-site', '1')
    return NextResponse.next({ request: { headers: forwardedHeaders } })
  }

  // ---- OWN-HOST PATH (existing behaviour) --------------------------------
  if (
    pathname.startsWith('/app') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/shopify') ||
    pathname.startsWith('/api/shopify')
  ) {
    const response = NextResponse.next({
      request: { headers: forwardedHeaders },
    })
    response.headers.delete('X-Frame-Options')
    response.headers.set(
      'Content-Security-Policy',
      "frame-ancestors 'self' https://admin.shopify.com https://*.myshopify.com https://*.spin.dev; base-uri 'self'; object-src 'none';"
    )
    return response
  }
  // Marketing path. Pass the augmented headers so `x-pathname` survives to the
  // root layout, which needs it to set lang/dir for the English section.
  return await updateSession(request, forwardedHeaders)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - common image static files
     * favicon.ico is NOT skipped: a customer site must not get Zenya's
     * (siteIconRewrite); on Zenya's own hosts it passes straight through.
     */
    '/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
