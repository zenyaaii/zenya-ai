import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { lookupOwnTheme, PublicSiteBody } from '@/lib/public-site'

/**
 * The first screen of one of the owner's sites, draft or published, for the
 * phone on the dashboard's home (components/app/v6/Home, LivePhone). The
 * browser draws it at a phone's width, so it is as sharp as the site itself.
 *
 * Owner only: no session, or a site that is not theirs, is a 404. It records
 * no visit, is never indexed, and is served on the dashboard's own host
 * (/preview passes through there), so the dashboard may frame it.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'معاينة الموقع',
  robots: { index: false, follow: false, nocache: true },
}

export default async function SiteFramePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) notFound()
  const theme = await lookupOwnTheme(id, user.id)
  if (!theme) notFound()
  return <PublicSiteBody theme={theme} view="home" still />
}
