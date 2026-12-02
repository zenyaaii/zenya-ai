/**
 * Customer photos on a published site, served at phone size.
 *
 * Uploads and lead-build photos sit in Supabase storage at full camera size
 * (often 300 KB+ each), and a template draws a dozen of them. On a phone that
 * put the largest element of a restaurant page at ~12 s; the same page with
 * every photo at 1200 px WebP drew in ~1.9 s with no visible loss (Anas picked
 * this, option «أ», 2026-12-02).
 *
 * PublicSiteBody passes the template content through siteImages(), which
 * points every theme-uploads photo at /api/img. Only the rendered page is
 * rewritten: JSON-LD, Open Graph and the editor keep the original address.
 */
export const SITE_IMAGE_WIDTH = 1200

const STORAGE_PATH = '/storage/v1/object/public/theme-uploads/'
const RASTER = /\.(jpe?g|png|webp)$/i

function storageOrigin(): string | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin
  } catch {
    return null
  }
}

/** True for a photo in our own theme-uploads bucket that is worth resizing. */
export function isResizable(url: string, origin = storageOrigin()): boolean {
  if (!origin || typeof url !== 'string' || url.length > 600) return false
  try {
    const u = new URL(url)
    return u.origin === origin && u.pathname.startsWith(STORAGE_PATH) && RASTER.test(u.pathname) && !u.search
  } catch {
    return false
  }
}

export function resizedUrl(url: string, w = SITE_IMAGE_WIDTH): string {
  return `/api/img?w=${w}&u=${encodeURIComponent(url)}`
}

/** Deep copy of `value` with every resizable photo URL pointed at /api/img. */
export function siteImages<T>(value: T): T {
  const origin = storageOrigin()
  if (!origin) return value
  const walk = (v: any): any => {
    if (typeof v === 'string') return isResizable(v, origin) ? resizedUrl(v) : v
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out: Record<string, any> = {}
      for (const k of Object.keys(v)) out[k] = walk(v[k])
      return out
    }
    return v
  }
  return walk(value)
}
