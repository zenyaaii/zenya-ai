'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import { useT } from '@/components/i18n/LocaleProvider'
import { useDashboardPath } from './useDashboardPath'
import { NotificationsBell, type BellItem } from './NotificationsBell'
import { whenLabel } from '@/components/dashboard/screens/reviews'
import { INTRO_REPLAY_EVENT } from './intro/DashIntro'
import { siteUrl } from '@/lib/portal-urls'
import { Ic, useV6 } from './v6/ui'
import { useSite } from './v6/site'

/**
 * The end of the dashboard's top bar: the bell and the account button, as
 * the v6 design draws them. The frame (v6/Frame) draws the bar itself, the
 * site switcher, search and the theme switch; these are the parts that need
 * the signed-in user.
 */
/** A booking still waiting on the owner, as the bell and the live alert need it. */
export type NewBooking = { id: string; theme_id: string; name: string; created_at: string }

/** «حجز جديد» / «حجزان جديدان» / «3 حجوزات جديدة» / «11 حجزًا جديدًا» */
export const bookingsWord = (n: number) => (n === 1 ? 'حجز جديد' : n === 2 ? 'حجزان جديدان' : n <= 10 ? `${n} حجوزات جديدة` : `${n} حجزًا جديدًا`)

/** How often an open dashboard asks for new bookings. */
const POLL_MS = 45_000

export default function TopTools({
  user, plan, demo,
}: {
  user: { id: string; email?: string | null; user_metadata?: any } | null
  /** The plan's short name for the pill in the account popover: «Pro». */
  plan?: { label: string; tone: 'ok' | 'acc' | '' } | null
  /** The demo's sample owner: no account behind it, and its rows switch views. */
  demo?: { name: string; email: string; bell: BellItem[]; go: (page: string) => void; bookings?: NewBooking[]; arrive?: NewBooking }
}) {
  const router = useRouter()
  const { pathname, linkTo } = useDashboardPath()
  const supabase = createClient()
  const t = useT()
  const { openPop, closePop, dark, toggleTheme, toast } = useV6()

  // The bell: sites whose daily Google check found reviews the owner has not seen.
  const [news, setNews] = useState<{ id: string; name: string; count: number; at: string | null }[]>([])
  useEffect(() => {
    if (!user) return
    fetch('/api/reviews/new').then((r) => (r.ok ? r.json() : { sites: [] })).then((d) => setNews(d.sites || [])).catch(() => {})
  }, [user, pathname])

  // And a site Beynoun handed over to this account, until the owner answers it.
  const [handover, setHandover] = useState<{ token: string; site: string; host: string; plan: string; sent_at?: string; done?: boolean } | null>(null)
  useEffect(() => {
    if (!user) return
    fetch('/api/handover').then((r) => (r.ok ? r.json() : null)).then((d) => setHandover(d?.handover || null)).catch(() => {})
  }, [user, pathname])

  // And notices from Beynoun with a link, until the owner opens them.
  const [notices, setNotices] = useState<{ id: string; title: string; body: string | null; href: string | null; created_at: string }[]>([])
  useEffect(() => {
    if (!user) return
    fetch('/api/notices').then((r) => (r.ok ? r.json() : { notices: [] })).then((d) => setNotices(d.notices || [])).catch(() => {})
  }, [user, pathname])

  // And bookings waiting on the owner, on every site. While the dashboard is
  // open it asks again every 45 seconds (and when the tab comes back), and a
  // booking it has not seen before is announced: a toast with «افتح», and
  // the tab's title counts them while the owner is looking elsewhere.
  const site = useSite()
  const nameOf = (id: string) => site?.themes?.find((t) => t.id === id)?.product_name || 'موقعك'
  const [bks, setBks] = useState<NewBooking[]>(demo?.bookings || [])
  const seen = useRef<Set<string> | null>(null)
  const away = useRef(0)
  const baseTitle = useRef('')
  const openBooking = useCallback((themeId: string) => {
    if (demo) { site?.setSiteId(themeId); demo.go('bookings'); return }
    site?.setSiteId(themeId)
    router.push(linkTo(`/dashboard/bookings?site=${themeId}`))
  }, [demo, site, router, linkTo])
  const take = useCallback((list: NewBooking[]) => {
    setBks(list)
    const before = seen.current
    seen.current = new Set(list.map((b) => b.id))
    if (!before) return
    const mineIds = new Set((site?.themes || []).map((t) => t.id))
    const fresh = list.filter((b) => !before.has(b.id) && mineIds.has(b.theme_id))
    if (!fresh.length) return
    const b = fresh[0]
    toast(fresh.length === 1 ? `حجز جديد من ${b.name.trim().split(/\s+/)[0]}\n${nameOf(b.theme_id)}` : `${bookingsWord(fresh.length)} وصلت الآن`, { icon: 'cal', go: { label: 'افتح', run: () => openBooking(b.theme_id) } })
    if (document.hidden) {
      away.current += fresh.length
      if (!baseTitle.current) baseTitle.current = document.title.replace(/^\(\d+\) /, '')
      document.title = `(${away.current}) ${baseTitle.current}`
    }
  }, [toast, openBooking]) // eslint-disable-line react-hooks/exhaustive-deps
  // The timer below outlives renders; it always calls the latest take, which
  // knows the owner's sites as they are now.
  const takeRef = useRef(take)
  takeRef.current = take
  useEffect(() => {
    if (!user || demo) return
    let dead = false
    const load = () => {
      supabase.from('site_bookings').select('id, theme_id, name, created_at')
        .eq('is_bot', false).eq('status', 'new').order('created_at', { ascending: false }).limit(200)
        .then(({ data }) => { if (!dead && data) takeRef.current((data as any[]).map((r) => ({ ...r, id: String(r.id) }))) }, () => {})
    }
    load()
    // It keeps asking while the tab is in the background too: that is when
    // the title's count tells the owner a booking came.
    const t = setInterval(load, POLL_MS)
    const vis = () => {
      if (document.hidden) return
      if (baseTitle.current) { document.title = baseTitle.current; baseTitle.current = ''; away.current = 0 }
    }
    document.addEventListener('visibilitychange', vis)
    return () => { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [user, demo, pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  // The demo: one booking lands a few seconds after the page opens.
  useEffect(() => {
    if (!demo?.arrive) return
    take(demo.bookings || [])
    const t = setTimeout(() => take([demo.arrive!, ...(demo.bookings || [])]), 3500)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function answerYes() {
    if (!handover) return
    const r = await fetch(`/api/handover/${encodeURIComponent(handover.token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: 'yes' }),
    }).catch(() => null)
    if (r?.ok) setHandover({ ...handover, done: true })
  }

  const handoverItems: BellItem[] = handover ? [{
    id: `handover-${handover.token}`,
    title: `موقع «${handover.site}» أصبح في حسابك`,
    site: handover.site,
    when: whenLabel(handover.sent_at, ''),
    handover: {
      host: handover.host,
      plan: handover.plan,
      done: handover.done,
      onYes: answerYes,
      noHref: siteUrl(`/handover/${encodeURIComponent(handover.token)}?a=no`),
    },
  }] : []

  const noticeItems: BellItem[] = notices.map((n) => ({
    id: `notice-${n.id}`,
    title: n.title,
    site: n.body || 'من فريق بينون',
    when: whenLabel(n.created_at, ''),
    href: n.href || undefined,
    external: true,
    kind: 'notice',
    onOpen: () => {
      fetch(`/api/notices/${encodeURIComponent(n.id)}`, { method: 'POST' }).catch(() => {})
      setNotices((all) => all.filter((x) => x.id !== n.id))
    },
  }))

  // Only the owner's own sites: an admin account can read other bookings.
  const own = new Set((site?.themes || []).map((t) => t.id))
  const bySite = new Map<string, NewBooking[]>()
  for (const b of bks) if (own.has(b.theme_id)) bySite.set(b.theme_id, [...(bySite.get(b.theme_id) || []), b])
  const bookingItems: BellItem[] = [...bySite.entries()].map(([id, list]) => ({
    id: `bk-${id}`,
    title: list.length === 1 ? `حجز جديد من ${list[0].name}` : `${bookingsWord(list.length)} تنتظر تأكيدك`,
    site: nameOf(id),
    when: whenLabel(list[0].created_at, ''),
    kind: 'booking' as const,
    ...(demo ? {} : { href: linkTo(`/dashboard/bookings?site=${id}`) }),
    onOpen: () => site?.setSiteId(id),
    ...(demo ? { onOpen: () => openBooking(id) } : {}),
  }))

  const bellItems: BellItem[] = demo ? [...bookingItems, ...demo.bell] : [...handoverItems, ...bookingItems, ...noticeItems, ...news.map((s) => ({
    id: s.id,
    title: s.count === 1 ? 'تقييم جديد من Google' : s.count === 2 ? 'تقييمان جديدان من Google' : `${s.count} تقييمات جديدة من Google`,
    site: s.name,
    when: whenLabel(s.at || undefined, ''),
    href: linkTo(`/dashboard/reviews?site=${s.id}`),
  }))]

  const fullName = (demo?.name ?? user?.user_metadata?.full_name) as string | undefined
  const firstName = fullName?.split(' ')[0]
  const email = demo?.email ?? user?.email ?? ''
  const initial = (firstName || email)[0]?.toUpperCase() || '?'

  async function signOut() {
    closePop()
    if (demo) return toast('هذه نسخة تجريبية، لا حساب لتخرج منه', { ok: false })
    await supabase.auth.signOut()
    try {
      localStorage.removeItem('zenya_email')
      localStorage.removeItem('zenya_last_email')
    } catch {}
    router.push('/')
    router.refresh()
  }

  const account = (
    <>
      <div className="who">
        <span className="me" aria-hidden>{initial}</span>
        <span className="trunc" style={{ flex: 1 }}><b>{fullName || t.nav.yourAccount}</b><span className="trunc">{email}</span></span>
        {plan && <span className={`pill ${plan.tone}`}>{plan.label}</span>}
      </div>
      <hr />
      {demo ? (
        <>
          <button className="pi" onClick={() => { closePop(); demo.go('settings') }}><span className="tile"><Ic n="settings" /></span><span className="tx"><b>الإعدادات</b></span></button>
          <button className="pi" onClick={() => { closePop(); demo.go('billing') }}><span className="tile"><Ic n="card" /></span><span className="tx"><b>الفوترة والباقة</b></span></button>
        </>
      ) : (
        <>
          <Link className="pi" href={linkTo('/dashboard/settings')} onClick={() => closePop()}><span className="tile"><Ic n="settings" /></span><span className="tx"><b>الإعدادات</b></span></Link>
          <Link className="pi" href={linkTo('/dashboard/billing')} onClick={() => closePop()}><span className="tile"><Ic n="card" /></span><span className="tx"><b>الفوترة والباقة</b></span></Link>
        </>
      )}
      <button className="pi" onClick={() => { closePop(); toggleTheme() }}><span className="tile"><Ic n={dark ? 'sun' : 'moon'} /></span><span className="tx"><b>{dark ? 'الوضع الفاتح' : 'الوضع الليلي'}</b></span></button>
      <button className="pi" onClick={() => { closePop(); window.dispatchEvent(new Event('v6:help')) }}><span className="tile"><Ic n="help" /></span><span className="tx"><b>المساعدة والإبلاغ عن مشكلة</b></span></button>
      <button className="pi" onClick={() => { closePop(); window.dispatchEvent(new Event(INTRO_REPLAY_EVENT)) }}><span className="tile"><Ic n="sparkle" /></span><span className="tx"><b>{t.intro.replay}</b></span></button>
      <hr />
      <button className="pi" onClick={signOut}><span className="tile bad"><Ic n="logout" /></span><span className="tx"><b>{t.accounts.signOut}</b></span></button>
    </>
  )

  return (
    <>
      {/* Notifications: a site handed over to this account, and new Google reviews. */}
      <NotificationsBell items={bellItems} label={t.nav.notifications} />
      <button
        className="me press" data-tour="account" aria-label={t.nav.accountMenu}
        aria-haspopup="true" aria-expanded="false"
        onClick={(e) => openPop(e.currentTarget, account, 300)}
      >
        {initial}
      </button>
    </>
  )
}
