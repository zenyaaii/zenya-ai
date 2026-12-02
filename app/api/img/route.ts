import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { isResizable, SITE_IMAGE_WIDTH } from '@/lib/site-images'

export const runtime = 'nodejs'

const WIDTHS = new Set([SITE_IMAGE_WIDTH])
const MAX_BYTES = 15 * 1024 * 1024

/**
 * GET /api/img?w=1200&u=<theme-uploads photo>
 *
 * Resizes a customer photo from our own storage bucket to WebP at a fixed
 * width, and lets the CDN keep the result. Only our bucket and only the
 * widths in WIDTHS are served, so this cannot be used as an open proxy or to
 * fill the cache with arbitrary sizes. Any failure sends the visitor to the
 * original, so a photo never goes missing.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const src = searchParams.get('u') || ''
  const w = Number(searchParams.get('w'))
  if (!isResizable(src) || !WIDTHS.has(w)) {
    return new NextResponse('bad request', { status: 400 })
  }

  try {
    const res = await fetch(src, { cache: 'no-store' })
    if (!res.ok) return new NextResponse('not found', { status: res.status === 404 ? 404 : 502 })
    const len = Number(res.headers.get('content-length') || 0)
    if (len > MAX_BYTES) return NextResponse.redirect(src, 307)
    const input = Buffer.from(await res.arrayBuffer())
    if (input.length > MAX_BYTES) return NextResponse.redirect(src, 307)

    const out = await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer()

    return new NextResponse(new Uint8Array(out), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=31536000',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return NextResponse.redirect(src, 307)
  }
}
