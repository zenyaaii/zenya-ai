import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-guard'
import { serviceClient } from '@/lib/handover'

export const dynamic = 'force-dynamic'

/**
 * One first-screen shot of one site from one checker run (admin only).
 * GET ?run=<uuid>&site=<id>&w=390|1440 → image/jpeg. A run's shots never
 * change, so the browser may keep them.
 */
export async function GET(req: NextRequest) {
  const deny = await requireAdmin(); if (deny) return deny
  const p = req.nextUrl.searchParams
  const run = p.get('run') ?? '', site = p.get('site') ?? '', w = Number(p.get('w'))
  if (!/^[0-9a-f-]{36}$/i.test(run) || !site || site.length > 200 || ![390, 1440].includes(w)) {
    return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 })
  }
  const { data, error } = await serviceClient().from('qa_shots').select('jpeg').eq('run_id', run).eq('site_id', site).eq('width', w).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return new NextResponse(new Uint8Array(Buffer.from(data.jpeg as string, 'base64')), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=604800, immutable' },
  })
}
