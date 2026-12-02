import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-guard'
import { serviceClient } from '@/lib/handover'
import type { CheckSite } from '@/components/dashboard/admin/Checks'

export const dynamic = 'force-dynamic'

/**
 * «الفحص» (admin only): the last run of «فاحص بينون» — every site it opened,
 * its scores and what it found. Written by scripts/qa/publish-run.mjs; the
 * first-screen shots are served one at a time by ./shot.
 *
 * GET → { run: { id, at, source, sites } | null }
 */
export async function GET() {
  const deny = await requireAdmin(); if (deny) return deny
  const db = serviceClient()
  const { data: run, error } = await db.from('qa_runs').select('id,at,source,sites').order('at', { ascending: false }).limit(1).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!run) return NextResponse.json({ run: null })

  const { data: shots } = await db.from('qa_shots').select('site_id,width').eq('run_id', run.id)
  const has = new Set((shots ?? []).map((s) => `${s.site_id}|${s.width}`))
  const shotUrl = (site: string, w: string) => `/api/admin/checks/shot?run=${run.id}&site=${encodeURIComponent(site)}&w=${w}`
  const sites = ((run.sites ?? []) as CheckSite[]).map((s) => ({
    ...s,
    shots: Object.fromEntries(['390', '1440'].filter((w) => has.has(`${s.id}|${w}`)).map((w) => [w, shotUrl(s.id, w)])),
  }))
  return NextResponse.json({ run: { id: run.id, at: run.at, source: run.source, sites } })
}
