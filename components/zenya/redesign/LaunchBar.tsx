'use client'

/**
 * The launch bar (2026-12-04), «السعر يسقط إلى صفر»: Starter's $14.99 is
 * struck and flips to $0, for life, for the first 50 subscribers.
 *
 * Anas picked this look (round 2, option ٤) and the «ب · انزلاق من الأعلى»
 * entrance (round 5): it opens down from the top when the page loads, folds
 * away once the visitor scrolls down, and comes back at the top.
 *
 * It renders nothing until /api/launch-offer says the offer is open, so the
 * bar disappears by itself when the 50 coupons are used or the coupon env
 * var is unset. Sits above <Header> inside a «ليل» root (.rd).
 */
import { useEffect, useRef, useState } from 'react'

const CSS = `
.lb,.lb *{box-sizing:border-box}
.lb{direction:rtl;font-family:var(--f-ui);position:relative;z-index:41;color:#F4EFE6;background:#16120D;border-bottom:1px solid rgba(226,83,42,.35);box-shadow:inset 0 -1px 0 rgba(226,83,42,.2),0 6px 30px -10px rgba(226,83,42,.35);padding:8px 16px;overflow:hidden;max-height:80px;
  animation:lbOpen .7s .25s cubic-bezier(.22,1,.36,1) both;
  transition:opacity .5s .15s ease-out,max-height .5s cubic-bezier(.22,1,.36,1),padding .5s}
@keyframes lbOpen{from{max-height:0;padding-block:0;opacity:0}to{max-height:80px;opacity:1}}
.lb.out{animation:none;opacity:0;max-height:0;padding-block:0;border-bottom-width:0;transition:opacity .35s ease-in,max-height .45s .1s cubic-bezier(.55,0,.2,1),padding .45s .1s}
.lb .lb-in{max-width:1180px;margin:0 auto;display:flex;align-items:center;justify-content:center;gap:18px;animation:lbText .5s .65s ease-out both}
@keyframes lbText{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.lb .lb-lbl{font-size:16px;color:#DAD1C4}
.lb .lb-px{position:relative;display:inline-grid;place-items:center;height:34px;min-width:110px}
.lb .lb-old,.lb .lb-new{grid-area:1/1;direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums;white-space:nowrap}
.lb .lb-old{font-size:20px;color:#A39A8D;position:relative;animation:lbOld 6s infinite}
.lb .lb-old::after{content:"";position:absolute;right:-4px;left:-4px;top:52%;height:2px;background:#E2532A;transform:scaleX(0);transform-origin:right;animation:lbStrike 6s infinite}
.lb .lb-new{font-size:28px;font-weight:800;color:#F07A52;animation:lbNew 6s infinite;text-shadow:0 0 18px rgba(226,83,42,.6)}
@keyframes lbStrike{0%,12%{transform:scaleX(0)}24%,100%{transform:scaleX(1)}}
@keyframes lbOld{0%,30%{opacity:1;transform:none}40%,100%{opacity:0;transform:translateY(14px) rotateX(80deg)}}
@keyframes lbNew{0%,36%{opacity:0;transform:translateY(-16px) rotateX(-80deg)}46%,92%{opacity:1;transform:none}100%{opacity:0}}
.lb .lb-life{font-size:16px;color:#F4EFE6}
.lb .lb-life b{color:#F07A52}
.lb .lb-cta{position:relative;overflow:hidden;flex:none;display:inline-flex;align-items:center;border-radius:999px;padding:7px 16px;font-weight:700;font-size:15px;white-space:nowrap;background:#E2532A;color:#16120D;text-decoration:none}
.lb .lb-cta::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);transform:translateX(-120%);animation:lbShine 3.2s 1.2s infinite}
@keyframes lbShine{0%{transform:translateX(-120%)}35%,100%{transform:translateX(120%)}}
.lb .lb-cta:focus-visible{outline:2px solid #F4EFE6;outline-offset:2px}
@media(max-width:640px){.lb{padding:7px 12px}.lb .lb-in{gap:10px;justify-content:space-between}.lb .lb-lbl{display:none}.lb .lb-px{min-width:76px;height:30px}.lb .lb-old{font-size:16px}.lb .lb-new{font-size:22px}.lb .lb-life{font-size:13.5px;line-height:1.25}.lb .lb-cta{font-size:13.5px;padding:6px 12px}}
@media (prefers-reduced-motion:reduce){.lb,.lb *,.lb *::after{animation:none!important;transition:none!important}.lb .lb-old{display:none}}
`

export default function LaunchBar() {
  const [open, setOpen] = useState(false)
  const [out, setOut] = useState(false)
  const outRef = useRef(false)

  useEffect(() => {
    let live = true
    fetch('/api/launch-offer')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.open) setOpen(true) })
      .catch(() => {})
    return () => { live = false }
  }, [])

  useEffect(() => {
    if (!open) return
    const onScroll = () => {
      const o = window.scrollY > 40
      if (o !== outRef.current) { outRef.current = o; setOut(o) }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [open])

  if (!open) return null
  return (
    <div className={'lb' + (out ? ' out' : '')} role="region" aria-label="عرض الإطلاق">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="lb-in">
        <span className="lb-lbl">الباقة الأساسية</span>
        <span className="lb-px" aria-label="بدل 14.99 دولار شهريًا: 0 دولار">
          <span className="lb-old" aria-hidden>$14.99</span>
          <span className="lb-new" aria-hidden>$0</span>
        </span>
        <span className="lb-life">مدى الحياة · <b>لأول ٥٠ مشتركًا</b></span>
        <a className="lb-cta" href="/checkout?plan=starter" tabIndex={out ? -1 : 0}>احجز مكانك</a>
      </div>
    </div>
  )
}
