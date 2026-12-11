'use client'

/**
 * How the dashboard moves from one page to another (Anas 12-11, item 10:
 * «take Apple's motion»). The iPhone's own two navigation moves:
 *
 *   zoom  a tapped card grows into its page while the page behind it sinks
 *         back a little and dims; Back shrinks the page into the very same
 *         card (iOS 18's zoom transition).
 *   push  a page opened from a card slides in over the one beneath it, which
 *         drifts a third of the way off and dims; Back slides it off again
 *         (the navigation stack's push).
 *
 * Both run on Apple's default spring: critically damped, 0.55 s response, no
 * bounce. Moving between peers (the side menu, the dock) is a short
 * cross-fade, as switching tabs is on the iPhone. A sheet grows out of the row
 * that opened it. Back returns to where you were on the page.
 *
 * SAMPLE: chosen on /demo/dashboard with ?nav=zoom|push.
 * Nothing moves under prefers-reduced-motion or without View Transitions.
 */
import { flushSync } from 'react-dom'
import { reduceMotion } from './ui'

type VT = { finished: Promise<void>; ready: Promise<void> }
type VTDoc = Document & { startViewTransition?: (cb: () => void) => VT }

export type NavStyle = 'zoom' | 'push'
export const navStyle = (): NavStyle => {
  const s = typeof document === 'undefined' ? '' : document.documentElement.dataset.nav
  return s === 'push' ? 'push' : 'zoom'
}

export const canTransition = () =>
  typeof document !== 'undefined' && !!(document as VTDoc).startViewTransition && !reduceMotion()

/* ---- what was just tapped -------------------------------------------------- */
let tap: { el: HTMLElement; t: number } | null = null

/** A capture listener on the frame: remembers the element a press landed on. */
export function noteTap(e: Event) {
  const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('a, button, [role="button"], tr, li')
  if (el) tap = { el, t: performance.now() }
}

/** The element pressed in the last moment, if it is still on screen. */
export function recentTap(ms = 800): HTMLElement | null {
  return tap && performance.now() - tap.t < ms && tap.el.isConnected ? tap.el : null
}

/** The cards that can become a page: whole cards, quick tiles and the hero chips. */
const CARD = '.card, .q, .chip'
const cardsOnPage = () => Array.from(document.querySelectorAll<HTMLElement>(`.v6 .page.on :is(${CARD})`))

export type Card = { el: HTMLElement; i: number }

/** The card the last press came from, and its place among the page's cards. */
export function tappedCard(): Card | null {
  const t = recentTap()
  const c = t?.closest<HTMLElement>(CARD)
  if (!c || !c.closest('.page.on')) return null
  const i = cardsOnPage().indexOf(c)
  return i < 0 ? null : { el: c, i }
}

/** The row a sheet should grow out of. */
export function tappedRow(): HTMLElement | null {
  const t = recentTap()
  if (!t || t.closest('.sheet, .pop, .pal')) return null
  const row = t.closest<HTMLElement>('.bk, .row, .r, tr, li, .card, .q') || t
  const r = row.getBoundingClientRect()
  return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight ? row : null
}

/* ---- one move -------------------------------------------------------------- */
export type Move = {
  /** Renders the next page. Runs inside flushSync. */
  apply: () => void
  back?: boolean
  /** +1 further down the menu, -1 further up, 0 the same place. */
  dir?: number
  /** Forward: the card that was pressed. */
  card?: Card | null
  /** Back: the card the page was opened from, by its place on the page. */
  returnTo?: number | null
  /** Where to stand on the next page. */
  scroll?: number
}

const CLASSES = ['nm-fade', 'nm-zoom', 'nm-back', 'nm-push', 'nm-clip']

/**
 * Turns the page into its own one-screen window onto where it is scrolled,
 * so a page that is leaving can be carried as one screen (what you see) and
 * not as its whole length. Nothing on screen moves.
 */
function frameAtView(page: HTMLElement) {
  const y = window.scrollY
  const top = page.getBoundingClientRect().top + y
  page.style.height = `calc(100dvh - ${Math.round(top)}px)`
  page.style.overflow = 'hidden'
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  page.scrollTop = y
}

export function move(m: Move) {
  const run = () => {
    flushSync(m.apply)
    window.scrollTo({ top: m.scroll || 0, behavior: 'instant' as ScrollBehavior })
  }
  if (!canTransition()) { run(); return }

  const html = document.documentElement
  html.dataset.nmMoved = ''
  const page = () => document.querySelector<HTMLElement>('.v6 .page.on')
  const deep = m.back ? m.returnTo != null : !!m.card
  const kind = !deep ? 'fade' : navStyle()

  const named: HTMLElement[] = []
  const name = (el: HTMLElement | null | undefined, n: string) => { if (el) { el.style.viewTransitionName = n; named.push(el) } }
  const unname = () => { for (const el of named.splice(0)) { el.style.viewTransitionName = ''; el.style.height = ''; el.style.overflow = '' } }

  html.classList.remove(...CLASSES)
  const cur = page()
  if (kind === 'fade') { html.classList.add('nm-fade'); name(cur, 'page') }
  else {
    html.classList.add(kind === 'zoom' ? 'nm-zoom' : 'nm-push')
    if (m.back) html.classList.add('nm-back')
    if (cur && m.back) frameAtView(cur)
    if (kind === 'zoom') {
      // Forward: the card zooms, the page under it sinks. Back: the page zooms.
      if (m.back) name(cur, 'zoom')
      else { name(m.card?.el, 'zoom'); name(cur, 'under') }
    } else {
      name(cur, m.back ? 'top' : 'under')
    }
  }

  const t = (document as VTDoc).startViewTransition!(() => {
    unname()
    run()
    const next = page()
    if (kind === 'fade') { name(next, 'page'); return }
    // A page arriving is carried one screen tall; the rest is simply there when the move ends.
    if (!m.back && next) html.classList.add('nm-clip')
    if (kind === 'zoom') {
      if (m.back) {
        name(next, 'under')
        name(cardsOnPage()[m.returnTo as number], 'zoom')
      } else name(next, 'zoom')
    } else {
      name(next, m.back ? 'under' : 'top')
    }
  })
  t.finished.finally(() => {
    html.classList.remove(...CLASSES)
    unname()
  })
}
