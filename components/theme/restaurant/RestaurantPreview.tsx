"use client"

import { useEffect, useMemo, useState, useRef } from 'react'
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  useScroll,
  useTransform,
  type Variants
} from 'framer-motion'
import type {
  RestaurantContent,
  RestaurantReservationProvider
} from '@/utils/restaurant/types'
import { getRestaurantPreset } from '@/utils/restaurant/presets'
import {
  TYPOGRAPHY_PRESETS,
  buildGoogleFontsUrl,
  getTypographyPreset,
} from '@/utils/restaurant/typography'
import BookingForm from '@/components/site/BookingForm'
import { useBookingContext } from '@/components/site/BookingContext'
import { shownDishPhoto } from '@/lib/dish-photos'
import GoogleWall from './GoogleWall'
import { inkOn, luminance, readableTone, rgbOf } from '@/utils/colour'
import { splitName } from '@/utils/name-split'
import { WHATSAPP } from '@/components/marketing/BrandMarks'

export type RestaurantView = 'home' | 'menu' | 'gallery' | 'visit' | 'about' | 'reviews'

/**
 * The name and the English one, apart (the build fixes of 2026-11-29). A site
 * saved before them keeps both in the name («دار الشيباني للمطاعم | Dar
 * Al-Shaibani Restaurants»): it is split here, so every place on the site
 * shows the Arabic name and the English one sits under it in the bar and the
 * footer (Anas, 2026-11-30, option «أ»). The copyright line was written with
 * the whole name, so it takes the Arabic one too.
 */
function withNames(content: RestaurantContent): RestaurantContent {
  const full = content.brand?.name || ''
  const s = splitName(full)
  if (!s.latin && !content.brand?.latin) return content
  const name = s.latin ? s.name : full
  const legal = content.footer?.legal
  return {
    ...content,
    brand: { ...content.brand, name, latin: content.brand.latin || s.latin },
    ...(s.latin && legal?.includes(full) ? { footer: { ...content.footer, legal: legal.replace(full, name) } } : {}),
  }
}

const telOf = (p: string) => p.replace(/[^\d+]/g, '')
/** A phone number inside an Arabic line, read left to right («6626 096 55 966+» before). */
const Num = ({ p }: { p: string }) => <bdi dir="ltr">{p}</bdi>
const PhoneIcon = () => <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>
const WaIcon = () => <svg viewBox={WHATSAPP.viewBox} width="18" height="18" fill="#1fae55" aria-hidden="true"><path d={WHATSAPP.path} /></svg>
const PinIcon = () => <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>

/**
 * The English name under the Arabic one: the template's body face in small
 * spaced capitals, never the heading serif (it reads as Times).
 */
function LatinName({ latin, at }: { latin?: string; at: 'nav' | 'foot' }) {
  if (!latin) return null
  const st = at === 'nav' ? { fontSize: '0.6rem', marginTop: 3 } : { fontSize: '0.66rem', marginTop: -6, marginBottom: 14 }
  return (
    <span dir="ltr" className="block max-w-full truncate text-right uppercase" style={{ fontFamily: 'var(--rb-body-font)', fontWeight: 500, lineHeight: 1.5, letterSpacing: '0.2em', color: 'var(--rb-muted)', ...st }}>
      {latin}
    </span>
  )
}

/**
 * On a phone, a bar along the bottom: call the restaurant, and the way there
 * (Anas, 2026-11-30, option «أ»: the number was only in the footer), with
 * «واتساب» between them when the owner has one (2026-12-01, option «أ»). It
 * tells the site's floating parts (the WhatsApp button, the cookie note, the
 * free plan's badge) to sit above it.
 */
/** How the call bar names the place: a café is not a restaurant (Anas, 2026-12-03). */
function placeOf(type?: string): string {
  if (type === 'cafe' || type === 'coffee_takeaway' || type === 'brunch') return 'بالمقهى'
  if (type === 'bakery' || type === 'dessert') return 'بالمحل'
  return 'بالمطعم'
}

function CallBar({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const phone = content.hours_location?.phone
  const wa = content.social_links?.whatsapp ? normaliseWhatsapp(content.social_links.whatsapp) : ''
  if (!phone && !wa) return null
  const map = content.hours_location?.map_link
  const cols = [phone, wa, map].filter(Boolean).length
  const quiet = { border: '1px solid var(--rb-border)', color: 'var(--rb-text)', fontWeight: 500 }
  return (
    <>
      <style>{'@media (max-width: 767px){:root{--zy-bottom-bar:74px}}'}</style>
      <div aria-hidden className="h-[74px] md:hidden" />
      <div
        data-section="call_bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
        style={{ background: isDark ? 'rgba(10,10,12,0.94)' : 'rgba(255,255,255,0.95)', borderColor: 'var(--rb-border)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid gap-2 px-4 py-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {phone ? (
            <a href={`tel:${telOf(phone)}`} className="inline-flex min-h-[48px] items-center justify-center gap-2 text-[0.88rem]" style={{ background: 'var(--rb-accent)', color: 'var(--rb-on-accent)', fontWeight: 600 }}>
              <PhoneIcon /> {cols === 3 ? 'اتصل' : `اتصل ${placeOf(content.brand.type)}`}
            </a>
          ) : null}
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] items-center justify-center gap-2 text-[0.88rem]" style={quiet}>
              <WaIcon /> واتساب
            </a>
          ) : null}
          {map ? (
            <a href={map} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] items-center justify-center gap-2 text-[0.88rem]" style={quiet}>
              <PinIcon /> الاتجاهات
            </a>
          ) : null}
        </div>
      </div>
    </>
  )
}

type Props = {
  content: RestaurantContent
  presetId?: string
  className?: string
  /**
   * Controlled view — when provided, parent owns which page is shown
   * and is notified of nav clicks via onViewChange. When omitted, the
   * component manages its own view state (legacy behaviour).
   */
  view?: RestaurantView
  onViewChange?: (v: RestaurantView) => void
  /**
   * Shared-editor pass-through props. Accepted for compatibility with
   * the schema-driven ThemeEditor's PreviewProps. Color overrides and
   * typography are already read off `content.color_overrides` /
   * `content.typography_preset` inside this component, so receiving
   * them as separate props is a no-op for now. Section styles are
   * applied via the editor's injected <style> block (data-section
   * scoping); this component just needs to accept the prop.
   */
  colorOverrides?: Record<string, string>
  typographyPreset?: string
  sectionStyles?: Record<string, { text_scale?: number; text_align?: 'left' | 'center' | 'right' }>
}

// Motion-Driven design system (per ui-ux-pro-max): ease-out entrances, 300-500ms,
// transform/opacity only, 30-50ms stagger, and full prefers-reduced-motion respect.
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

const HERO_IN_CSS = `@keyframes rbHeroIn{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
.rb-hero-in>div,.rb-hero-in>h1,.rb-hero-in>p{animation:rbHeroIn .5s cubic-bezier(.22,1,.36,1) both}
.rb-hero-in>:nth-child(2){animation-delay:.04s}.rb-hero-in>:nth-child(3){animation-delay:.1s}
.rb-hero-in>:nth-child(4){animation-delay:.16s}.rb-hero-in>:nth-child(5){animation-delay:.22s}
@media (prefers-reduced-motion:reduce){.rb-hero-in>div,.rb-hero-in>h1,.rb-hero-in>p{animation:none}}`

function useMotionKit() {
  const reduce = useReducedMotion()

  const reveal: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 28 },
    show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE_OUT } }
  }

  const staggerParent: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0 : 0.06, delayChildren: reduce ? 0 : 0.04 } }
  }

  const staggerChild: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 22 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } }
  }

  const viewport = { once: true, amount: 0.2 as const, margin: '0px 0px -10% 0px' }

  return { reduce, reveal, staggerParent, staggerChild, viewport }
}

/**
 * The look of design_rev 2 (sites built from 2026-12-02): no text under 13px.
 * The small titles, the hero's kicker, the dish badge, the labels of «زورونا»,
 * the reservation button in the header, the review dates and the English name
 * under the Arabic one were drawn at 10.4 to 11.5px, under the 12px floor;
 * Anas took 13px (sample option ب). A site built before has no design_rev
 * and keeps its sizes: nothing already built changes.
 */
const REV2_CSS = '.rb-r2 .text-\\[0\\.65rem\\],.rb-r2 .text-\\[0\\.7rem\\],.rb-r2 .text-\\[0\\.72rem\\],.rb-r2 .gw-src,.rb-r2 span.truncate.uppercase[dir="ltr"]{font-size:13px!important}'

export default function RestaurantPreview({
  content: contentIn,
  presetId = 'onyx',
  className,
  view: controlledView,
  onViewChange,
  colorOverrides: colorOverridesProp,
}: Props) {
  const content = useMemo(() => withNames(contentIn), [contentIn])
  const preset = getRestaurantPreset(presetId)
  // The editor and the live site keep overrides beside the template content
  // (content.color_overrides on the wrapper) and pass them in as a prop; older
  // callers put them inside. Either way they apply.
  const colorOverrides = content.color_overrides ?? (colorOverridesProp as RestaurantContent['color_overrides'])
  // Typography preset is independent of color preset. If the user hasn't
  // picked one we keep using the color preset's heading/body fonts so
  // legacy sites don't visually shift.
  const typoPreset = content.typography_preset
    ? getTypographyPreset(content.typography_preset)
    : null

  const arabicType    = !!typoPreset?.id.startsWith('ar-')
  const headingFont   = typoPreset?.heading_font   ?? preset.heading_font
  const bodyFont      = typoPreset?.body_font      ?? preset.body_font
  const headingWeight = typoPreset?.heading_weight ?? 500
  // The preset's heading_tracking is not read: every heading here is Arabic,
  // and Arabic letters join, so they take no tracking in either direction.
  const headingLead   = typoPreset?.heading_leading  ?? 1.04
  const bodyWeight    = typoPreset?.body_weight    ?? 400

  const [internalView, setInternalView] = useState<RestaurantView>('home')
  const view = controlledView ?? internalView
  const setView = onViewChange ?? setInternalView

  // Merged palette lives inside useMemo so a re-render doesn't produce a
  // fresh object that busts the memo on every tick.
  const c = useMemo(
    () => ({ ...preset.colors, ...(colorOverrides || {}) }),
    [preset, colorOverrides]
  )

  const cssVars = useMemo(
    () =>
      ({
        '--rb-primary': c.primary,
        '--rb-accent': c.accent,
        // The second colour (prices, small titles, thin rules); a site without
        // one keeps drawing them in the accent, as it always did.
        '--rb-secondary': c.secondary || c.accent,
        // Its tone over the veil of a photo (the home page's small title): a
        // light tone of it, since the veil is thin where the photo is bright
        // («دار الشيباني»'s lit ceiling read 1:1 under the gold of its menu).
        '--rb-secondary-on-photo': readableTone(c.secondary || c.accent, '#141414', 8),
        // The label on anything filled with the accent: white or near-black, whichever reads.
        '--rb-on-accent': inkOn(c.accent, '#0a0a0c'),
        '--rb-bg': c.background,
        '--rb-surface': c.surface,
        '--rb-text': c.text,
        '--rb-muted': c.muted,
        '--rb-border': c.border,
        '--rb-heading-font': headingFont,
        '--rb-body-font': bodyFont,
        '--rb-heading-weight': String(headingWeight),
        '--rb-hero-weight': String(arabicType ? headingWeight : 500),
        '--rb-heading-leading': String(headingLead),
        '--rb-body-weight': String(bodyWeight),
      }) as React.CSSProperties,
    [c, headingFont, bodyFont, headingWeight, headingLead, bodyWeight, arabicType]
  )

  // Night or day is the page's own colour, not the preset's name: a site saved
  // on «onyx» with light colours of its own is a light site (it drew a black
  // bar under a dark name before, 2026-11-29).
  const isDark = luminance(rgbOf(c.background) || [10, 10, 12]) < 0.18
  const rev2 = (content.design_rev ?? 0) >= 2

  return (
    <div
      className={[className, rev2 && 'rb-r2'].filter(Boolean).join(' ') || undefined}
      dir="rtl"
      style={{
        ...cssVars,
        background: 'var(--rb-bg)',
        color: 'var(--rb-text)',
        fontFamily: 'var(--rb-body-font)',
        minHeight: '100%'
      }}
    >
      {rev2 && <style dangerouslySetInnerHTML={{ __html: REV2_CSS }} />}
      <FontPreload />
      <TopBar content={content} isDark={isDark} />
      <NavBar content={content} isDark={isDark} view={view} setView={setView} />

      {/* hidden_sections is set by the editor; every toggleable section
          checks the set before rendering. Always-on (brand, footer)
          ignore the list. */}
      {(() => {
        const hidden = new Set(content.hidden_sections || [])
        return (
          <>
            {view === 'home' && (
              <>
                {!hidden.has('hero') && <Hero content={content} isDark={isDark} />}
                {!hidden.has('signature_dishes') && <SignatureDishes content={content} isDark={isDark} />}
                {!hidden.has('reviews') && content.google_wall?.photos?.length ? <GoogleWall wall={content.google_wall} variant="a" rating={content.reviews?.overall_rating} count={content.reviews?.review_count} brand={content.brand.name} /> : null}
                {!hidden.has('press') && <Press content={content} isDark={isDark} />}
                {!hidden.has('newsletter') && <Newsletter content={content} isDark={isDark} />}
              </>
            )}
            {view === 'menu' && !hidden.has('menu') && <Menu content={content} isDark={isDark} />}
            {view === 'gallery' && !hidden.has('gallery') && <Gallery content={content} isDark={isDark} />}
            {view === 'visit' && (
              <>
                {!hidden.has('hours_location') && <HoursLocation content={content} isDark={isDark} />}
                {!hidden.has('reservations') && <Reservations content={content} isDark={isDark} />}
              </>
            )}
            {view === 'about' && !hidden.has('story') && <Story content={content} isDark={isDark} />}
            {view === 'reviews' && (
              <>
                {!hidden.has('reviews') && <Reviews content={content} isDark={isDark} />}
                {!hidden.has('reviews') && content.google_wall?.photos?.length ? <GoogleWall wall={content.google_wall} variant="b" rating={content.reviews?.overall_rating} count={content.reviews?.review_count} brand={content.brand.name} /> : null}
                {!hidden.has('faq') && <FAQ content={content} isDark={isDark} />}
              </>
            )}
          </>
        )
      })()}

      <Footer content={content} isDark={isDark} />
      <CallBar content={content} isDark={isDark} />
    </div>
  )
}

function FontPreload() {
  // One stylesheet covering every typography preset's families. Google's
  // font sharding means unused families don't actually download.
  return (
    <link rel="stylesheet" href={buildGoogleFontsUrl(TYPOGRAPHY_PRESETS)} />
  )
}

function Container({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1280px] px-6 md:px-10 lg:px-16 ${className}`}>{children}</div>
}

function Heading({
  children,
  size = 'xl',
  className = ''
}: {
  children: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  className?: string
}) {
  const sizes = {
    sm: 'text-2xl md:text-3xl',
    md: 'text-3xl md:text-4xl',
    lg: 'text-4xl md:text-5xl',
    xl: 'text-5xl md:text-6xl',
    '2xl': 'text-6xl md:text-7xl lg:text-[5.5rem]'
  } as const
  return (
    <h2
      className={`${sizes[size]} ${className}`}
      style={{
        fontFamily: 'var(--rb-heading-font)',
        lineHeight: 'var(--rb-heading-leading, 1.04)',
        fontWeight: 'var(--rb-heading-weight, 500)' as any,
      }}
    >
      {children}
    </h2>
  )
}

function Eyebrow({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={`text-[0.7rem] uppercase ${className}`}
      style={{ color: 'var(--rb-secondary)', fontWeight: 500 }}
    >
      {children}
    </p>
  )
}

function Divider() {
  return <div className="mx-auto h-px w-12" style={{ background: 'var(--rb-secondary)', opacity: 0.5 }} />
}

// Reusable scroll-reveal wrapper.
function Reveal({
  children,
  className = '',
  as = 'div',
  delay = 0
}: {
  children: React.ReactNode
  className?: string
  as?: 'div' | 'section'
  delay?: number
}) {
  const { reveal, viewport } = useMotionKit()
  const MotionTag = as === 'section' ? motion.section : motion.div
  return (
    <MotionTag
      className={className}
      variants={reveal}
      initial="hidden"
      whileInView="show"
      viewport={viewport}
      transition={{ delay }}
    >
      {children}
    </MotionTag>
  )
}

function TopBar({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  // Today's hours depend on the visitor's day, and the page may have been
  // rendered and cached on another day. Read during render, the day made the
  // server's text and the browser's differ (React #425), and React threw the
  // server's page away and drew the whole site again in the browser. So the
  // label is read after mount, in the visitor's own day.
  const [todayLabel, setTodayLabel] = useState('')
  useEffect(() => {
    const idx = new Date().getDay()
    const map = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    const today = content.hours_location.hours.find((h) => h.day === map[idx])
    setTodayLabel(!today ? '' : today.closed ? 'مغلق اليوم' : `اليوم · ${today.open} – ${today.close}`)
  }, [content.hours_location.hours])

  return (
    <div
      data-section="brand_global"
      className="hidden md:block border-b text-[0.72rem]"
      style={{ borderColor: 'var(--rb-border)', background: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.02)' }}
    >
      <Container className="flex items-center justify-between py-2.5" >
        <div className="flex items-center gap-6" style={{ color: 'var(--rb-muted)' }}>
          {todayLabel ? <><span>{todayLabel}</span><span>·</span></> : null}
          <span>{content.hours_location.address}</span>
        </div>
        <div className="flex items-center gap-6" style={{ color: 'var(--rb-muted)' }}>
          <a href={`tel:${telOf(content.hours_location.phone)}`} className="inline-flex min-h-[44px] -my-[13px] items-center hover:opacity-80 transition">
            <Num p={content.hours_location.phone} />
          </a>
          {content.hours_location.email ? (<>
          <span>·</span>
          <a href={`mailto:${content.hours_location.email}`} className="inline-flex min-h-[44px] -my-[13px] items-center hover:opacity-80 transition">
            {content.hours_location.email}
          </a>
          </>) : null}
        </div>
      </Container>
    </div>
  )
}

function NavBar({ content, isDark, view, setView }: { content: RestaurantContent; isDark: boolean; view: RestaurantView; setView: (v: RestaurantView) => void }) {
  const { reduce } = useMotionKit()
  // The reviews page holds the owner's reviews and the FAQ. With neither,
  // there is no page to link to; with only the FAQ, it is named for that.
  const hiddenSet = new Set(content.hidden_sections || [])
  const hasReviews = !hiddenSet.has('reviews') && !!content.reviews?.testimonials?.length
  const hasFaq = !hiddenSet.has('faq') && !!content.faq?.items?.length
  const links: { label: string; view: RestaurantView }[] = [
    { label: 'من نحن', view: 'about' },
    { label: 'القائمة', view: 'menu' },
    { label: 'المعرض', view: 'gallery' },
    { label: 'زورونا', view: 'visit' },
    ...(hasReviews || hasFaq
      ? [{ label: hasReviews ? 'الآراء' : 'الأسئلة', view: 'reviews' as RestaurantView }]
      : []),
  ]
  const [menuOpen, setMenuOpen] = useState(false)
  // Close the mobile menu whenever the page changes.
  const go = (v: RestaurantView) => { setView(v); setMenuOpen(false) }
  return (
    <motion.div
      data-section="brand_global"
      className="sticky top-0 z-30 backdrop-blur-md border-b"
      style={{
        background: isDark ? 'rgba(10,10,12,0.78)' : 'rgba(255,255,255,0.85)',
        borderColor: 'var(--rb-border)'
      }}
      initial={{ y: reduce ? 0 : -100, opacity: reduce ? 1 : 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: EASE_OUT }}
    >
      <Container className="flex items-center justify-between py-5">
        <button onClick={() => setView('home')} className={content.brand.latin ? 'flex min-w-0 flex-col items-start text-right' : 'flex min-w-0 items-baseline gap-2'}>
          <span
            style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.45rem', fontWeight: 500, lineHeight: content.brand.latin ? 1.15 : undefined }}
          >
            {content.brand.name}
          </span>
          <LatinName latin={content.brand.latin} at="nav" />
        </button>
        <nav className="hidden md:flex items-center gap-8">
          {links.map((l) => (
            <button
              key={l.view}
              onClick={() => setView(l.view)}
              className="text-[0.78rem] uppercase transition hover:opacity-100"
              style={{ color: view === l.view ? 'var(--rb-secondary)' : 'var(--rb-muted)', fontWeight: view === l.view ? 600 : 500 }}
            >
              {l.label}
            </button>
          ))}
        </nav>
        {/* A long name used to squeeze «احجز» into «اح / جز». The button and the
            menu keep their width; the name takes what is left. */}
        <div className="flex shrink-0 items-center gap-2.5">
          <motion.button
            onClick={() => setView('visit')}
            className="inline-flex items-center whitespace-nowrap px-5 py-2.5 text-[0.72rem] uppercase"
            style={{
              background: 'var(--rb-accent)',
              color: 'var(--rb-on-accent)',
              fontWeight: 600
            }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            احجز
          </motion.button>
          {/* Hamburger — only below md, where the inline nav is hidden. */}
          <button
            type="button"
            aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-10 w-10 shrink-0 items-center justify-center md:hidden"
            style={{ border: '1px solid var(--rb-border)', color: 'var(--rb-text)' }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
              {menuOpen
                ? <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                : <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </Container>

      {/* Mobile dropdown — the page list, unreachable below md without this. */}
      {menuOpen && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden border-t md:hidden"
          style={{ borderColor: 'var(--rb-border)' }}
        >
          <Container className="flex flex-col py-2">
            {links.map((l) => (
              <button
                key={l.view}
                onClick={() => go(l.view)}
                className="py-3 text-right text-[0.85rem] uppercase transition"
                style={{ color: view === l.view ? 'var(--rb-secondary)' : 'var(--rb-text)', fontWeight: view === l.view ? 600 : 500 }}
              >
                {l.label}
              </button>
            ))}
          </Container>
        </motion.div>
      )}
    </motion.div>
  )
}

function Hero({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { reduce } = useMotionKit()
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const imageY = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '18%'])
  const imageScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.12])
  const contentY = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '-12%'])
  const contentOpacity = useTransform(scrollYProgress, [0, 0.85], [1, reduce ? 1 : 0])

  return (
    <section
      ref={ref}
      id="top"
      style={{ '--rb-secondary': 'var(--rb-secondary-on-photo)' } as React.CSSProperties}
      data-section="hero"
      className="relative flex min-h-[86vh] items-end overflow-hidden md:min-h-[92vh]"
    >
      <motion.div className="absolute inset-0" style={{ y: imageY, scale: imageScale }}>
        <img src={content.hero.image} alt="" className="w-full h-full object-cover" style={{ filter: isDark ? 'brightness(0.5)' : 'brightness(0.72)' }} />
        {/* Base bottom scrim — anchors the type and blends into the page. */}
        <div
          className="absolute inset-0"
          style={{
            background: isDark
              ? 'linear-gradient(180deg, rgba(10,10,12,0.30) 0%, rgba(10,10,12,0.45) 55%, rgba(10,10,12,0.96) 100%)'
              : 'linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.25) 60%, rgba(0,0,0,0.60) 100%)'
          }}
        />
        {/* Text-side scrim — the RTL headline sits on the right over busy plates;
            this keeps it legible without dimming the whole photo. */}
        <div
          className="absolute inset-0"
          style={{
            background: isDark
              ? 'linear-gradient(to left, rgba(10,10,12,0.74) 0%, rgba(10,10,12,0.20) 42%, transparent 68%)'
              : 'linear-gradient(to left, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.12) 45%, transparent 70%)'
          }}
        />
      </motion.div>
      <Container className="relative w-full pb-24 pt-32 md:pb-28">
        <motion.div
          className="rb-hero-in max-w-3xl"
          style={{ y: contentY, opacity: contentOpacity }}
        >
          {/* The rise runs in CSS from the first paint, not after hydration:
              framer's initial="hidden" kept the headline invisible until every
              script had loaded (~8s on a slow phone). Same 22px / 0.5s / 60ms
              stagger as staggerChild. */}
          <style>{HERO_IN_CSS}</style>
          {/* Eyebrow with an accent hairline — one refined kicker, not a stacked label. */}
          {content.hero.eyebrow ? (
          <div className="mb-8 flex items-center gap-3">
            <span className="h-px w-10" style={{ background: 'var(--rb-secondary)' }} />
            <span className="text-[0.72rem] uppercase" style={{ color: 'var(--rb-secondary)', fontWeight: 500, textShadow: '0 1px 10px rgba(0,0,0,0.65)' }}>
              {content.hero.eyebrow}
            </span>
          </div>
          ) : null}
          <h1
            className="mb-8 text-6xl md:text-8xl lg:text-[6.5rem]"
            style={{
              fontFamily: 'var(--rb-heading-font)',
              color: '#ffffff',
              lineHeight: 1.0,
              // The Arabic pairs (2026-12-03) set the hero in their own weight;
              // every older site keeps the 500 it was built with.
              fontWeight: 'var(--rb-hero-weight, 500)' as any,
              whiteSpace: 'pre-line',
              textShadow: '0 2px 40px rgba(0,0,0,0.35)'
            }}
          >
            {content.hero.headline}
          </h1>
          <p
            className="text-base md:text-lg max-w-xl mb-10"
            style={{ color: 'rgba(255,255,255,0.85)', lineHeight: 1.65 }}
          >
            {content.hero.subheadline}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <motion.a
              href="#reservations"
              className="inline-flex items-center px-8 py-4 text-[0.78rem] uppercase"
              style={{ background: 'var(--rb-accent)', color: 'var(--rb-on-accent)', fontWeight: 600 }}
              whileHover={{ y: -2, boxShadow: '0 16px 44px -14px var(--rb-accent)' }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              {content.hero.primary_cta}
            </motion.a>
            <motion.a
              href="#menu"
              className="inline-flex items-center px-8 py-4 text-[0.78rem] uppercase transition hover:bg-white/10"
              style={{ border: '1px solid rgba(255,255,255,0.5)', color: '#ffffff', fontWeight: 500 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              {content.hero.secondary_cta}
            </motion.a>
          </div>
        </motion.div>
      </Container>
    </section>
  )
}

function Story({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { reveal, viewport } = useMotionKit()
  return (
    <section id="story" data-section="story" className="py-24 md:py-36">
      <Container>
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-20 items-center">
          <Reveal className="lg:col-span-7 order-2 lg:order-1">
            <Eyebrow className="mb-6">{content.story.eyebrow}</Eyebrow>
            <Heading size="xl" className="mb-8" >
              {content.story.heading}
            </Heading>
            <p style={{ color: 'var(--rb-muted)', lineHeight: 1.75, fontSize: '1.05rem' }} className="mb-8">
              {content.story.body}
            </p>
            {content.story.chef_name && (
              <div className="flex items-center gap-5 pt-6 border-t" style={{ borderColor: 'var(--rb-border)' }}>
                {content.story.chef_photo && (
                  <img
                    src={content.story.chef_photo}
                    alt={content.story.chef_name}
                    className="h-16 w-16 rounded-full object-cover"
                    style={{ border: `1px solid var(--rb-secondary)` }}
                  />
                )}
                <div>
                  <p style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.15rem' }}>
                    {content.story.chef_name}
                  </p>
                  <p className="text-[0.78rem] uppercase mt-0.5" style={{ color: 'var(--rb-secondary)' }}>
                    {content.story.chef_title}
                  </p>
                </div>
              </div>
            )}
            {content.story.chef_bio && (
              <p style={{ color: 'var(--rb-muted)', lineHeight: 1.7, fontSize: '0.95rem' }} className="mt-6 italic">
                {content.story.chef_bio}
              </p>
            )}
          </Reveal>
          <motion.div
            className="lg:col-span-5 order-1 lg:order-2 relative"
            variants={reveal}
            initial="hidden"
            whileInView="show"
            viewport={viewport}
          >
            <div className="relative aspect-[4/5] overflow-hidden">
              <img
                src={content.story.accent_image || content.hero.image}
                alt=""
                className="absolute inset-0 w-full h-full object-cover"
              />
            </div>
            <div
              className="hidden lg:block absolute -bottom-8 -left-8 w-44 h-44"
              style={{ border: `1px solid var(--rb-secondary)` }}
            />
          </motion.div>
        </div>
      </Container>
    </section>
  )
}

function SignatureDishes({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { staggerParent, staggerChild, viewport } = useMotionKit()
  if (!content.signature_dishes?.length) return null
  return (
    <section data-section="signature_dishes" className="py-24 md:py-32" style={{ background: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)' }}>
      <Container>
        <Reveal className="text-center max-w-2xl mx-auto mb-16">
          <Eyebrow className="mb-5">أطباق التوقيع</Eyebrow>
          <Heading size="lg" className="mb-5">
            {content.signature_dishes_heading || 'مختارات من قائمتنا'}
          </Heading>
          <Divider />
        </Reveal>
        <motion.div
          className={`grid grid-cols-2 ${content.signature_dishes.length === 3 ? 'lg:grid-cols-3 max-w-5xl mx-auto' : 'lg:grid-cols-4'} gap-x-3 gap-y-8 md:gap-8`}
          variants={staggerParent}
          initial="hidden"
          whileInView="show"
          viewport={viewport}
        >
          {content.signature_dishes.slice(0, 4).map((dish, i) => {
            // A photo only if it shows this dish. Without one the frame keeps
            // its shape, so the row still lines up, and holds the dish itself:
            // its name and description set like a printed menu card, inside a
            // thin rule in the accent. It is never an empty panel. The frame is
            // 3:4 at least and grows with the words: a fixed frame cut the
            // description through a line on a phone (option «أ», 2026-11-30).
            const photo = shownDishPhoto(dish)
            if (!photo) return (
            <motion.div key={i} variants={staggerChild} className="group">
              <div
                className="relative aspect-[3/4] mb-5 flex flex-col items-center justify-center gap-3.5 px-[12%] py-[14%] text-center"
                style={{ background: 'color-mix(in srgb, var(--rb-secondary) 16%, transparent)' }}
              >
                <span aria-hidden className="pointer-events-none absolute inset-2.5" style={{ border: '1px solid color-mix(in srgb, var(--rb-secondary) 45%, transparent)' }} />
                <h3 style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: 'clamp(1.15rem, 4.4vw, 1.7rem)', lineHeight: 1.25 }}>
                  {dish.name}
                </h3>
                <span aria-hidden className="block h-px w-7 shrink-0" style={{ background: 'var(--rb-secondary)' }} />
                {dish.description ? (
                  <p style={{ color: 'var(--rb-muted)', fontSize: 'clamp(0.8rem, 2.6vw, 0.92rem)', lineHeight: 1.6 }}>{dish.description}</p>
                ) : null}
                {dish.price ? (
                  <p style={{ color: 'var(--rb-secondary)', fontFamily: 'var(--rb-heading-font)', fontSize: '1.1rem' }}>{dish.price}</p>
                ) : null}
              </div>
            </motion.div>
            )
            return (
            <motion.div key={i} variants={staggerChild} className="group">
              <div className="relative aspect-[3/4] overflow-hidden mb-5">
                <img
                  src={photo}
                  alt={dish.name}
                  className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 transition" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 50%, rgba(0,0,0,0.45) 100%)' }} />
                <p
                  className="absolute bottom-4 right-4 text-[0.78rem]"
                  style={{ color: 'var(--rb-secondary-on-photo)', fontFamily: 'var(--rb-heading-font)', fontSize: '1.1rem', textShadow: '0 1px 10px rgba(0,0,0,0.65)' }}
                >
                  {dish.price}
                </p>
              </div>
              <h3
                style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: 'clamp(1.05rem, 2.6vw, 1.35rem)' }}
                className="mb-2"
              >
                {dish.name}
              </h3>
              {dish.description ? (
                <p style={{ color: 'var(--rb-muted)', fontSize: '0.92rem', lineHeight: 1.6 }}>{dish.description}</p>
              ) : null}
            </motion.div>
            )
          })}
        </motion.div>
      </Container>
    </section>
  )
}

function Menu({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { reduce, staggerParent, staggerChild } = useMotionKit()
  const cats = content.menu.categories
  const [active, setActive] = useState<string>(cats[0]?.id || '')
  const current = cats.find((c) => c.id === active) || cats[0]

  return (
    <section id="menu" data-section="menu" className="py-24 md:py-36">
      <Container>
        <Reveal className="text-center max-w-2xl mx-auto mb-14">
          <Eyebrow className="mb-5">القائمة</Eyebrow>
          <Heading size="xl" className="mb-5">
            {content.menu.heading}
          </Heading>
          {content.menu.subheading ? (
            <p style={{ color: 'var(--rb-muted)', lineHeight: 1.6 }}>{content.menu.subheading}</p>
          ) : null}
        </Reveal>

        <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3 mb-14">
          {cats.map((cat) => (
            <motion.button
              key={cat.id}
              onClick={() => setActive(cat.id)}
              className="relative px-5 py-2.5 text-[0.78rem] uppercase"
              style={{
                fontWeight: 500,
                color: active === cat.id ? 'var(--rb-on-accent)' : 'var(--rb-muted)',
                background: active === cat.id ? 'var(--rb-accent)' : 'transparent',
                border: active === cat.id ? '1px solid var(--rb-accent)' : `1px solid var(--rb-border)`
              }}
              whileTap={{ scale: 0.96 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              {cat.name}
            </motion.button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          {current && (
            <motion.div
              key={current.id}
              className="max-w-3xl mx-auto"
              initial={{ opacity: 0, y: reduce ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -8 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
            >
              {current.description && (
                <p className="text-center italic mb-12" style={{ color: 'var(--rb-muted)' }}>
                  {current.description}
                </p>
              )}
              <motion.div className="space-y-7" variants={staggerParent} initial="hidden" animate="show">
                {current.items.map((item, i) => (
                  <motion.div
                    key={i}
                    variants={staggerChild}
                    className="flex items-start gap-5 pb-7 border-b"
                    style={{ borderColor: 'var(--rb-border)' }}
                  >
                    {/* Optional uploaded item image — square thumb, refined,
                        preserves the existing Maison layout */}
                    {item.image && (
                      <div
                        className="hidden flex-shrink-0 overflow-hidden sm:block"
                        style={{
                          width: 76,
                          height: 76,
                          borderRadius: 6,
                          border: `1px solid var(--rb-border)`,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.image}
                          alt={item.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                    )}
                    <div className="flex-1">
                      <div className="flex items-baseline gap-3 mb-1.5">
                        <h4
                          style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.3rem' }}
                        >
                          {item.name}
                        </h4>
                        {item.badge && (
                          <span
                            className="text-[0.65rem] uppercase px-2 py-0.5"
                            style={{
                              background: 'transparent',
                              color: 'var(--rb-secondary)',
                              border: `1px solid var(--rb-secondary)`,
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      {item.description ? (
                        <p style={{ color: 'var(--rb-muted)', fontSize: '0.95rem', lineHeight: 1.55 }}>{item.description}</p>
                      ) : null}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--rb-heading-font)',
                        color: 'var(--rb-secondary)',
                        fontSize: '1.25rem'
                      }}
                      className="whitespace-nowrap"
                    >
                      {item.price}
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </Container>
    </section>
  )
}

function Gallery({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { staggerParent, staggerChild, viewport } = useMotionKit()
  const imgs = content.gallery.images.slice(0, 7)
  return (
    <section id="gallery" data-section="gallery" className="py-24 md:py-32" style={{ background: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)' }}>
      <Container>
        <Reveal className="text-center max-w-2xl mx-auto mb-14">
          <Eyebrow className="mb-5">المعرض</Eyebrow>
          <Heading size="lg" className="mb-5">
            {content.gallery.heading}
          </Heading>
          {content.gallery.subheading ? (
            <p style={{ color: 'var(--rb-muted)' }}>{content.gallery.subheading}</p>
          ) : null}
        </Reveal>
        <motion.div
          className="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-3"
          variants={staggerParent}
          initial="hidden"
          whileInView="show"
          viewport={viewport}
        >
          {imgs.map((img, i) => {
            // Tall tiles only where the count leaves no hole: phone (2 cols)
            // needs an odd count with one tall; laptop (3 cols) 7 with two.
            const n = imgs.length
            const tallPhone = i === 0 && n % 2 === 1
            const tallDesk = (i === 0 || i === 4) && n === 7
            return (
              <motion.div
                key={i}
                variants={staggerChild}
                className={`group relative overflow-hidden aspect-[4/3] ${tallPhone ? 'row-span-2 aspect-auto' : ''} ${tallDesk ? 'md:row-span-2 md:aspect-auto' : tallPhone ? 'md:row-span-1 md:aspect-[4/3]' : ''}`}
              >
                <img
                  src={img.url}
                  alt={img.alt || ''}
                  className="absolute inset-0 w-full h-full object-cover transition duration-700 group-hover:scale-105"
                />
              </motion.div>
            )
          })}
        </motion.div>
      </Container>
    </section>
  )
}

function HoursLocation({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  return (
    <section id="visit" data-section="hours_location" className="py-24 md:py-36">
      <Container>
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16">
          <Reveal className="lg:col-span-5">
            <Eyebrow className="mb-5">زورونا</Eyebrow>
            <Heading size="lg" className="mb-7">
              {content.hours_location.heading}
            </Heading>
            <p style={{ color: 'var(--rb-muted)', lineHeight: 1.65 }} className="mb-10">
              {content.hours_location.subheading}
            </p>

            <div className="space-y-5 mb-10">
              <div>
                <p className="text-[0.72rem] uppercase mb-1" style={{ color: 'var(--rb-secondary)' }}>
                  العنوان
                </p>
                <p style={{ color: 'var(--rb-text)' }}>{content.hours_location.address}</p>
              </div>
              <div>
                <p className="text-[0.72rem] uppercase mb-1" style={{ color: 'var(--rb-secondary)' }}>
                  الهاتف
                </p>
                <a href={`tel:${telOf(content.hours_location.phone)}`} className="inline-flex min-h-[44px] -my-2.5 items-center" style={{ color: 'var(--rb-text)' }}>
                  <Num p={content.hours_location.phone} />
                </a>
              </div>
              {content.hours_location.email ? (
              <div>
                <p className="text-[0.72rem] uppercase mb-1" style={{ color: 'var(--rb-secondary)' }}>
                  البريد الإلكتروني
                </p>
                <a href={`mailto:${content.hours_location.email}`} className="inline-flex min-h-[44px] -my-2.5 items-center" style={{ color: 'var(--rb-text)' }}>
                  {content.hours_location.email}
                </a>
              </div>
              ) : null}
            </div>

            {content.hours_location.map_link && (
              <motion.a
                href={content.hours_location.map_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center px-6 py-3 text-[0.78rem] uppercase"
                style={{ border: `1px solid var(--rb-secondary)`, color: 'var(--rb-secondary)', fontWeight: 500 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
              >
                افتح في الخرائط
              </motion.a>
            )}
          </Reveal>

          <Reveal className="lg:col-span-7" delay={0.08}>
            <div className="p-8 md:p-10" style={{ background: 'var(--rb-surface)', border: `1px solid var(--rb-border)` }}>
              <p className="text-[0.72rem] uppercase mb-6" style={{ color: 'var(--rb-secondary)' }}>
                ساعات العمل
              </p>
              <div className="divide-y" style={{ borderColor: 'var(--rb-border)' }}>
                {content.hours_location.hours.map((h) => (
                  <div
                    key={h.day}
                    className="flex items-center justify-between py-3.5"
                    style={{ borderColor: 'var(--rb-border)' }}
                  >
                    <span
                      style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.05rem' }}
                    >
                      {h.label}
                    </span>
                    <span style={{ color: h.closed ? 'var(--rb-muted)' : 'var(--rb-text)' }} className="text-sm">
                      {h.closed ? 'مغلق' : `${h.open} – ${h.close}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  )
}

const EXTERNAL_BOOKING_RE = /resy|opentable|sevenrooms|tock/i

/**
 * Scrub any external-platform branding (Resy / OpenTable / …) out of stored
 * reservation copy at render time. This fixes sites generated before Beynoun
 * dropped external providers — their heading/subheading/CTA may still read
 * "الحجز على RESY" — without needing a regeneration. When a field is *about*
 * the platform (e.g. the whole heading is "الحجز على RESY"), stripping leaves
 * too little, so we fall back to a clean Beynoun-native default.
 */
function scrubExternal(text: string | undefined, fallback: string): string {
  const t = (text || '').trim()
  if (!t) return fallback
  if (!EXTERNAL_BOOKING_RE.test(t)) return t
  const cleaned = t
    // "عبر / على / via / on RESY" → gone
    .replace(/\s*(?:عبر|على|via|through|on)\s+(?:resy|opentable|sevenrooms|tock)\b/gi, '')
    // any bare platform mention → gone
    .replace(/\b(?:resy|opentable|sevenrooms|tock)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.،,؛])/g, '$1')
    .trim()
  return cleaned.length >= 6 ? cleaned : fallback
}

function Reservations({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const r = content.reservations
  const { enabled } = useBookingContext()
  // Reservations always run through Beynoun's own booking system. Entitled
  // owners (Pro / free trial) get the interactive form that captures straight
  // into their dashboard inbox; everyone else falls back to a "call to reserve"
  // button so the section still works on free sites. External platforms are no
  // longer supported — a legacy `resy`/`opentable` provider simply degrades to
  // the phone fallback (or the venue's own number).
  const provider = r.provider as RestaurantReservationProvider
  const fallbackPhone =
    (provider?.type === 'phone' && provider.number) || content.hours_location.phone || ''
  // Scrub any external-platform wording baked into older stored content.
  const heading = scrubExternal(r.heading, 'احجز طاولتك')
  const subheading = scrubExternal(r.subheading, 'تصلنا حجوزاتك مباشرةً ونعاود التواصل معك لتأكيدها.')
  const note = scrubExternal(r.note, '')
  const ctaLabel = scrubExternal(r.cta_label, 'اتصل للحجز')
  return (
    <section id="reservations" data-section="reservations" className="py-24 md:py-32 relative overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, rgba(255,255,255,0.02) 0%, color-mix(in srgb, var(--rb-secondary) 6%, transparent) 100%)'
            : 'linear-gradient(180deg, rgba(0,0,0,0.02) 0%, color-mix(in srgb, var(--rb-secondary) 7%, transparent) 100%)'
        }}
      />
      <Container className="relative">
        <Reveal className="text-center max-w-2xl mx-auto">
          <Eyebrow className="mb-5">الحجوزات</Eyebrow>
          <Heading size="xl" className="mb-7">
            {heading}
          </Heading>
          <p style={{ color: 'var(--rb-muted)', lineHeight: 1.7, fontSize: '1.05rem' }} className="mb-10">
            {subheading}
          </p>
          {enabled ? (
            <div id="reservations-form" className="mx-auto mt-2 max-w-xl text-start p-6 md:p-10" style={{ background: 'color-mix(in srgb, var(--rb-surface) 85%, transparent)', border: '1px solid var(--rb-border)', boxShadow: isDark ? '0 30px 80px -40px rgba(0,0,0,.6)' : '0 30px 80px -50px rgba(0,0,0,.25)' }}>
              <BookingForm type="reservation" palette={restaurantPalette(isDark)} />
            </div>
          ) : fallbackPhone ? (
            <motion.a
              href={`tel:${fallbackPhone}`}
              className="inline-flex items-center px-9 py-4 text-[0.78rem] uppercase"
              style={{ background: 'var(--rb-accent)', color: 'var(--rb-on-accent)', fontWeight: 600 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              {ctaLabel}
            </motion.a>
          ) : null}
          {note && (
            <p className="mt-10 italic" style={{ color: 'var(--rb-muted)', fontSize: '0.92rem' }}>
              {note}
            </p>
          )}
        </Reveal>
      </Container>
    </section>
  )
}

function restaurantPalette(isDark: boolean) {
  return {
    accent: 'var(--rb-accent)',
    accentText: 'var(--rb-on-accent)',
    text: 'var(--rb-text)',
    muted: 'var(--rb-muted)',
    surface: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
    border: 'var(--rb-border)',
    headingFont: 'var(--rb-heading-font)',
    bodyFont: 'var(--rb-body-font)',
    radius: 4,
  }
}

function Reviews({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { staggerParent, staggerChild, viewport } = useMotionKit()
  const r = content.reviews
  // Only the owner's own reviews and rating are ever here. No reviews: no section.
  if (!r?.testimonials?.length) return null
  const avg = typeof r.overall_rating === 'number' && r.overall_rating > 0 ? r.overall_rating : 0
  return (
    <section data-section="reviews" className="py-24 md:py-32" style={{ background: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)' }}>
      <Container>
        <Reveal className="text-center max-w-2xl mx-auto mb-16">
          <Eyebrow className="mb-5">الآراء</Eyebrow>
          <Heading size="lg" className="mb-7">
            {r.heading}
          </Heading>
          {avg ? (
            <div className="flex items-center justify-center gap-3 mb-3">
              <Stars rating={avg} />
              <span style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.5rem' }}>
                {avg.toFixed(1)}
              </span>
            </div>
          ) : null}
          {avg && r.review_count ? (
            <p style={{ color: 'var(--rb-muted)' }} className="text-sm">
              بناءً على {r.review_count} تقييم من ضيوفنا
            </p>
          ) : null}
        </Reveal>
        <motion.div
          className="grid md:grid-cols-2 gap-6 md:gap-8"
          variants={staggerParent}
          initial="hidden"
          whileInView="show"
          viewport={viewport}
        >
          {r.testimonials.slice(0, 6).map((t, i) => (
            <motion.div
              key={i}
              variants={staggerChild}
              className="p-8 md:p-10"
              style={{ background: 'var(--rb-surface)', border: `1px solid var(--rb-border)` }}
            >
              <Stars rating={t.rating} small />
              <p
                style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.25rem', lineHeight: 1.5 }}
                className="mt-5 mb-6 italic"
              >
                “{t.text}”
              </p>
              <div>
                <p style={{ color: 'var(--rb-text)' }} className="text-sm font-medium">
                  {t.name}
                </p>
                {t.source && (
                  <p className="text-[0.72rem] uppercase mt-1" style={{ color: 'var(--rb-secondary)' }}>
                    {t.source}
                  </p>
                )}
              </div>
            </motion.div>
          ))}
        </motion.div>
      </Container>
    </section>
  )
}

function Stars({ rating, small = false }: { rating: number; small?: boolean }) {
  const filled = Math.round(rating)
  return (
    <span className="inline-flex" style={{ color: 'var(--rb-secondary)', fontSize: small ? '0.95rem' : '1.15rem', letterSpacing: '0.15em' }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} style={{ opacity: i < filled ? 1 : 0.25 }}>★</span>
      ))}
    </span>
  )
}

function Press({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { staggerParent, staggerChild, viewport } = useMotionKit()
  // Only the outlets the owner named. None given, no section.
  if (!content.press?.items?.length) return null
  return (
    <section data-section="press" className="py-20 md:py-28">
      <Container>
        <Reveal className="text-center mb-12">
          <Eyebrow className="mb-3">ظهرنا في</Eyebrow>
        </Reveal>
        <motion.div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-10 gap-x-6 items-center"
          variants={staggerParent}
          initial="hidden"
          whileInView="show"
          viewport={viewport}
        >
          {content.press.items.slice(0, 6).map((item, i) => (
            <motion.div key={i} variants={staggerChild} className="text-center">
              <p
                style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.1rem' }}
              >
                {item.outlet}
              </p>
              {item.quote && (
                <p className="text-[0.72rem] uppercase mt-1.5" style={{ color: 'var(--rb-secondary)' }}>
                  {item.quote}
                </p>
              )}
            </motion.div>
          ))}
        </motion.div>
      </Container>
    </section>
  )
}

function Newsletter({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  // Sign-ups land in the owner's bookings inbox as a contact request, through
  // the same entitlement as the reservation form. In the editor a submit is a
  // no-op that shows the outcome; on a live site whose owner is not entitled
  // there is nowhere for the address to go, so the block does not render.
  const { slug, enabled, preview } = useBookingContext()
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  if (!preview && !enabled) return null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const address = email.trim()
    if (!address) return
    if (preview || !slug) {
      setStatus('done')
      return
    }
    setStatus('sending')
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          type: 'contact',
          name: 'مشترك في النشرة البريدية',
          email: address,
          message: 'طلب اشتراك في النشرة البريدية',
          path: window.location.pathname,
        }),
      })
      const data = await res.json().catch(() => ({}))
      setStatus(res.ok && data?.ok ? 'done' : 'error')
    } catch {
      setStatus('error')
    }
  }

  return (
    <section data-section="newsletter" className="py-24 md:py-32" style={{ background: isDark ? 'color-mix(in srgb, var(--rb-secondary) 7%, transparent)' : 'rgba(0,0,0,0.04)' }}>
      <Container>
        <Reveal className="max-w-2xl mx-auto text-center">
          <Eyebrow className="mb-5">النشرة البريدية</Eyebrow>
          <Heading size="lg" className="mb-5">
            {content.newsletter.heading}
          </Heading>
          <p style={{ color: 'var(--rb-muted)' }} className="mb-9">
            {content.newsletter.subheading}
          </p>
          {status === 'done' ? (
            <p role="status" className="max-w-lg mx-auto" style={{ color: 'var(--rb-text)' }}>
              {preview ? 'معاينة — لن يُرسَل هذا الاشتراك فعليًا.' : 'تم استلام اشتراكك. شكرًا لك.'}
            </p>
          ) : (
            <form className="flex flex-col sm:flex-row gap-3 max-w-lg mx-auto" onSubmit={onSubmit}>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="البريد الإلكتروني"
                placeholder="name@email.com"
                className="flex-1 px-5 py-3.5 text-sm focus:outline-none"
                style={{
                  background: 'var(--rb-surface)',
                  color: 'var(--rb-text)',
                  border: `1px solid var(--rb-border)`
                }}
              />
              <motion.button
                type="submit"
                disabled={status === 'sending'}
                className="px-7 py-3.5 text-[0.78rem] uppercase disabled:opacity-60"
                style={{ background: 'var(--rb-accent)', color: 'var(--rb-on-accent)', fontWeight: 600 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
              >
                {status === 'sending' ? 'جارٍ الإرسال…' : content.newsletter.button_label}
              </motion.button>
            </form>
          )}
          {status === 'error' && (
            <p role="alert" className="mt-4 text-sm" style={{ color: 'var(--rb-muted)' }}>
              تعذّر إرسال اشتراكك، حاول مرة أخرى.
            </p>
          )}
        </Reveal>
      </Container>
    </section>
  )
}

function FAQ({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  const { reduce } = useMotionKit()
  const [open, setOpen] = useState<number | null>(0)
  if (!content.faq?.items?.length) return null
  return (
    <section data-section="faq" className="py-24 md:py-32">
      <Container>
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-16">
          <Reveal className="lg:col-span-4">
            <Eyebrow className="mb-5">قبل أن تأتي</Eyebrow>
            <Heading size="lg">{content.faq.heading}</Heading>
          </Reveal>
          <Reveal className="lg:col-span-8" delay={0.08}>
            <div className="divide-y" style={{ borderColor: 'var(--rb-border)' }}>
              {content.faq.items.map((item, i) => {
                const isOpen = open === i
                return (
                  <div key={i} style={{ borderColor: 'var(--rb-border)' }}>
                    <button
                      onClick={() => setOpen(isOpen ? null : i)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between py-5 text-left"
                    >
                      <span
                        style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.15rem' }}
                      >
                        {item.q}
                      </span>
                      <motion.span
                        style={{ color: 'var(--rb-secondary)', fontSize: '1.4rem', display: 'inline-block' }}
                        animate={{ rotate: isOpen && !reduce ? 45 : 0 }}
                        transition={{ duration: 0.25, ease: EASE_OUT }}
                      >
                        +
                      </motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          key="content"
                          initial={{ height: reduce ? 'auto' : 0, opacity: reduce ? 1 : 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: reduce ? 'auto' : 0, opacity: 0 }}
                          transition={{ duration: 0.3, ease: EASE_OUT }}
                          style={{ overflow: 'hidden' }}
                        >
                          <p style={{ color: 'var(--rb-muted)', lineHeight: 1.7 }} className="pb-6 pr-8">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )
              })}
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  )
}

/**
 * WhatsApp links: accept either a full https://wa.me/... URL (use as-is)
 * or a raw phone number (auto-wrap into wa.me).
 */
function normaliseWhatsapp(v: string): string {
  const trimmed = v.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  const digits = trimmed.replace(/\D/g, '')
  return digits ? `https://wa.me/${digits}` : '#'
}

function Footer({ content, isDark }: { content: RestaurantContent; isDark: boolean }) {
  return (
    <footer data-section="footer" className="pt-20 pb-10 border-t" style={{ borderColor: 'var(--rb-border)' }}>
      <Container>
        <div className="grid md:grid-cols-3 gap-10 mb-16">
          <div>
            <p
              style={{ fontFamily: 'var(--rb-heading-font)', color: 'var(--rb-text)', fontSize: '1.5rem' }}
              className="mb-3"
            >
              {content.brand.name}
            </p>
            <LatinName latin={content.brand.latin} at="foot" />
            <p style={{ color: 'var(--rb-muted)', lineHeight: 1.6 }} className="text-sm">
              {content.footer.tagline}
            </p>
          </div>
          <div>
            <p className="text-[0.72rem] uppercase mb-4" style={{ color: 'var(--rb-secondary)' }}>
              زورونا
            </p>
            <p style={{ color: 'var(--rb-text)' }} className="text-sm mb-1">
              {content.hours_location.address}
            </p>
            {content.hours_location.phone ? (
              <a href={`tel:${telOf(content.hours_location.phone)}`} className="inline-flex min-h-[44px] -my-2.5 items-center text-sm underline underline-offset-4" style={{ color: 'var(--rb-muted)', textDecorationColor: 'var(--rb-border)' }}>
                <Num p={content.hours_location.phone} />
              </a>
            ) : null}
          </div>
          <div>
            <p className="text-[0.72rem] uppercase mb-4" style={{ color: 'var(--rb-secondary)' }}>
              تواصل معنا
            </p>
            <div className="space-y-1.5 text-sm">
              {/* Editor-driven social links — only show what the owner
                  actually provided. If they added none, only the contact
                  email shows below. */}
              {content.social_links && (
                <>
                  {/* WhatsApp first: it is where a guest asks before he books (2026-12-01, option «أ»). */}
                  {content.social_links.whatsapp && (
                    <a href={normaliseWhatsapp(content.social_links.whatsapp)} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      واتساب
                    </a>
                  )}
                  {content.social_links.instagram && (
                    <a href={content.social_links.instagram} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      إنستغرام
                    </a>
                  )}
                  {content.social_links.facebook && (
                    <a href={content.social_links.facebook} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      فيسبوك
                    </a>
                  )}
                  {content.social_links.tiktok && (
                    <a href={content.social_links.tiktok} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      تيك توك
                    </a>
                  )}
                  {content.social_links.youtube && (
                    <a href={content.social_links.youtube} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      يوتيوب
                    </a>
                  )}
                  {content.social_links.website && (
                    <a href={content.social_links.website} target="_blank" rel="noopener noreferrer"
                       className="block hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                      الموقع الإلكتروني
                    </a>
                  )}
                </>
              )}
              {content.hours_location.email ? (
              <a href={`mailto:${content.hours_location.email}`} className="flex min-h-[44px] items-center hover:opacity-80 transition" style={{ color: 'var(--rb-text)' }}>
                راسلنا
              </a>
              ) : null}
            </div>
          </div>
        </div>
        <div className="pt-8 border-t flex flex-col md:flex-row items-center justify-between gap-4" style={{ borderColor: 'var(--rb-border)' }}>
          <p className="text-xs" style={{ color: 'var(--rb-muted)' }}>
            {content.footer.legal}
          </p>
          <p className="text-[0.7rem] uppercase" style={{ color: 'var(--rb-muted)' }}>
صُنع بواسطة بينون
          </p>
        </div>
      </Container>
    </footer>
  )
}
