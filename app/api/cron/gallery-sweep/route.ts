import { NextRequest, NextResponse } from 'next/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { extractImageUrls } from '@/lib/extract-image-urls'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BUCKET = 'theme-uploads'
const DAYS = 15
/** Rows per run; the next day takes the rest. */
const LIMIT = 500

function adminDb() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

/**
 * GET /api/cron/gallery-sweep — daily.
 *
 * A site deleted WITHOUT «احذف صوره معه» leaves its photos in the owner's
 * gallery, marked with orphaned_at (app/api/themes/[id] DELETE). After 15
 * days this sweep looks at each marked photo again, against every site the
 * owner has NOW:
 *   • used by a site again → the mark is cleared, the photo stays for good;
 *   • still unused         → the storage object and the gallery row go.
 * The check is made at sweep time, not at delete time, so a photo the owner
 * put on a new site during the 15 days is never taken.
 *
 * Auth: Bearer CRON_SECRET (Vercel sends it); the Vercel cron user agent
 * only when no secret is set.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET || ''
  const bearerOk = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  const uaOk = !secret && (req.headers.get('user-agent') || '').includes('vercel-cron')
  if (!bearerOk && !uaOk) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const db = adminDb()
  const cutoff = new Date(Date.now() - DAYS * 864e5).toISOString()
  const { data: rows, error } = await db
    .from('gallery_images')
    .select('id, user_id, url, path')
    .not('orphaned_at', 'is', null)
    .lte('orphaned_at', cutoff)
    .order('orphaned_at', { ascending: true })
    .limit(LIMIT)
  if (error) return NextResponse.json({ error: 'db_error', details: error.message }, { status: 500 })

  const byUser = new Map<string, { id: string; url: string; path: string | null }[]>()
  for (const r of rows || []) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r])

  let deleted = 0, kept = 0, failed = 0
  for (const [userId, list] of byUser) {
    // Every photo any of this owner's sites uses today.
    const { data: themes, error: tErr } = await db.from('themes').select('content').eq('user_id', userId)
    if (tErr) { failed += list.length; continue } // never delete on a failed read
    const inUse = new Set<string>()
    for (const t of themes || []) for (const u of extractImageUrls((t as any).content)) inUse.add(u)

    const back = list.filter((r) => inUse.has(r.url))
    // Only files under the owner's own folder (app/api/upload) are ours to
    // remove; a row pointing anywhere else is left alone, file and row.
    const gone = list.filter((r) => !inUse.has(r.url) && (!r.path || r.path.startsWith(`${userId}/`)))

    if (back.length) {
      const { error: e } = await db.from('gallery_images').update({ orphaned_at: null }).in('id', back.map((r) => r.id))
      if (e) failed += back.length; else kept += back.length
    }
    if (gone.length) {
      // Storage first: a row left behind can be swept tomorrow, a row
      // deleted over a file that failed to go would leave the file forever.
      const paths = gone.map((r) => r.path).filter((p): p is string => !!p)
      if (paths.length) {
        const { error: sErr } = await db.storage.from(BUCKET).remove(paths)
        if (sErr) { failed += gone.length; continue }
      }
      const { error: e } = await db.from('gallery_images').delete().eq('user_id', userId).in('id', gone.map((r) => r.id))
      if (e) failed += gone.length; else deleted += gone.length
    }
  }

  return NextResponse.json({ ok: true, checked: rows?.length || 0, deleted, kept, failed })
}
