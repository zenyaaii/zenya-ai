/**
 * IndexNow: tell Bing (and Yandex, Seznam, Naver…) that a page changed.
 *
 * Google does not take part, which is why a customer site still has its
 * sitemap and robots.txt for Google to find on its own. For every engine that
 * does, one POST to api.indexnow.org is shared with all of them, and the site
 * shows up there without its owner opening a Bing account.
 *
 * Ownership is proved by a key file at the root of each host. The key is
 * public by design (anyone can read it at /<key>.txt); all it proves is that
 * whoever pings for a host also serves that host. One key covers beynoun.com,
 * every slug.beynoun.com and every live custom domain, because the middleware
 * answers /<key>.txt on all of them (lib/indexnow-key.ts).
 *
 * Used only by the dashboard's Search Console button (app/api/gsc/setup):
 * Anas 2026-12-03 wants Bing reached when the owner asks, not on every
 * publish. A ping never fails what triggered it: errors are logged.
 */

import { createClient } from '@supabase/supabase-js'
import { INDEXNOW_KEY, INDEXNOW_KEY_PATH } from '@/lib/indexnow-key'
import { siteBaseUrl } from '@/lib/public-site'
import { publicSiteUrl } from '@/lib/portal-urls'
import { nicheOf, pagesFor } from '@/lib/site-pages'

const ENDPOINT = 'https://api.indexnow.org/indexnow'
/** IndexNow accepts up to 10,000 URLs per request. */
const MAX_URLS = 10_000

/**
 * Send the given absolute URLs to IndexNow, one request per host (the
 * protocol wants every URL in a request to share the request's host).
 * Returns how each host fared, for logs and the cron's reply.
 */
export async function pingIndexNow(urls: string[]): Promise<Array<{ host: string; count: number; status: number | 'error' }>> {
  // Previews and local runs have no public host for Bing to check the key on.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return []

  const byHost = new Map<string, string[]>()
  for (const u of urls) {
    try {
      const parsed = new URL(u)
      if (parsed.protocol !== 'https:') continue
      const host = parsed.host.toLowerCase()
      const list = byHost.get(host) || []
      if (!list.includes(parsed.toString())) list.push(parsed.toString())
      byHost.set(host, list)
    } catch {
      // not a URL: skip it
    }
  }

  const results: Array<{ host: string; count: number; status: number | 'error' }> = []
  for (const [host, list] of Array.from(byHost.entries())) {
    const urlList = list.slice(0, MAX_URLS)
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host,
          key: INDEXNOW_KEY,
          keyLocation: `https://${host}${INDEXNOW_KEY_PATH}`,
          urlList,
        }),
        signal: AbortSignal.timeout(5000),
      })
      // 200 and 202 are both success (202: key not checked yet).
      if (r.status >= 400) console.error(`[indexnow] ${host}: HTTP ${r.status}`)
      results.push({ host, count: urlList.length, status: r.status })
    } catch (e) {
      console.error(`[indexnow] ${host}: ping failed (non-fatal)`, e)
      results.push({ host, count: urlList.length, status: 'error' })
    }
  }
  return results
}

/**
 * Every public page of one published customer site, on its real address (its
 * live custom domain when it has one, else slug.beynoun.com). The same list
 * the site's sitemap.xml gives.
 */
export async function customerSiteUrls(slug: string): Promise<string[]> {
  const base = await siteBaseUrl(slug).catch(() => publicSiteUrl(slug))
  let pages: Array<{ slug: string }> = [{ slug: '' }]
  try {
    const { data } = await createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    )
      .from('themes')
      .select('content, template_type')
      .ilike('slug', slug)
      .eq('is_published', true)
      .maybeSingle()
    if (!data) return []
    const businessType =
      (data.content && typeof data.content === 'object' && (data.content as any).business_type) ||
      data.template_type || ''
    const list = pagesFor(businessType, nicheOf(data.content, businessType))
    if (list.length) pages = list
  } catch {
    // home only
  }
  return pages.map((p) => (p.slug ? `${base}/${p.slug}` : `${base}/`))
}
