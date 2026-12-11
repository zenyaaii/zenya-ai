'use client'

/**
 * How the dashboard moves from one page to another (Anas 12-11, item 10).
 *
 * SAMPLE — three styles, chosen on /demo/dashboard with ?nav=a|b|c:
 *   a  v6 as designed: the page fades and rises in place.
 *   b  the card becomes the page: a tapped card on a page grows into the
 *      next page, and Back shrinks that page into the very same card. Moving
 *      along the side menu slides the page the way the menu runs, and back
 *      the other way.
 *   c  layers: a page opened from a card slides over the one beneath it,
 *      and Back slides it off the same side.
 *
 * Every style: Back returns to where you were on the page (scroll), a sheet
 * grows out of the row that opened it, and a menu out of its button.
 * Nothing moves under prefers-reduced-motion or without View Transitions.
 */
import { flushSync } from 'react-dom'
import { reduceMotion } from './ui'

type VT = { finished: Promise<void>; ready: Promise<void> }
type VTDoc = Document & { startViewTransition?: (cb: () => void) => VT }

export type NavStyle = 'a' | 'b' | 'c'
export const navStyle = (): NavStyle => {
  const s = typeof document === 'undefined' ? '' : document.documentElement.dataset.nav
  return s === 'b' || s === 'c' ? s : 'a'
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

const CLASSES = ['nav-vt', 'nm-morph', 'nm-clip', 'nm-down', 'nm-up', 'nm-push', 'nm-pop']

export function move(m: Move) {
  const run = () => {
    flushSync(m.apply)
    window.scrollTo({ top: m.scroll || 0, behavior: 'instant' as ScrollBehavior })
  }
  if (!canTransition()) { run(); return }

  const html = document.documentElement
  const s = navStyle()
  const page = () => document.querySelector<HTMLElement>('.v6 .page.on')
  const fromCard = m.back ? m.returnTo != null : !!m.card
  const kind = s === 'b' ? (fromCard ? 'morph' : m.dir ? 'slide' : 'fade')
    : s === 'c' ? (fromCard ? 'push' : 'fade')
    : 'fade'

  const named: HTMLElement[] = []
  const name = (el: HTMLElement | null | undefined, n: string) => { if (el) { el.style.viewTransitionName = n; named.push(el) } }

  html.classList.remove(...CLASSES)
  if (kind === 'fade') html.classList.add('nav-vt')
  if (kind === 'slide') html.classList.add('nav-vt', (m.dir || 0) > 0 ? 'nm-down' : 'nm-up')
  if (kind === 'push') html.classList.add('nav-vt', m.back ? 'nm-pop' : 'nm-push')
  if (kind === 'morph') {
    html.classList.add('nm-morph')
    if (m.back) name(page(), 'morph')
    else name(m.card?.el, 'morph')
  }

  const t = (document as VTDoc).startViewTransition!(() => {
    for (const el of named.splice(0)) el.style.viewTransitionName = ''
    run()
    if (kind === 'morph') {
      if (m.back) {
        const c = cardsOnPage()[m.returnTo as number]
        if (c) name(c, 'morph')
      } else {
        // The page grows out of the card one screen tall; below the fold it
        // simply is there when the move ends.
        html.classList.add('nm-clip')
        name(page(), 'morph')
      }
    }
  })
  t.finished.finally(() => {
    html.classList.remove(...CLASSES)
    for (const el of named.splice(0)) el.style.viewTransitionName = ''
  })
}
