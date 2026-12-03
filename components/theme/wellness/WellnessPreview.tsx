"use client"

import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Icon } from '@/components/icons'
import type { WellnessContent, WellnessTreatment, WellnessTeamMember, WellnessTestimonial, WellnessFaqItem, WellnessTimetableSlot } from '@/utils/wellness/types'
import { getWellnessPreset } from '@/utils/wellness/presets'
import { getTypographyPreset, buildGoogleFontsUrl } from '@/utils/theme-editor-typography'
import BookingForm from '@/components/site/BookingForm'
import { useBookingContext } from '@/components/site/BookingContext'

type Props = {
  content: WellnessContent
  presetId?: string
  className?: string
  colorOverrides?: Record<string, string>
  typographyPreset?: string
  view?: string
  onViewChange?: (v: string) => void
}

type WellnessView = 'home' | 'treatments' | 'team' | 'space' | 'about' | 'contact'

// ─── Motion primitives ────────────────────────────────────────────────────────
// Plain functions (not hooks!) so they can be called safely inside .map()
// callbacks and conditional `view === '…'` branches without violating the
// rules of hooks. Every component that uses them calls `useReducedMotion()`
// once at the top to get `rm`, then threads it through.
//
// Start and end are the same for every visitor; only the travel time depends
// on `rm`. The server cannot know the visitor's setting, so it always paints
// the hidden start. When `initial`/`whileInView` were `{}` for reduced motion,
// nothing ever moved that paint to visible, and a visitor with "Reduce Motion"
// on saw only the header and the hero.
const STILL = { duration: 0 }

function revealAnim(rm: boolean, delay = 0) {
  return {
    initial: { opacity: 0, y: 28 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: rm ? STILL : { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }
  }
}

function fadeAnim(rm: boolean, delay = 0) {
  return {
    initial: { opacity: 0 },
    whileInView: { opacity: 1 },
    viewport: { once: true, amount: 0.15 },
    transition: rm ? STILL : { duration: 0.7, ease: 'easeOut', delay }
  }
}

// ─── Font preload ─────────────────────────────────────────────────────────────
function FontPreload() {
  return (
    <link
      rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400&family=Lato:wght@300;400;700&family=Raleway:wght@300;400;500;600&family=Inter:wght@300;400;500;600&display=block"
    />
  )
}

// ─── Stars ────────────────────────────────────────────────────────────────────
function Stars({ rating = 5, color }: { rating?: number; color: string }) {
  return (
    <span className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} viewBox="0 0 20 20" fill={i <= rating ? color : 'none'} stroke={color} strokeWidth="1.5" className="h-4 w-4">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </span>
  )
}

// ─── Divider ──────────────────────────────────────────────────────────────────
function OrnamentDivider({ color }: { color: string }) {
  return (
    <div className="flex items-center justify-center gap-4 py-2">
      <div className="h-px w-16 opacity-30" style={{ background: color }} />
      <svg viewBox="0 0 24 24" fill={color} className="h-3 w-3 opacity-50">
        <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6L12 2z" />
      </svg>
      <div className="h-px w-16 opacity-30" style={{ background: color }} />
    </div>
  )
}

// ─── Headline renderer (supports \n line breaks) ───────────────────────────
function MultilineHeadline({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  const lines = text.split('\\n')
  return (
    <span className={className} style={style}>
      {lines.map((line, i) => (
        <span key={i}>
          {line}
          {i < lines.length - 1 && <br />}
        </span>
      ))}
    </span>
  )
}

// ─── Main export ──────────────────────────────────────────────────────────────
export default function WellnessPreview({
  content,
  presetId = 'zen',
  className,
  colorOverrides,
  typographyPreset,
  view: controlledView,
  onViewChange,
}: Props) {
  const preset = getWellnessPreset(presetId)
  const colors = useMemo(
    () => ({ ...preset.colors, ...(colorOverrides || {}) }),
    [preset.colors, colorOverrides]
  )
  const typo = typographyPreset ? getTypographyPreset(typographyPreset) : null
  const headingFont = typo?.heading_font ?? preset.heading_font
  const bodyFont    = typo?.body_font    ?? preset.body_font

  const [internalView, setInternalView] = useState<WellnessView>('home')
  const view = (controlledView as WellnessView) || internalView
  const setView = (v: WellnessView) => {
    if (onViewChange) onViewChange(v); else setInternalView(v)
  }
  // Every "book" button leads to Beynoun's own booking form, which opens the
  // contact page. Never to an outside booking site.
  const goBook = () => {
    setView('contact')
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }

  const cssVars = useMemo(() => ({
    '--wl-primary': colors.primary,
    '--wl-accent': colors.accent,
    '--wl-bg': colors.background,
    '--wl-surface': colors.surface,
    '--wl-text': colors.text,
    '--wl-muted': colors.muted,
    '--wl-border': colors.border,
    '--wl-overlay': colors.overlay,
    '--wl-heading': headingFont,
    '--wl-body': bodyFont,
  }) as React.CSSProperties, [colors, headingFont, bodyFont])

  const isDark = presetId === 'noir'

  return (
    <div
      className={className}
      style={{
        ...cssVars,
        background: 'var(--wl-bg)',
        color: 'var(--wl-text)',
        fontFamily: 'var(--wl-body)',
        minHeight: '100%'
      }}
    >
      <FontPreload />
      {typo && <link rel="stylesheet" href={buildGoogleFontsUrl([typo])} />}
      <NavBar content={content} isDark={isDark} view={view} setView={setView} />

      {view === 'home' && (
        <>
          <HeroSection content={content} isDark={isDark} onBook={goBook} />
          <TrustBar content={content} isDark={isDark} />
          <PhilosophySection content={content} isDark={isDark} />
          <TestimonialsSection content={content} isDark={isDark} />
          <BookingCtaSection content={content} isDark={isDark} />
          <LocationSection content={content} isDark={isDark} />
        </>
      )}
      {view === 'treatments' && (
        <>
          <TimetableSection content={content} isDark={isDark} />
          <TreatmentsSection content={content} isDark={isDark} />
          <JourneySection content={content} isDark={isDark} />
        </>
      )}
      {view === 'team' && <TeamSection content={content} isDark={isDark} />}
      {view === 'space' && <SpaceSection content={content} isDark={isDark} />}
      {view === 'about' && (
        <>
          <PhilosophySection content={content} isDark={isDark} />
          <JourneySection content={content} isDark={isDark} />
        </>
      )}
      {view === 'contact' && (
        <>
          <BookingCtaSection content={content} isDark={isDark} />
          <LocationSection content={content} isDark={isDark} />
          <FaqSection content={content} isDark={isDark} />
        </>
      )}

      <FooterSection content={content} isDark={isDark} onBook={goBook} />
    </div>
  )
}

// ─── NavBar ───────────────────────────────────────────────────────────────────
function NavBar({ content, isDark, view, setView }: { content: WellnessContent; isDark: boolean; view: WellnessView; setView: (v: WellnessView) => void }) {
  const navLinks: { label: string; view: WellnessView }[] = [
    { label: 'الرئيسية', view: 'home' },
    { label: 'الجلسات', view: 'treatments' },
    { label: 'مساحتنا', view: 'space' },
    // No team, no team page: TeamSection renders nothing without members.
    ...(content.team.members.length ? [{ label: 'الفريق', view: 'team' as WellnessView }] : []),
    { label: 'من نحن', view: 'about' },
  ]
  const [menuOpen, setMenuOpen] = useState(false)
  // Close the mobile menu whenever the page changes.
  const go = (v: WellnessView) => { setView(v); setMenuOpen(false) }
  return (
    <nav
      data-section="brand"
      className="sticky top-0 z-50 px-8 py-4 backdrop-blur-xl"
      style={{
        background: isDark ? 'rgba(14,14,14,0.92)' : 'rgba(255,255,255,0.88)',
        borderBottom: `1px solid var(--wl-border)`
      }}
    >
      <div className="flex items-center justify-between gap-4">
        <button onClick={() => go('home')} className="min-w-0" style={{ fontFamily: 'var(--wl-heading)' }}>
          <span className="text-xl font-semibold" style={{ color: 'var(--wl-text)' }}>
            {content.brand.name}
          </span>
          <span className="ms-2 hidden text-xs uppercase opacity-50 sm:inline" style={{ color: 'var(--wl-muted)' }}>
            {content.brand.type}
          </span>
        </button>
        {/* Desktop nav — drop 'home' (the wordmark already returns home). */}
        <div className="hidden items-center gap-7 sm:flex">
          {navLinks.filter((l) => l.view !== 'home').map((item) => (
            <button key={item.view} onClick={() => go(item.view)} className="text-xs uppercase transition hover:opacity-100" style={{ color: view === item.view ? 'var(--wl-accent)' : 'var(--wl-text)', opacity: view === item.view ? 1 : 0.6, fontWeight: view === item.view ? 600 : 400 }}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* Beside a long name on a phone the full label was squeezed into a
              circle of word pieces («احج / ز / جلس / تك»). There the button
              says only the verb; the full label stays on the hero and from sm. */}
          <motion.button
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => go('contact')}
            className="whitespace-nowrap rounded-full px-5 py-2.5 text-xs font-bold uppercase shadow-sm"
            style={{ background: 'var(--wl-accent)', color: isDark ? '#0e0e0e' : 'var(--wl-primary)' }}
          >
            <span className="sm:hidden">{bookVerb(content)}</span>
            <span className="hidden sm:inline">{content.hero.cta_primary}</span>
          </motion.button>
          {/* Hamburger — only below sm, where the inline nav is hidden. */}
          <button
            type="button"
            aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:hidden"
            style={{ border: '1px solid var(--wl-border)', color: 'var(--wl-text)' }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
              {menuOpen
                ? <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                : <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile dropdown — the page list that was previously unreachable < sm. */}
      {menuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 flex flex-col gap-1 sm:hidden"
        >
          {navLinks.map((item) => (
            <button
              key={item.view}
              onClick={() => go(item.view)}
              className="rounded-xl px-4 py-3 text-right text-sm uppercase transition"
              style={{
                color: view === item.view ? 'var(--wl-accent)' : 'var(--wl-text)',
                background: view === item.view ? 'color-mix(in srgb, var(--wl-accent) 12%, transparent)' : 'transparent',
                fontWeight: view === item.view ? 600 : 400,
              }}
            >
              {item.label}
            </button>
          ))}
        </motion.div>
      )}
    </nav>
  )
}

// ─── Hero ─────────────────────────────────────────────────────────────────────
function HeroSection({ content, isDark, onBook }: { content: WellnessContent; isDark: boolean; onBook: () => void }) {
  const rm = useReducedMotion()
  return (
    <section data-section="hero" className="relative min-h-[90vh] overflow-hidden flex items-center">
      {/* Background image */}
      <div className="absolute inset-0 z-0">
        <img src={content.hero.image} alt="Studio" className="h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'var(--wl-overlay)' }} />
        {/* Subtle grain */}
        <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 256 256\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noise\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.9\' numOctaves=\'4\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noise)\'/%3E%3C/svg%3E")' }} />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-8 py-24">
        <div className="max-w-2xl">
          {/* Badge */}
          {content.hero.badge && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={rm ? STILL : { duration: 0.5 }}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-medium uppercase text-white backdrop-blur-sm"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
              {content.hero.badge}
            </motion.div>
          )}

          {/* Eyebrow */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={rm ? STILL : { duration: 0.55, delay: 0.08 }}
            className="mb-4 text-xs uppercase text-white/70"
          >
            {content.hero.eyebrow}
          </motion.p>

          {/* Headline */}
          <motion.h1
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={rm ? STILL : { duration: 0.65, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="mb-6 text-5xl font-light leading-[1.1] text-white sm:text-6xl lg:text-7xl"
            style={{ fontFamily: 'var(--wl-heading)' }}
          >
            <MultilineHeadline text={content.hero.headline} />
          </motion.h1>

          <OrnamentDivider color="#ffffff" />

          {/* Subheadline */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={rm ? STILL : { duration: 0.6, delay: 0.3 }}
            className="mt-6 max-w-lg text-base font-light leading-relaxed text-white/80"
          >
            {content.hero.subheadline}
          </motion.p>

          {/* CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={rm ? STILL : { duration: 0.55, delay: 0.42 }}
            className="mt-10 flex flex-wrap gap-4"
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.97 }}
              onClick={onBook}
              className="rounded-full px-8 py-3.5 text-sm font-semibold uppercase shadow-xl"
              style={{ background: 'var(--wl-accent)', color: '#1a1a1a' }}
            >
              {content.hero.cta_primary}
            </motion.button>
            <motion.a
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.97 }}
              href="#treatments"
              className="rounded-full border border-white/30 px-8 py-3.5 text-sm font-medium uppercase text-white backdrop-blur-sm transition hover:bg-white/10"
            >
              {content.hero.cta_secondary}
            </motion.a>
          </motion.div>
        </div>
      </div>

      {/* Scroll indicator */}
      <motion.div
        animate={rm ? {} : { y: [0, 8, 0] }}
        transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
        className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2"
      >
        <div className="flex h-8 w-5 items-start justify-center rounded-full border border-white/30 pt-1.5">
          <div className="h-2 w-0.5 rounded-full bg-white/60" />
        </div>
      </motion.div>
    </section>
  )
}

// ─── Trust Bar ────────────────────────────────────────────────────────────────
function TrustBar({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  if (!content.trust_bar?.items?.length) return null
  return (
    <div
      data-section="trust_bar"
      className="overflow-hidden py-4"
      style={{ background: isDark ? 'var(--wl-surface)' : 'var(--wl-primary)', borderBottom: '1px solid var(--wl-border)' }}
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-6">
        {content.trust_bar.items.map((item, i) => (
          <motion.div
            key={i}
            {...fadeAnim(rm,i * 0.08)}
            className="flex items-center gap-2.5 text-xs uppercase"
            style={{ color: isDark ? 'var(--wl-accent)' : 'rgba(255,255,255,0.85)' }}
          >
            <span className="opacity-80" style={{ color: 'var(--wl-accent)' }}><Icon name="sparkle" size={14} animation="none" hover={false} /></span>
            {item}
          </motion.div>
        ))}
      </div>
    </div>
  )
}

// ─── Philosophy ───────────────────────────────────────────────────────────────
function PhilosophySection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <section data-section="philosophy" className="px-8 py-24" style={{ background: 'var(--wl-bg)' }}>
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="mb-16 text-center">
          <motion.p {...fadeAnim(rm,)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>
            {content.philosophy.eyebrow}
          </motion.p>
          <motion.h2 {...revealAnim(rm,0.1)} className="text-4xl font-light leading-[1.15] sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
            <MultilineHeadline text={content.philosophy.heading} />
          </motion.h2>
          <OrnamentDivider color="var(--wl-accent)" />
          <motion.p {...revealAnim(rm,0.2)} className="mx-auto mt-4 max-w-xl text-base font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>
            {content.philosophy.subheading}
          </motion.p>
        </div>

        {/* Pillars */}
        <div className="grid gap-8 sm:grid-cols-3">
          {content.philosophy.pillars.map((pillar, i) => (
            <motion.div
              key={i}
              {...revealAnim(rm,i * 0.1)}
              className="rounded-3xl border p-8 text-center"
              style={{ borderColor: 'var(--wl-border)', background: 'var(--wl-surface)' }}
            >
              <div className="mb-5"><Icon name={pillar.icon} size={40} animation="float" /></div>
              <h3 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
                {pillar.title}
              </h3>
              <p className="text-sm font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>{pillar.text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ─── Treatments ───────────────────────────────────────────────────────────────
function TreatmentsSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const [activeCategory, setActiveCategory] = useState<string>('الكل')
  const categories = ['الكل', ...Array.from(new Set(content.treatments.items.map((t) => t.category).filter(Boolean)))]
  const filtered = activeCategory === 'الكل' ? content.treatments.items : content.treatments.items.filter((t) => t.category === activeCategory)

  return (
    <section id="treatments" data-section="treatments" className="px-8 py-24" style={{ background: isDark ? 'var(--wl-surface)' : 'var(--wl-surface)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-12 text-center">
          <motion.p {...fadeAnim(rm,)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>
            ما نقدّمه
          </motion.p>
          <motion.h2 {...revealAnim(rm,0.08)} className="text-4xl font-light sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
            {content.treatments.heading}
          </motion.h2>
          <OrnamentDivider color="var(--wl-accent)" />
          <motion.p {...revealAnim(rm,0.18)} className="mx-auto mt-4 max-w-xl text-base font-light" style={{ color: 'var(--wl-muted)' }}>
            {content.treatments.subheading}
          </motion.p>
        </div>

        {/* Category filter */}
        {categories.length > 2 && (
          <motion.div {...fadeAnim(rm,0.2)} className="mb-10 flex flex-wrap justify-center gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className="rounded-full border px-4 py-1.5 text-xs uppercase font-medium transition"
                style={{
                  background: activeCategory === cat ? 'var(--wl-accent)' : 'transparent',
                  borderColor: activeCategory === cat ? 'var(--wl-accent)' : 'var(--wl-border)',
                  color: activeCategory === cat ? (isDark ? '#0e0e0e' : 'var(--wl-primary)') : 'var(--wl-muted)'
                }}
              >
                {cat}
              </button>
            ))}
          </motion.div>
        )}

        {/* Treatment grid */}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t, i) => (
            <TreatmentCard key={t.name + i} treatment={t} index={i} isDark={isDark} />
          ))}
        </div>
      </div>
    </section>
  )
}

function TreatmentCard({ treatment: t, index, isDark }: { treatment: WellnessTreatment; index: number; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <motion.div
      {...revealAnim(rm,index * 0.07)}
      whileHover={{ y: -4, transition: { duration: 0.25 } }}
      className="group relative flex flex-col overflow-hidden rounded-3xl border"
      style={{ borderColor: 'var(--wl-border)', background: isDark ? 'rgba(255,255,255,0.04)' : 'var(--wl-bg)' }}
    >
      {/* Category stripe */}
      <div className="h-1 w-full" style={{ background: 'var(--wl-accent)', opacity: 0.6 }} />

      <div className="flex flex-1 flex-col p-6">
        {/* Badge */}
        {t.badge && (
          <span className="mb-3 self-start rounded-full border px-3 py-0.5 text-[0.6rem] font-bold uppercase"
            style={{ borderColor: 'var(--wl-accent)', color: 'var(--wl-accent)' }}>
            {t.badge}
          </span>
        )}

        <h3 className="mb-2 text-lg font-semibold leading-snug" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
          {t.name}
        </h3>
        <p className="mb-4 flex-1 text-sm font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>{t.description}</p>

        {/* Footer */}
        <div className="flex items-center justify-between border-t pt-4" style={{ borderColor: 'var(--wl-border)' }}>
          <div className="flex items-center gap-3">
            {t.duration && (
              <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--wl-muted)' }}>
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" strokeLinecap="round" />
                </svg>
                {t.duration}
              </span>
            )}
            {t.category && (
              <span className="rounded px-2 py-0.5 text-[0.6rem] uppercase"
                style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'var(--wl-surface)', color: 'var(--wl-muted)' }}>
                {t.category}
              </span>
            )}
          </div>
          {t.price && (
            <span className="text-sm font-semibold" style={{ color: 'var(--wl-primary)' }}>{t.price}</span>
          )}
        </div>
      </div>
    </motion.div>
  )
}

// ─── Journey ──────────────────────────────────────────────────────────────────
function JourneySection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <section data-section="journey" className="px-8 py-24" style={{ background: isDark ? 'var(--wl-bg)' : 'var(--wl-primary)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 text-center">
          <motion.h2 {...revealAnim(rm,)} className="text-4xl font-light sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: isDark ? 'var(--wl-text)' : '#fff' }}>
            {content.journey.heading}
          </motion.h2>
          <OrnamentDivider color={isDark ? 'var(--wl-accent)' : 'rgba(255,255,255,0.5)'} />
          <motion.p {...revealAnim(rm,0.1)} className="mx-auto mt-4 max-w-xl text-base font-light" style={{ color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.7)' }}>
            {content.journey.subheading}
          </motion.p>
        </div>
        <div className="grid gap-8 sm:grid-cols-3">
          {content.journey.steps.map((step, i) => (
            <motion.div key={i} {...revealAnim(rm,i * 0.1)} className="relative text-center">
              {/* Connector line */}
              {i < content.journey.steps.length - 1 && (
                // Logical start: in RTL the next step sits to the left, so the
                // line leaves this circle on its left and stops at the next one.
                <div className="absolute top-6 hidden h-px sm:block" style={{ insetInlineStart: 'calc(50% + 2.5rem)', width: 'calc(100% - 3rem)', background: isDark ? 'var(--wl-border)' : 'rgba(255,255,255,0.2)' }} />
              )}
              <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold"
                style={{ background: 'var(--wl-accent)', color: '#1a1a1a' }}>
                {step.step}
              </div>
              <h3 className="mb-3 text-lg font-semibold" style={{ fontFamily: 'var(--wl-heading)', color: isDark ? 'var(--wl-text)' : '#fff' }}>
                {step.title}
              </h3>
              <p className="text-sm font-light leading-relaxed" style={{ color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.68)' }}>
                {step.text}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ─── Team ─────────────────────────────────────────────────────────────────────
function TeamSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  if (!content.team.members.length) return null
  return (
    <section data-section="team" className="px-8 py-24" style={{ background: 'var(--wl-bg)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 text-center">
          <motion.p {...fadeAnim(rm,)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>
            من يقف خلف المركز
          </motion.p>
          <motion.h2 {...revealAnim(rm,0.08)} className="text-4xl font-light sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
            {content.team.heading}
          </motion.h2>
          <OrnamentDivider color="var(--wl-accent)" />
          <motion.p {...revealAnim(rm,0.18)} className="mx-auto mt-4 max-w-xl text-base font-light" style={{ color: 'var(--wl-muted)' }}>
            {content.team.subheading}
          </motion.p>
        </div>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {content.team.members.map((member, i) => (
            <TeamCard key={member.name + i} member={member} index={i} isDark={isDark} />
          ))}
        </div>
      </div>
    </section>
  )
}

function TeamCard({ member, index, isDark }: { member: WellnessTeamMember; index: number; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <motion.div
      {...revealAnim(rm,index * 0.1)}
      className="group overflow-hidden rounded-3xl border"
      style={{ borderColor: 'var(--wl-border)', background: 'var(--wl-surface)' }}
    >
      {/* Photo */}
      <div className="relative h-64 overflow-hidden">
        {member.image ? (
          <>
            <img src={member.image} alt={member.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
            <div className="absolute bottom-4 left-4">
              <p className="text-[0.6rem] uppercase text-white/70">{member.title}</p>
            </div>
          </>
        ) : (
          /* No photo: a calm panel with the first letter of the name, so the
             card keeps its height beside members who have one. */
          <div className="flex h-full w-full flex-col items-center justify-center gap-4" style={{ background: 'color-mix(in srgb, var(--wl-accent) 14%, var(--wl-surface))' }}>
            <span className="text-7xl font-light leading-none" style={{ color: 'var(--wl-accent)', fontFamily: 'var(--wl-heading)' }}>{member.name.trim().charAt(0)}</span>
            <span className="h-px w-10" style={{ background: 'var(--wl-accent)', opacity: 0.5 }} />
          </div>
        )}
      </div>
      <div className="p-6">
        <h3 className="mb-1 text-xl font-semibold" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>{member.name}</h3>
        {!member.image && member.title && <p className="mb-2 text-sm" style={{ color: 'var(--wl-accent)' }}>{member.title}</p>}
        {member.specialty && (
          <p className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>{member.specialty}</p>
        )}
        <p className="text-sm font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>{member.bio}</p>
      </div>
    </motion.div>
  )
}

// ─── Space / Gallery ──────────────────────────────────────────────────────────
function SpaceSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const [imgs] = useState(content.space.images)
  return (
    <section data-section="space" className="px-8 py-24" style={{ background: isDark ? 'var(--wl-surface)' : 'var(--wl-surface)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 grid gap-8 lg:grid-cols-2 lg:items-end">
          <div>
            <motion.p {...fadeAnim(rm,)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>
              المكان
            </motion.p>
            <motion.h2 {...revealAnim(rm,0.08)} className="text-4xl font-light leading-snug sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
              {content.space.heading}
            </motion.h2>
            <OrnamentDivider color="var(--wl-accent)" />
            <motion.p {...revealAnim(rm,0.18)} className="mt-4 text-base font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>
              {content.space.subheading}
            </motion.p>
          </div>
          {/* Amenities */}
          {content.space.amenities?.length ? (
          <motion.div {...revealAnim(rm,0.22)} className="grid grid-cols-2 gap-3">
            {content.space.amenities.map((a, i) => (
              <div key={i} className="flex items-center gap-2.5 rounded-2xl border p-3"
                style={{ borderColor: 'var(--wl-border)', background: isDark ? 'rgba(255,255,255,0.03)' : 'var(--wl-bg)' }}>
                <span style={{ color: 'var(--wl-accent)' }}><Icon name="sparkle" size={13} animation="none" hover={false} /></span>
                <span className="text-xs font-light" style={{ color: 'var(--wl-text)' }}>{a}</span>
              </div>
            ))}
          </motion.div>
          ) : null}
        </div>

        {/* Photo grid — the owner's own photos only; none, no grid. */}
        {!imgs.length ? null : imgs.length >= 4 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {imgs.slice(0, 4).map((img, i) => (
              <motion.div key={i} {...revealAnim(rm,i * 0.08)} className={`relative overflow-hidden rounded-2xl ${i === 0 ? 'col-span-2 row-span-2' : ''}`}
                style={{ aspectRatio: i === 0 ? '4/3' : '1/1' }}>
                <img src={img.url} alt={img.alt || `Studio ${i + 1}`} className="h-full w-full object-cover transition duration-700 hover:scale-105" />
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {imgs.map((img, i) => (
              <motion.div key={i} {...revealAnim(rm,i * 0.1)} className="overflow-hidden rounded-2xl" style={{ aspectRatio: '4/3' }}>
                <img src={img.url} alt={img.alt || `Studio ${i + 1}`} className="h-full w-full object-cover transition duration-700 hover:scale-105" />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// ─── Testimonials ─────────────────────────────────────────────────────────────
function TestimonialsSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const items = content.testimonials.items.filter((t) => t.text?.trim())
  const reviewsUrl = content.links?.reviews_url
  // Reviews are the owner's own. With none and no link to them, the section
  // has nothing true to say, so it is not drawn.
  if (!items.length && !reviewsUrl) return null
  const platform = reviewPlatform(reviewsUrl)
  return (
    <section data-section="testimonials" className="px-8 py-24" style={{ background: isDark ? 'var(--wl-bg)' : 'var(--wl-bg)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 text-center">
          <motion.p {...fadeAnim(rm,)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>
            قصص عملائنا
          </motion.p>
          <motion.h2 {...revealAnim(rm,0.08)} className="text-4xl font-light sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
            {content.testimonials.heading}
          </motion.h2>
          <OrnamentDivider color="var(--wl-accent)" />
          <motion.p {...revealAnim(rm,0.18)} className="mx-auto mt-4 max-w-xl text-base font-light" style={{ color: 'var(--wl-muted)' }}>
            {content.testimonials.subheading}
          </motion.p>

          {/* Rating badge */}
          <motion.div {...revealAnim(rm,0.26)} className="mt-8 inline-flex items-center gap-3 rounded-full border px-6 py-3"
            style={{ borderColor: 'var(--wl-border)', background: 'var(--wl-surface)' }}>
            <Stars rating={Math.round(content.testimonials.average_rating || 5)} color="var(--wl-accent)" />
            <span className="text-sm font-semibold" style={{ color: 'var(--wl-text)' }}>{(content.testimonials.average_rating || 5).toFixed(1)}</span>
            {content.testimonials.review_count ? (
              <span className="text-xs" style={{ color: 'var(--wl-muted)' }}>
                من {content.testimonials.review_count} تقييم{platform ? ` على ${platform}` : ''}
              </span>
            ) : null}
          </motion.div>
        </div>

        {items.length ? (
          <div className={`grid gap-6 ${items.length >= 3 ? 'sm:grid-cols-3' : items.length === 2 ? 'sm:grid-cols-2' : 'mx-auto max-w-xl'}`}>
            {items.map((t, i) => (
              <TestimonialCard key={i} testimonial={t} index={i} isDark={isDark} />
            ))}
          </div>
        ) : null}

        {reviewsUrl ? (
          <div className="mt-10 text-center">
            <a href={reviewsUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-semibold transition hover:opacity-80"
              style={{ borderColor: 'var(--wl-accent)', color: 'var(--wl-text)' }}>
              اقرأ كل التقييمات{platform ? ` على ${platform}` : ''}
              <span aria-hidden style={{ color: 'var(--wl-accent)' }}>←</span>
            </a>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function TestimonialCard({ testimonial: t, index, isDark }: { testimonial: WellnessTestimonial; index: number; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <motion.div
      {...revealAnim(rm,index * 0.1)}
      className="relative flex flex-col rounded-3xl border p-7"
      style={{ borderColor: 'var(--wl-border)', background: 'var(--wl-surface)' }}
    >
      {/* Large quotation mark */}
      <div className="absolute right-6 top-4 text-6xl font-serif leading-none opacity-10 select-none" style={{ color: 'var(--wl-accent)', fontFamily: 'Georgia, serif' }}>"</div>
      <Stars rating={t.rating} color="var(--wl-accent)" />
      <p className="mt-4 flex-1 text-sm font-light leading-relaxed" style={{ color: 'var(--wl-text)', opacity: 0.85 }}>
        "{t.text}"
      </p>
      <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--wl-border)' }}>
        <p className="text-sm font-semibold" style={{ color: 'var(--wl-text)' }}>{t.name}</p>
        {t.treatment && (
          <p className="mt-0.5 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>{t.treatment}</p>
        )}
      </div>
    </motion.div>
  )
}

// ─── Booking CTA ──────────────────────────────────────────────────────────────
function BookingCtaSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const { enabled } = useBookingContext()
  return (
    <section data-section="booking_cta" className="relative overflow-hidden px-8 py-28">
      <div className="absolute inset-0 z-0">
        <img src={content.booking_cta.image} alt={bookVerb(content)} className="h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'var(--wl-overlay)' }} />
      </div>
      <div className="relative z-10 mx-auto max-w-3xl text-center">
        <motion.p {...fadeAnim(rm,)} className="mb-4 text-xs uppercase text-white/60">
          {content.booking_cta.eyebrow}
        </motion.p>
        <motion.h2 {...revealAnim(rm,0.1)} className="text-5xl font-light leading-[1.1] text-white sm:text-6xl" style={{ fontFamily: 'var(--wl-heading)' }}>
          {content.booking_cta.heading}
        </motion.h2>
        <OrnamentDivider color="rgba(255,255,255,0.4)" />
        <motion.p {...revealAnim(rm,0.2)} className="mx-auto mt-5 max-w-lg text-base font-light text-white/75">
          {content.booking_cta.subheading}
        </motion.p>
        {enabled ? (
          <motion.div
            {...revealAnim(rm, 0.3)}
            className="mx-auto mt-10 w-full max-w-lg rounded-2xl p-6 text-start shadow-2xl backdrop-blur-md sm:p-8"
            style={{
              background: isDark ? 'rgba(18,18,20,0.88)' : 'rgba(255,255,255,0.95)',
              border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'}`,
            }}
          >
            <BookingForm type="appointment" palette={wellnessPalette(isDark)} />
            {whatsappHref(content.links?.whatsapp) || telHref(content) ? (
              <div className="mt-4 flex flex-col items-center gap-3">
                <span className="text-xs" style={{ color: isDark ? 'rgba(255,255,255,0.55)' : '#6b6b6b' }}>أو</span>
                <div className="flex flex-wrap justify-center gap-3">
                  <WhatsAppBookButton content={content} />
                  <CallBookButton content={content} />
                </div>
              </div>
            ) : null}
            {content.booking_cta.note && (
              <p className="mt-4 text-center text-xs" style={{ color: isDark ? 'rgba(255,255,255,0.55)' : '#6b6b6b' }}>
                {content.booking_cta.note}
              </p>
            )}
          </motion.div>
        ) : (
          <motion.div {...revealAnim(rm,0.3)} className="mt-10 flex flex-col items-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-3">
            <motion.a
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.97 }}
              href={contactHref(content)}
              className="inline-block rounded-full px-12 py-4 text-sm font-bold uppercase shadow-2xl"
              style={{ background: 'var(--wl-accent)', color: '#1a1a1a' }}
            >
              {content.booking_cta.cta_label}
            </motion.a>
            <WhatsAppBookButton content={content} onDark />
            </div>
            {content.booking_cta.note ? <p className="text-xs text-white/50">{content.booking_cta.note}</p> : null}
          </motion.div>
        )}
      </div>
    </section>
  )
}

// When the owner's plan has no booking form, the booking button calls or
// emails them. It never sends the visitor to another booking site.
function contactHref(content: WellnessContent): string {
  const phone = (content.footer.phone || '').replace(/[^\d+]/g, '')
  return phone ? `tel:${phone}` : `mailto:${content.footer.email}`
}

/** The owner's number as a tel: link, or '' when there is no usable number. */
function telHref(content: WellnessContent): string {
  const phone = (content.footer.phone || '').replace(/[^\d+]/g, '')
  return phone.replace(/\D/g, '').length >= 6 ? `tel:${phone}` : ''
}

/** «اتصل» or «اتصلي», following the verb the site already books with. */
function callVerb(content: WellnessContent): string {
  return bookVerb(content) === 'احجزي' ? 'اتصلي' : 'اتصل'
}

function wellnessPalette(isDark: boolean) {
  return {
    accent: 'var(--wl-accent)',
    accentText: '#1a1a1a',
    text: isDark ? '#f5f5f5' : '#1a1a1a',
    muted: isDark ? 'rgba(245,245,245,0.62)' : '#6b6b6b',
    surface: isDark ? 'rgba(255,255,255,0.05)' : '#ffffff',
    border: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)',
    headingFont: 'var(--wl-heading)',
    bodyFont: 'var(--wl-body)',
    radius: 12,
  }
}

// ─── FAQ ──────────────────────────────────────────────────────────────────────
function FaqSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const [open, setOpen] = useState<number | null>(null)
  if (!content.faq?.items?.length) return null
  return (
    <section data-section="faq" className="px-8 py-24" style={{ background: 'var(--wl-surface)' }}>
      <div className="mx-auto max-w-3xl">
        <div className="mb-14 text-center">
          <motion.h2 {...revealAnim(rm,)} className="text-4xl font-light" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
            {content.faq.heading}
          </motion.h2>
          <OrnamentDivider color="var(--wl-accent)" />
        </div>
        <div className="space-y-3">
          {content.faq.items.map((item, i) => (
            <FaqItem key={i} item={item} index={i} open={open === i} onToggle={() => setOpen(open === i ? null : i)} isDark={isDark} />
          ))}
        </div>
      </div>
    </section>
  )
}

function FaqItem({ item, index, open, onToggle, isDark }: { item: WellnessFaqItem; index: number; open: boolean; onToggle: () => void; isDark: boolean }) {
  const rm = !!useReducedMotion()
  return (
    <motion.div {...fadeAnim(rm,index * 0.05)} className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--wl-border)', background: isDark ? 'rgba(255,255,255,0.03)' : 'var(--wl-bg)' }}>
      <button onClick={onToggle} className="flex w-full items-center justify-between p-5 text-left transition hover:opacity-80">
        <span className="pr-6 text-sm font-medium" style={{ color: 'var(--wl-text)' }}>{item.q}</span>
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.22 }} className="shrink-0 text-xl font-light" style={{ color: 'var(--wl-accent)' }}>
          +
        </motion.span>
      </button>
      <motion.div
        initial={false}
        animate={{ height: open ? 'auto' : 0, opacity: open ? 1 : 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden"
      >
        <p className="px-5 pb-5 text-sm font-light leading-relaxed" style={{ color: 'var(--wl-muted)' }}>{item.a}</p>
      </motion.div>
    </motion.div>
  )
}

// ─── Footer ───────────────────────────────────────────────────────────────────
function FooterSection({ content, isDark, onBook }: { content: WellnessContent; isDark: boolean; onBook: () => void }) {
  return (
    <footer className="px-8 py-16" style={{ background: isDark ? 'var(--wl-surface)' : 'var(--wl-primary)', borderTop: '1px solid var(--wl-border)' }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="lg:col-span-2">
            <p className="mb-3 text-2xl font-light" style={{ fontFamily: 'var(--wl-heading)', color: isDark ? 'var(--wl-text)' : '#fff' }}>
              {content.brand.name}
            </p>
            <p className="max-w-xs text-sm font-light leading-relaxed" style={{ color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.65)' }}>
              {content.footer.tagline}
            </p>
          </div>
          {/* Contact */}
          <div>
            <p className="mb-4 text-xs font-bold uppercase" style={{ color: isDark ? 'var(--wl-accent)' : 'rgba(255,255,255,0.5)' }}>
              تواصل
            </p>
            <div className="space-y-2 text-sm font-light" style={{ color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.7)' }}>
              {content.footer.phone ? (
                <p>{telHref(content)
                  ? <a href={telHref(content)} className="inline-flex min-h-[44px] -my-3 items-center underline underline-offset-4 hover:opacity-80"><bdi dir="ltr">{content.footer.phone}</bdi></a>
                  : <bdi dir="ltr">{content.footer.phone}</bdi>}</p>
              ) : null}
              <p>{content.footer.email}</p>
              {content.footer.address && <p>{content.footer.address}</p>}
            </div>
          </div>
          {/* Hours */}
          <div>
            <p className="mb-4 text-xs font-bold uppercase" style={{ color: isDark ? 'var(--wl-accent)' : 'rgba(255,255,255,0.5)' }}>
              ساعات العمل
            </p>
            <p className="text-sm font-light leading-relaxed" style={{ color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.7)' }}>
              {content.footer.hours || 'تواصل معنا لمعرفة المواعيد'}
            </p>
            <button type="button" onClick={onBook}
              className="mt-4 inline-block rounded-full px-5 py-2.5 text-xs font-bold uppercase"
              style={{ background: 'var(--wl-accent)', color: '#1a1a1a' }}>
              {bookVerb(content)} الآن
            </button>
          </div>
        </div>
        <div className="border-t pt-8 text-center text-xs" style={{ borderColor: isDark ? 'var(--wl-border)' : 'rgba(255,255,255,0.15)', color: isDark ? 'var(--wl-muted)' : 'rgba(255,255,255,0.4)' }}>
          {content.footer.legal}
        </div>
      </div>
    </footer>
  )
}


// ─── Links helpers ────────────────────────────────────────────────────────────
function reviewPlatform(url?: string): string {
  if (!url) return ''
  const u = url.toLowerCase()
  if (/google\.|g\.page|goo\.gl|maps\.app/.test(u)) return 'Google'
  if (u.includes('trustpilot')) return 'Trustpilot'
  if (u.includes('facebook') || u.includes('fb.')) return 'Facebook'
  if (u.includes('tripadvisor')) return 'Tripadvisor'
  if (u.includes('instagram')) return 'Instagram'
  return ''
}

/** A wa.me link from a full link or a bare number. Empty when there is no number. */
/**
 * "احجز" or "احجزي". A site for women already says "احجزي" in its own booking
 * labels; the buttons the template writes itself follow that, so one page
 * does not speak to the visitor both ways.
 */
function bookVerb(content: WellnessContent): string {
  const labels = [content.hero?.cta_primary, content.booking_cta?.cta_label, content.booking_cta?.heading].join(' ')
  return labels.includes('احجزي') ? 'احجزي' : 'احجز'
}

function whatsappHref(v?: string): string {
  const raw = (v || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  const digits = raw.replace(/[^0-9]/g, '').replace(/^00/, '')
  return digits.length >= 8 ? `https://wa.me/${digits}` : ''
}

function mapLinks(content: WellnessContent): { open: string; embed: string } | null {
  const address = [content.footer.address, content.brand.city].filter(Boolean).join('، ')
  const custom = content.links?.map_url?.trim()
  if (!address && !custom) return null
  const q = encodeURIComponent(address || content.brand.name)
  return {
    open: custom || `https://www.google.com/maps/search/?api=1&query=${q}`,
    embed: `https://www.google.com/maps?q=${q}&output=embed`,
  }
}

// ─── WhatsApp ─────────────────────────────────────────────────────────────────
function WaGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.64-2.05-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.07-.12-.27-.2-.57-.35zM12.05 21.8h-.01a9.8 9.8 0 0 1-5-1.37l-.36-.21-3.72.97 1-3.62-.24-.37a9.78 9.78 0 0 1-1.5-5.22c0-5.41 4.4-9.81 9.83-9.81 2.62 0 5.09 1.02 6.94 2.88a9.75 9.75 0 0 1 2.87 6.94c0 5.41-4.4 9.81-9.81 9.81zm8.35-18.16A11.73 11.73 0 0 0 12.05.2C5.54.2.25 5.48.25 11.99c0 2.08.54 4.11 1.58 5.9L.15 24l6.26-1.64a11.8 11.8 0 0 0 5.64 1.44h.01c6.5 0 11.8-5.29 11.8-11.8 0-3.15-1.23-6.11-3.46-8.36z" />
    </svg>
  )
}

/** "Book on WhatsApp", sitting next to the booking action. Nothing when there is no number. */
function WhatsAppBookButton({ content, onDark = false }: { content: WellnessContent; onDark?: boolean }) {
  const href = whatsappHref(content.links?.whatsapp)
  if (!href) return null
  const text = encodeURIComponent(`مرحبًا ${content.brand.name}، أريد حجز موعد.`)
  const link = href.includes('?') ? href : `${href}?text=${text}`
  return (
    <motion.a
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.97 }}
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center justify-center gap-2 rounded-full border px-8 py-4 text-sm font-bold"
      style={onDark
        ? { borderColor: 'rgba(255,255,255,0.55)', color: '#fff', background: 'rgba(255,255,255,0.08)' }
        : { borderColor: 'var(--wl-border)', color: 'var(--wl-text)', background: 'var(--wl-surface)' }}
    >
      <WaGlyph className="h-5 w-5" />
      {bookVerb(content)} على واتساب
    </motion.a>
  )
}

/** "Call to book", beside "Book on WhatsApp" under the booking form. Nothing when there is no number. */
function CallBookButton({ content }: { content: WellnessContent }) {
  const href = telHref(content)
  if (!href) return null
  return (
    <motion.a
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.97 }}
      href={href}
      className="inline-flex items-center justify-center gap-2 rounded-full border px-8 py-4 text-sm font-bold"
      style={{ borderColor: 'var(--wl-border)', color: 'var(--wl-text)', background: 'var(--wl-surface)' }}
    >
      <Icon name="phone" size={18} animation="none" hover={false} static />
      {callVerb(content)} للحجز
    </motion.a>
  )
}

// ─── Location ─────────────────────────────────────────────────────────────────
function LocationSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const links = mapLinks(content)
  if (!links) return null
  const wa = whatsappHref(content.links?.whatsapp)
  const tel = telHref(content)
  const details = (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-2 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>موقعنا</p>
        <h2 className="text-3xl font-light sm:text-4xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>
          {content.brand.name}
        </h2>
      </div>
      <dl className="grid gap-4 text-sm">
        {content.footer.address ? (
          <div><dt className="mb-1 text-xs" style={{ color: 'var(--wl-muted)' }}>العنوان</dt><dd style={{ color: 'var(--wl-text)' }}>{content.footer.address}</dd></div>
        ) : null}
        {content.footer.hours ? (
          <div><dt className="mb-1 text-xs" style={{ color: 'var(--wl-muted)' }}>ساعات العمل</dt><dd style={{ color: 'var(--wl-text)' }}>{content.footer.hours}</dd></div>
        ) : null}
        {content.footer.phone ? (
          <div><dt className="mb-1 text-xs" style={{ color: 'var(--wl-muted)' }}>الهاتف</dt><dd dir="ltr" className="text-right" style={{ color: 'var(--wl-text)' }}>
            {tel ? (
              <a href={tel} className="inline-flex min-h-[44px] -my-[11px] items-center gap-2 font-semibold underline decoration-2 underline-offset-[6px]" style={{ textDecorationColor: 'var(--wl-accent)' }}>
                <Icon name="phone" size={16} animation="none" hover={false} static />
                {content.footer.phone}
              </a>
            ) : content.footer.phone}
          </dd></div>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-3">
        <a href={links.open} target="_blank" rel="noopener noreferrer"
          className="rounded-full px-6 py-3 text-sm font-bold"
          style={{ background: 'var(--wl-accent)', color: isDark ? '#0e0e0e' : 'var(--wl-primary)' }}>
          افتح في الخرائط
        </a>
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer"
            className="rounded-full border px-6 py-3 text-sm font-semibold"
            style={{ borderColor: 'var(--wl-border)', color: 'var(--wl-text)' }}>
            اسأل عن الطريق
          </a>
        ) : null}
        {tel ? (
          <a href={tel}
            className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-semibold"
            style={{ borderColor: 'var(--wl-border)', color: 'var(--wl-text)' }}>
            <Icon name="phone" size={16} animation="none" hover={false} static />
            {callVerb(content)} بنا
          </a>
        ) : null}
      </div>
    </div>
  )
  return (
    <section data-section="links" className="px-6 py-20 sm:px-8" style={{ background: 'var(--wl-surface)' }}>
      <motion.div {...revealAnim(rm)} className="mx-auto max-w-5xl">
        <div className="grid items-stretch gap-8 lg:grid-cols-[1fr_1.4fr]">
          {details}
          <div className="overflow-hidden rounded-3xl border" style={{ borderColor: 'var(--wl-border)', minHeight: 300 }}>
            <iframe title={`خريطة ${content.brand.name}`} src={links.embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
              className="h-full min-h-[300px] w-full" style={{ border: 0, filter: isDark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />
          </div>
        </div>
      </motion.div>
    </section>
  )
}

// ─── Timetable ────────────────────────────────────────────────────────────────
const WEEK = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة']

function TimetableSection({ content, isDark }: { content: WellnessContent; isDark: boolean }) {
  const rm = !!useReducedMotion()
  const tt = content.timetable
  const slots = (tt?.slots || []).filter((s) => s.name?.trim() && s.day)
  const days = WEEK.filter((d) => slots.some((s) => s.day === d))
  const [active, setActive] = useState(0)
  if (!tt || !slots.length) return null
  const byDay = (d: string) => slots.filter((s) => s.day === d).sort((a, b) => a.time.localeCompare(b.time))
  const header = (
    <div className="mb-10 text-center">
      <motion.p {...fadeAnim(rm)} className="mb-3 text-xs uppercase" style={{ color: 'var(--wl-accent)' }}>جدول الحصص</motion.p>
      <motion.h2 {...revealAnim(rm, 0.08)} className="text-4xl font-light sm:text-5xl" style={{ fontFamily: 'var(--wl-heading)', color: 'var(--wl-text)' }}>{tt.heading || 'جدول الحصص'}</motion.h2>
      {tt.subheading ? <p className="mx-auto mt-4 max-w-xl text-base font-light" style={{ color: 'var(--wl-muted)' }}>{tt.subheading}</p> : null}
    </div>
  )
  const slotCard = (s: WellnessTimetableSlot, i: number) => (
    <div key={i} className="rounded-2xl border p-4" style={{ borderColor: 'var(--wl-border)', background: isDark ? 'rgba(255,255,255,0.03)' : 'var(--wl-surface)' }}>
      <p dir="ltr" className="text-right text-xs font-semibold tabular-nums" style={{ color: 'var(--wl-accent)' }}>{s.time}</p>
      <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--wl-text)' }}>{s.name}</p>
      {(s.teacher || s.level) ? (
        <p className="mt-1 text-xs" style={{ color: 'var(--wl-muted)' }}>{[s.teacher, s.level].filter(Boolean).join(' · ')}</p>
      ) : null}
    </div>
  )
  return (
    <section data-section="timetable" className="px-6 py-20 sm:px-8" style={{ background: 'var(--wl-bg)' }}>
      <div className="mx-auto max-w-6xl">
        {header}
          <div className="mx-auto max-w-2xl">
            <div role="tablist" aria-label="أيام الأسبوع" className="mb-6 flex gap-2 overflow-x-auto pb-1">
              {days.map((d, i) => (
                <button key={d} role="tab" aria-selected={active === i} onClick={() => setActive(i)}
                  className="shrink-0 rounded-full border px-4 py-2 text-sm transition"
                  style={{
                    borderColor: active === i ? 'var(--wl-accent)' : 'var(--wl-border)',
                    background: active === i ? 'var(--wl-accent)' : 'transparent',
                    color: active === i ? (isDark ? '#0e0e0e' : 'var(--wl-primary)') : 'var(--wl-text)',
                    fontWeight: active === i ? 700 : 400,
                  }}>
                  {d}
                </button>
              ))}
            </div>
            <div className="grid gap-3">
              {byDay(days[Math.min(active, days.length - 1)]).map((s, i) => (
                <div key={i} className="flex items-center gap-5 rounded-2xl border p-4" style={{ borderColor: 'var(--wl-border)', background: 'var(--wl-surface)' }}>
                  <span dir="ltr" className="w-20 shrink-0 text-sm font-semibold tabular-nums" style={{ color: 'var(--wl-accent)' }}>{s.time}</span>
                  <div className="min-w-0">
                    <p className="font-semibold" style={{ color: 'var(--wl-text)' }}>{s.name}</p>
                    {(s.teacher || s.level) ? <p className="text-xs" style={{ color: 'var(--wl-muted)' }}>{[s.teacher, s.level].filter(Boolean).join(' · ')}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
      </div>
    </section>
  )
}
