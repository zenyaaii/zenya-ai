'use client'

/**
 * A pricing card (s11 Pricing). For Starter, while the launch offer is open,
 * it speaks the launch bar's language — Anas's pick «أ · بطاقة الأساسية»
 * (2026-12-03): a «عرض الإطلاق» badge, $14.99 struck and $0 «مدى الحياة»
 * springing in, «لأول ٥٠ مشتركًا فقط» under it, and «احجز مكانك». When the
 * offer is closed the card is exactly the old markup.
 *
 * The article's className never changes, so the page runtime's reveal class
 * («in») is not overwritten on re-render.
 */
import { Check } from 'lucide-react'
import { useLaunchOffer } from './useLaunchOffer'

type Plan = {
  id: string; name: string; amount: string; per: string; sub: string
  cta: string; href: string; foot: string; features: readonly string[]; badge?: string
}

const CSS = `
.lo-badge{background:#E2532A!important;color:#16120D!important}
.lo-amt{display:flex!important;align-items:baseline;gap:10px;direction:ltr;justify-content:flex-end;flex-wrap:wrap}
.lo-old{font-size:.5em;color:var(--mut);position:relative}
.lo-old::after{content:"";position:absolute;left:-3px;right:-3px;top:55%;height:2px;background:#E2532A;box-shadow:0 0 6px #E2532A;transform:scaleX(0);transform-origin:left;animation:loStrike .6s .5s cubic-bezier(.22,1,.36,1) forwards}
.lo-new{color:#F07A52;text-shadow:0 0 22px rgba(226,83,42,.55);display:inline-block;opacity:0;transform:translateY(-14px) scale(.7);animation:loNew .6s 1.1s cubic-bezier(.34,1.56,.64,1) forwards}
.lo-life{direction:rtl;font-size:.36em;color:var(--ink);font-weight:700;opacity:0;animation:loFade .5s 1.5s forwards}
.lo-note{margin:6px 0 0;font-size:15px;color:var(--acc-ink,#F07A52);font-weight:700;opacity:0;animation:loFade .5s 1.6s forwards}
@keyframes loStrike{to{transform:scaleX(1)}}
@keyframes loNew{to{opacity:1;transform:none}}
@keyframes loFade{to{opacity:1}}
@media (prefers-reduced-motion:reduce){.lo-old::after,.lo-new,.lo-life,.lo-note{animation:none;opacity:1;transform:none}}
`

export default function StarterCard({ p, i }: { p: Plan; i: number }) {
  const open = useLaunchOffer()
  const launch = open && p.id === 'starter'
  return (
    <article className={'s1-card glass' + (p.id === 'starter' ? ' hi' : '')} data-r style={{ ['--i' as string]: i }}>
      {launch ? <style dangerouslySetInnerHTML={{ __html: CSS }} /> : null}
      <p className="nm">
        <span>{p.name}</span>
        {launch
          ? <span className="badge lo-badge">عرض الإطلاق</span>
          : p.badge ? <span className="badge">{p.badge}</span> : null}
      </p>
      {launch ? (
        <>
          <p className="amt lo-amt" aria-label="بدل 14.99 دولار شهريًا: 0 دولار مدى الحياة">
            <span className="lo-old" aria-hidden>{p.amount}</span>
            <span className="lo-new" aria-hidden>$0</span>
            <span className="lo-life" aria-hidden>مدى الحياة</span>
          </p>
          <p className="lo-note">لأول ٥٠ مشتركًا فقط</p>
        </>
      ) : (
        <p className="amt"><span className="ltr">{p.amount}</span><small>{p.per}</small></p>
      )}
      <p className="sub">{p.sub}</p>
      <ul>{p.features.map((f) => <li key={f}><Check strokeWidth={2.4} />{f}</li>)}</ul>
      <a className="btn" href={p.href}>{launch ? 'احجز مكانك' : p.cta}</a>
      <p className="ft">{p.foot}</p>
    </article>
  )
}
