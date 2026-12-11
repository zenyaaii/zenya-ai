'use client'

/**
 * The candidate dashboard's shell. See page.tsx for why this route exists and
 * what is real in it; views.tsx hands the v6 pages their sample data and
 * data.ts holds the fixtures.
 *
 * TEN SURFACES, ONE PAGE. The side menu switches the view rather than
 * navigating, so the whole dashboard can be read here without an account.
 *
 * ── ONE FRAME WITH THE PRODUCT ────────────────────────────────────────────
 * The side menu, the top bar, the phone dock and its "More" sheet, search,
 * the site switcher and the light/dark switch are components/app/v6/Frame —
 * the same frame AppShell draws, in the v6 design's own stylesheet. Home and
 * Analytics are the product's v6 pages too (V6Home, V6Analytics): Home gets
 * the sample numbers as props, Analytics reads the same API paths the real
 * page reads and data.ts answers them.
 *
 * ── dir ───────────────────────────────────────────────────────────────────
 * dir="rtl" is hardcoded: the candidate set is Arabic-only copy.
 *
 * ── NOTHING HERE IS A DOOR INTO THE PRODUCT ───────────────────────────────
 * No link to the real dashboard, no sign-in. «عدّل الموقع» opens the editor
 * demo, the account menu's rows switch views, and sign-out says there is no
 * account. The one outbound link is the marketing apex.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { move, tappedCard } from '@/components/app/v6/motion'
import { DASHBOARD_CSS } from '@/components/app/dashboard-style'
import { dashFont } from '@/components/app/dash-font'
import TopTools from '@/components/app/TopTools'
import Frame from '@/components/app/v6/Frame'
import V6Home, { type StartStep, type V6HomeProps } from '@/components/app/v6/Home'
import V6Analytics, { type AnalyticsGet } from '@/components/app/v6/Analytics'
import { SiteCtx, frameSites, type AccountSites } from '@/components/app/v6/site'
import { PAGE_ROUTE, buildPages, type PageKey } from '@/components/app/frame/nav'
import { useT } from '@/components/i18n/LocaleProvider'
import DashIntro from '@/components/app/intro/DashIntro'
import type { ThemeRow } from '@/components/dashboard/site-kinds'
import type { TMetric, TRange } from '@/components/dashboard/screens/traffic'
import '@/components/app/v6/v6.css'
import '@/components/app/v6/v6-frame.css'
import {
  BillingView, BookingsView, DomainsView, GalleryView, ReviewsView, SeoView, SettingsView, SitesView,
} from './views'
import { GSC_TOTALS, HOME_TODAY, SITES, demoAnalyticsGet, demoTraffic } from './data'

type ViewKey = PageKey
/** One step in the demo's history: which view, which card opened it, where it was scrolled. */
type NavEntry = { n: number; view: ViewKey; from: number | null; scroll?: number }
const VIEWS = Object.keys(PAGE_ROUTE) as ViewKey[]

/** The views are one page, so ?view= gives each one an address. It is read
 *  once on mount; each switch pushes a history entry, so Back walks back. */
function viewFromLocation(): ViewKey {
  if (typeof window === 'undefined') return 'home'
  const v = new URLSearchParams(window.location.search).get('view')
  return VIEWS.includes(v as ViewKey) ? (v as ViewKey) : 'home'
}

/* The fixture sites carry a label, not a template id. */
const KIND: Record<string, string> = {
  'مطعم': 'restaurant', 'تطبيق': 'atlas', 'عافية': 'wellness', 'أزياء': 'lookbook', 'شوبيفاي': 'collective',
}
const UPDATED: Record<string, string> = { s1: '28 أكتوبر', s2: '24 أكتوبر', s3: '16 أكتوبر', s4: '30 سبتمبر', s5: '30 أغسطس' }

/** The sample sites as the account's rows, so the frame's switcher and the
 *  analytics page read them exactly as they read a real account's. */
const THEMES: ThemeRow[] = SITES.map((s) => ({
  id: s.id,
  product_name: s.name,
  created_at: '2026-08-01T10:00:00Z',
  is_published: s.live,
  slug: s.host ? s.host.split('.')[0] : null,
  template_type: KIND[s.kind] || null,
  content: KIND[s.kind] && KIND[s.kind] !== 'collective' ? { hero: { image: `/theme-previews/thumb/${KIND[s.kind]}.webp` } } : null,
}))

export default function DashboardDemoView() {
  const [view, setView] = useState<ViewKey>('home')
  const t = useT()
  const [more, setMore] = useState(false)
  const [siteId, setSiteId] = useState('s1')
  useEffect(() => { const q = sampleQ('site'); if (q) setSiteId(q) }, [])
  /** ?intro opens the dashboard tour, so it can be seen without an account. */
  const [intro, setIntro] = useState(false)

  useEffect(() => {
    const v = viewFromLocation()
    if (v !== 'home') setView(v)
    if (new URLSearchParams(window.location.search).has('intro')) setIntro(true)
  }, [])

  /* Moving between views. SAMPLE (item 10): each move is a history entry, so
   * Back walks back through them and lands where you were; ?nav=a|b|c picks
   * how the move looks (components/app/v6/motion.ts). */
  const viewRef = useRef(view)
  viewRef.current = view
  const order = useRef<string[]>([])
  const entry = useRef<NavEntry>({ n: 0, view: 'home', from: null })
  const dirOf = (a: string, b: string) => Math.sign(order.current.indexOf(b) - order.current.indexOf(a))

  useEffect(() => {
    const nav = sampleQ('nav')
    if (nav) document.documentElement.dataset.nav = nav
    const first: NavEntry = { n: 0, view: viewFromLocation(), from: null }
    entry.current = first
    window.history.replaceState({ ...window.history.state, v6nav: first }, '')
    const onPop = (e: PopStateEvent) => {
      const st = (e.state?.v6nav as NavEntry | undefined) || { n: 0, view: viewFromLocation(), from: null }
      const leaving = entry.current
      const back = st.n < leaving.n
      entry.current = st
      setMore(false)
      move({
        apply: () => setView(st.view),
        back,
        dir: dirOf(viewRef.current, st.view),
        returnTo: back ? leaving.from : null,
        scroll: st.scroll || 0,
      })
    }
    window.addEventListener('popstate', onPop)
    return () => { window.removeEventListener('popstate', onPop); delete document.documentElement.dataset.nav }
  }, [])

  /** 'analytics:search' opens a tab; 'analytics:day1' opens yesterday by hour. */
  const go = useCallback((to: string) => {
    const [v, sub] = to.split(':') as [ViewKey, string | undefined]
    if (!VIEWS.includes(v)) return
    setMore(false)
    if (v === viewRef.current && !sub) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    const url = new URL(window.location.href)
    if (v === 'home') url.searchParams.delete('view')
    else url.searchParams.set('view', v)
    url.searchParams.delete('tab')
    url.searchParams.delete('range')
    url.searchParams.delete('back')
    if (v === 'analytics' && sub) {
      if (sub.startsWith('day')) { url.searchParams.set('range', 'day'); url.searchParams.set('back', sub.slice(3) || '0') }
      else url.searchParams.set('tab', sub)
    }
    const card = tappedCard()
    // This page keeps where it was scrolled, for Back.
    window.history.replaceState({ ...window.history.state, v6nav: { ...entry.current, scroll: window.scrollY } }, '')
    const next: NavEntry = { n: entry.current.n + 1, view: v, from: card ? card.i : null }
    entry.current = next
    window.history.pushState({ v6nav: next }, '', url)
    move({ apply: () => setView(v), dir: dirOf(viewRef.current, v), card })
  }, [])

  const sites: AccountSites = useMemo(
    () => ({ themes: THEMES, domains: [], siteId, setSiteId, reload: () => {} }),
    [siteId],
  )
  const pages = buildPages(t, view, (k) => ({ onSelect: () => go(k) }), { bookings: siteId === 's1' ? 2 : 0, reviews: siteId === 's3' ? 2 : 0 })
  order.current = pages.map((p) => p.key)

  return (
    <div dir="rtl" className={`zy-app ${dashFont.variable}`}>
      <style dangerouslySetInnerHTML={{ __html: DASHBOARD_CSS }} />
      <SiteCtx.Provider value={sites}>
        <Frame
          dir="rtl"
          pages={pages}
          title={pages.find((p) => p.active)?.label || ''}
          home={{ onSelect: () => go('home') }}
          newSite={{ onSelect: () => go('sites') }}
          sites={frameSites(THEMES, []).map((x) => ({ ...x, fresh: x.id === 's1' ? 2 : 0 }))}
          siteId={siteId}
          onSite={setSiteId}
          go={go}
          tools={
            <TopTools
              user={null}
              plan={{ label: 'Pro', tone: 'ok' }}
              demo={{
                name: 'نادية العامري',
                email: 'nadia@almadina.co',
                go,
                bookings: [
                  { id: '1', theme_id: 's1', name: 'سارة الحمادي', created_at: new Date(Date.now() - 18 * 6e4).toISOString() },
                  { id: '2', theme_id: 's1', name: 'ليلى منصور', created_at: new Date(Date.now() - 95 * 6e4).toISOString() },
                ],
                arrive: { id: '9', theme_id: 's1', name: 'ريم الزعابي', created_at: new Date().toISOString() },
                bell: [{ id: 'r1', title: 'تقييمان جديدان من Google', site: 'واحة العافية', when: 'اليوم 9:12 ص', onOpen: () => { setSiteId('s3'); go('reviews') } }],
              }}
            />
          }
          help={{ email: 'nadia@almadina.co', onSend: () => new Promise<void>((r) => setTimeout(r, 700)) }}
          moreOpen={more}
          setMoreOpen={setMore}
          legacy={false}
          pageKey={view}
        >
          {view === 'home' && <HomeView siteId={siteId} go={go} />}
          {view === 'analytics' && <V6Analytics get={demoAnalyticsGet as AnalyticsGet} demo nav={go} />}
          {view === 'sites' && <SitesView siteId={siteId} setSiteId={setSiteId} go={go} />}
          {view === 'gallery' && <GalleryView />}
          {view === 'bookings' && <BookingsView go={go} siteId={siteId} setSiteId={setSiteId} />}
          {view === 'reviews' && <ReviewsView siteId={siteId} setSiteId={setSiteId} />}
          {view === 'seo' && <SeoView siteId={siteId} setSiteId={setSiteId} go={go} />}
          {view === 'domains' && <DomainsView siteId={siteId} />}
          {view === 'billing' && <BillingView />}
          {view === 'settings' && <SettingsView />}

          <p className="t-small" style={{ textAlign: 'center', padding: '28px 8px 8px', maxWidth: 640, marginInline: 'auto' }}>
            نسخة تجريبية من لوحة التحكم. الأرقام والمواقع والحجوزات هنا كلها بيانات
            تجريبية، ولا تسجّل هذه الصفحة دخول أحد ولا تقرأ حسابًا حقيقيًا.
          </p>
        </Frame>
      </SiteCtx.Provider>
      <DashIntro startOpen={intro} setMore={setMore} />
    </div>
  )
}

/** Home, on the sample account: the v6 page with the fixtures as its props. */
function HomeView({ siteId, go }: { siteId: string; go: (to: string) => void }) {
  const s = SITES.find((x) => x.id === siteId) || SITES[0]
  const kind = KIND[s.kind]
  const [metric, setMetric] = useState<Extract<TMetric, 'views' | 'visitors' | 'events'>>('views')
  const [range, setRange] = useState<TRange>('30d')
  const [day, setDay] = useState(0)
  const traffic = useMemo(() => (s.live ? demoTraffic(range, day) : null), [s.live, range, day])
  const week = useMemo(() => demoTraffic('7d', 0).totals.visitors, [])
  // «ابدأ من هنا» on the sample account: ticks live for this visit only.
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const to = (v: string) => ({ onSelect: () => go(v) })
  const main = s.id === 's1'
  const book = (b: (typeof HOME_TODAY.list)[number] | (typeof HOME_TODAY.tomorrow)[number]) => ({
    id: b.id, time: b.time, name: b.name, people: b.people,
    status: b.status === 'confirmed' ? 'ok' as const : 'new' as const, hasNote: 'hasNote' in b && !!b.hasNote,
  })
  const props: V6HomeProps = {
    name: 'نادية',
    site: {
      id: s.id, name: s.name, live: s.live, host: s.host, url: s.host ? `https://${s.host}` : null,
      updated: UPDATED[s.id] || '', kind: s.kind,
      cover: kind && kind !== 'collective' ? `/theme-previews/phone/${kind}.webp` : null,
      edit: { href: '/demo/editor' }, preview: {},
      ...demoPhone(s.id),
    },
    newBookings: main ? 2 : 0,
    visitors7: s.live ? week : null,
    traffic, metric, onMetric: setMetric, range, onRange: setRange, day, onDay: setDay,
    today: main ? { list: HOME_TODAY.list.map(book), tomorrow: HOME_TODAY.tomorrow.map(book), week: HOME_TODAY.week } : { list: [], tomorrow: [], week: 0 },
    domain: main ? { host: 'almadina.ae', own: true, live: true } : s.host ? { host: s.host, own: false, live: true } : null,
    google: main ? { clicks: GSC_TOTALS.clicks, position: 1.2, query: 'مطعم المدينة' } : 'connect',
    reviews: main ? { rating: 4.7, count: 128, fresh: 1 } : 'add',
    start: ticks.hide ? null : { edited: !!ticks.edit, domain: main ? 'live' : null, shared: !!ticks.share },
    onStart: (step: StartStep) => setTicks((x) => ({ ...x, [step]: true })),
    launch: [
      { label: 'أنشئ موقعك', done: true },
      { label: 'خصّص محتواك', done: true },
      { label: 'انشر موقعك', done: s.live },
      { label: 'اربط نطاقك', done: false },
    ],
    links: {
      bookings: to('bookings'), analyticsDay1: to('analytics:day1'), analyticsSearch: to('analytics:search'),
      gallery: to('gallery'), seo: to('seo'), domains: to('domains'), reviews: to('reviews'),
      newSite: to('sites'), publish: to('sites'),
    },
  }
  return <V6Home {...props} />
}

/* ---- ?site= opens the demo on one of its sites ---- */
function sampleQ(k: string): string | undefined {
  if (typeof window === 'undefined') return undefined
  return new URLSearchParams(window.location.search).get(k) || undefined
}
/** Each sample site's real first screen in the home's phone: the template
 *  demos stand in for the sites (a real account's are /preview/frame/<id>). */
const DEMO_PEEK: Record<string, string> = { s1: '/demo/restaurant', s3: '/demo/wellness', s4: '/demo/lookbook' }
function demoPhone(id: string) {
  return DEMO_PEEK[id] ? { peek: DEMO_PEEK[id] } : {}
}
