"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import { Alexandria, DM_Serif_Display, Readex_Pro } from 'next/font/google'
import type { BrandContent } from '@/utils/studio/brand'
import { digits, profileUrl } from '@/utils/studio/brand'

/**
 * «نبض» — the third look of the brand-story template (Anas, 2026-11-30:
 * «نطور على PRESS… نجعله قالب للمشاريع اللي ينفعها قالب العلامة التجارية»).
 *
 * Same data as «موسم» and «رفّ» (BrandContent, utils/studio/brand.ts), so the
 * editor, the build questions and the public renderer need nothing new except
 * a few optional fields (product category / extra photos / Latin name / link,
 * brand.since, highlight). Every section is drawn only when its data exists:
 * a brand with products only gets a hero, its products and a footer.
 *
 * There is no cart: Beynoun builds the brand's site, not its shop. Every
 * «اطلب» goes where the owner sells — WhatsApp with the product named, the
 * product's page in their store, a call, an email or Instagram.
 *
 * Motion is plain scroll maths (no animation library): a curved product
 * stream, marquees that speed up with the scroll, a category row that moves
 * sideways while its section is held, a held highlight whose points light up
 * one by one, a photo wall that breathes. The page scrolls natively: a
 * smooth-scroll library would take the wheel from the editor's own panels,
 * because the editor draws this view in the same page.
 */

const display = Alexandria({ subsets: ['arabic', 'latin'], weight: ['600', '800'], display: 'swap' })
const body = Readex_Pro({ subsets: ['arabic', 'latin'], weight: ['400', '500', '600'], display: 'swap' })
const latin = DM_Serif_Display({ subsets: ['latin'], weight: ['400'], display: 'swap' })

/** PRESS-like defaults; the owner's colours (colorOverrides) replace them. */
const BASE = { background: '#FAF8F3', surface: '#F1EDE3', text: '#0F1E17', muted: '#56625B', accent: '#17392B', primary: '#D4E46F', border: '#E3E1D8' }

type Page = { id: 'home' } | { id: 'products'; cat?: string } | { id: 'product'; i: number } | { id: 'story' } | { id: 'contact' } | { id: 'finder' }
function parse(h: string): Page {
  const m = h.replace(/^#\/?/, '').split('/').map((x) => decodeURIComponent(x))
  if (m[0] === 'products') return { id: 'products', cat: m[1] || undefined }
  if (m[0] === 'p' && /^\d+$/.test(m[1] || '')) return { id: 'product', i: +m[1] }
  if (m[0] === 'story' || m[0] === 'make') return { id: 'story' }
  if (m[0] === 'contact') return { id: 'contact' }
  if (m[0] === 'finder') return { id: 'finder' }
  return { id: 'home' }
}

/* colour maths: keep every text readable whatever colours the owner picks */
const hex = (c: string) => { const m = c.replace('#', '').match(/.{2}/g); return m && m.length >= 3 ? m.slice(0, 3).map((x) => parseInt(x, 16) / 255) : [0, 0, 0] }
const lum = (c: string) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const onColor = (bg: string, ink: string) => (contrast(bg, '#FFFFFF') >= contrast(bg, ink) ? '#FFFFFF' : ink)
const isHex = (c?: string) => !!c && /^#[0-9a-f]{6}$/i.test(c)
/** How much colour there is (HSL saturation, 0..1). */
const sat = (c: string) => { const v = hex(c), mx = Math.max(...v), mn = Math.min(...v), l = (mx + mn) / 2; return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1)) }
/** a → b by w (0..1), in plain RGB. */
const mix = (a: string, b: string, w: number) => '#' + hex(a).map((x, i) => Math.round((x * (1 - w) + hex(b)[i] * w) * 255).toString(16).padStart(2, '0')).join('')
/** «200.00 ر.س» → «200 ر.س». */
const money = (s?: string) => (s || '').replace(/(\d)[.,]00(?!\d)/g, '$1')

const priceNum = (p?: string) => { const m = (p || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : NaN }
/** The word after a number, the Arabic way: 1 منتج, 2 منتجان, 3–10 منتجات, 11+ منتجًا. */
const plural = (one: string, two: string, few: string, many: string) => (n: number) => (n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? few : many)
const pw = plural('منتج', 'منتجان', 'منتجات', 'منتجًا')
const cw = plural('قسم', 'قسمان', 'أقسام', 'قسمًا')
const words = (s: string) => s.split(/\s+/).filter(Boolean)

const NETS: { key: keyof BrandContent['links']; label: string }[] = [
  { key: 'instagram', label: 'إنستغرام' }, { key: 'tiktok', label: 'تيك توك' }, { key: 'facebook', label: 'فيسبوك' },
  { key: 'snapchat', label: 'سناب شات' }, { key: 'x', label: 'إكس' }, { key: 'youtube', label: 'يوتيوب' },
]

const CSS = `
.bp{background:var(--paper);color:var(--ink);font-family:var(--b);font-size:17px;line-height:1.8;direction:rtl;-webkit-font-smoothing:antialiased;min-height:100dvh;overflow-x:clip;padding-bottom:var(--tab,0px)}
.bp *{box-sizing:border-box}.bp img{display:block;max-width:100%}.bp a{color:inherit;text-decoration:none}.bp button{font:inherit;color:inherit}
.bp .w{max-width:1320px;margin:0 auto;padding-inline:20px}
.bp h1,.bp h2,.bp h3{font-family:var(--d);font-weight:800;line-height:1.2;margin:0;text-wrap:balance}
.bp .lat{font-family:var(--l);font-weight:400}
.bp .ey{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:600;letter-spacing:.03em;color:var(--p3)}
.bp .ey::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.bp [data-r]{opacity:0;transform:translateY(28px);transition:opacity .9s var(--e),transform .9s var(--e)}.bp [data-r].on{opacity:1;transform:none}
/* word rise: the clip box reaches above the dots and hamzas, so nothing is cut */
.bp .wd{display:inline-block;overflow:hidden;vertical-align:bottom;padding:.32em .04em .14em;margin:-.32em -.04em -.14em}
.bp .wd>span{display:inline-block;transform:translateY(118%);animation:bpw 1.05s var(--e) forwards}
@keyframes bpw{to{transform:none}}
.bp .btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 24px;border-radius:999px;background:var(--acc);color:var(--on-acc);font-weight:600;font-size:15.5px;border:0;cursor:pointer;transition:transform .4s var(--e),box-shadow .4s;white-space:nowrap}
.bp .btn:hover{transform:translateY(-3px);box-shadow:0 14px 30px -12px rgba(0,0,0,.4)}
.bp .btn.dk{background:var(--p);color:var(--on-p)}.bp .btn.ol{background:transparent;border:1.5px solid currentColor;color:inherit}
.bp .btn .ar{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--on-acc);color:var(--acc);font-size:14px}
.bp .btn.dk .ar{background:var(--acc);color:var(--on-acc)}
.bp a:focus-visible,.bp button:focus-visible,.bp input:focus-visible,.bp select:focus-visible{outline:3px solid var(--acc);outline-offset:3px}

.bp .hd{position:sticky;top:0;z-index:50;transition:background .4s,color .4s,box-shadow .4s,transform .45s var(--e);color:var(--on-p);margin-bottom:-70px}
.bp .hd.solid,.bp.lt .hd{background:color-mix(in srgb,var(--paper) 90%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:var(--ink);box-shadow:0 1px 0 var(--rule)}
.bp .hd.hide{transform:translateY(-100%)}
.bp .bar{height:70px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.bp .logo{font-family:var(--d);font-weight:800;font-size:24px;display:flex;align-items:center;gap:10px}.bp .logo img{height:42px;width:auto;max-width:150px;object-fit:contain;padding:5px 10px;border-radius:12px;background:var(--paper)}
.bp .nav{display:flex;gap:2px}.bp .nav a{font-size:15px;padding:8px 14px;border-radius:999px}.bp .nav a.cur{background:color-mix(in srgb,var(--acc) 38%,transparent)}
.bp .tabs{display:none}
@media(max-width:860px){
 .bp{--tab:calc(64px + env(safe-area-inset-bottom,0px))}
 .bp .nav,.bp .hd .btn{display:none}
 .bp .tabs{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;position:fixed;inset:auto 0 0;z-index:60;height:var(--tab);padding-bottom:env(safe-area-inset-bottom,0px);background:color-mix(in srgb,var(--paper) 94%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid var(--rule)}
 .bp .tab{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:11.5px;color:var(--soft)}
 .bp .tab svg{width:22px;height:22px}.bp .tab.cur{color:var(--ink);font-weight:600}
 .bp .tab.cur::before{content:"";position:absolute;top:0;width:28px;height:3px;border-radius:0 0 3px 3px;background:var(--p)}
 .bp .tab.go{color:var(--on-p);background:var(--p);margin:8px 6px;border-radius:16px;font-weight:600}
}

.bp .hero{background:var(--p);color:var(--on-p);padding:130px 0 56px;position:relative;overflow:hidden}
.bp .hero::before{content:"";position:absolute;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--acc) 24%,transparent),transparent 60%);top:-420px;right:-260px;pointer-events:none}
.bp .hero .top{display:grid;grid-template-columns:1.3fr 1fr;gap:40px;align-items:end;position:relative}
.bp .hero h1{font-size:clamp(44px,8vw,124px);line-height:1.12}
.bp .hero h1 em{font-style:normal;color:var(--hi)}
.bp .hero .ey{color:var(--hi)}
.bp .hero p{font-size:18.5px;opacity:.85;max-width:42ch;margin:0 0 24px}
.bp .hero .acts{display:flex;gap:10px;flex-wrap:wrap}
.bp .hero .meta{display:flex;gap:30px;margin-top:28px;font-size:14px;opacity:.8}
.bp .hero .meta b{display:block;font-family:var(--l);font-weight:400;font-size:34px;line-height:1.2}
.bp .stream{margin-top:56px;overflow:hidden;-webkit-mask:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);mask:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);padding:24px 0;direction:ltr}
.bp .stream>div{display:flex;gap:18px;width:max-content;will-change:transform}
.bp .cv{flex:none;width:clamp(140px,15vw,230px);aspect-ratio:3/4;border-radius:22px;overflow:hidden;background:#fff;box-shadow:0 30px 50px -20px rgba(0,0,0,.5);color:var(--ink);position:relative;direction:rtl}
.bp .cv img{width:100%;height:100%;object-fit:cover}
.bp .cv span{position:absolute;inset:auto 10px 10px;background:rgba(255,255,255,.92);border-radius:12px;padding:5px 10px;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bp .hphoto{margin-top:48px;border-radius:30px;overflow:hidden;height:min(60vh,560px)}.bp .hphoto img{width:100%;height:100%;object-fit:cover}
@media(max-width:860px){.bp .hero{padding:100px 0 40px}.bp .hero .top{grid-template-columns:1fr;gap:16px}.bp .hero .meta{gap:22px;margin-top:20px}.bp .stream{margin-top:32px}}

.bp .band{background:var(--acc);color:var(--on-acc);overflow:hidden;white-space:nowrap;padding:16px 0;border-block:2px solid var(--ink);direction:ltr}
.bp .band>div{display:inline-flex;gap:40px;font-family:var(--d);font-weight:600;font-size:clamp(22px,3vw,38px);will-change:transform}
.bp .band span{display:inline-flex;align-items:center;gap:40px}.bp .band span::after{content:"✳";font-size:.6em}

.bp .sec{padding-block:120px}
.bp .sh{display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap;margin-bottom:38px}
.bp .sh h2{font-size:clamp(34px,5vw,72px)}.bp .sh p{color:var(--soft);max-width:40ch;margin:0}
@media(max-width:860px){.bp .sec{padding-block:76px}.bp .sh{margin-bottom:24px}}

/* categories: held while the row moves sideways (desktop); swipe on a phone */
.bp .hz{position:relative}
.bp .hz .stick{position:sticky;top:0;height:100vh;overflow:hidden;display:flex;flex-direction:column;justify-content:center}
.bp .hz .trk{display:flex;gap:18px;width:max-content;padding-inline:20px;will-change:transform}
.bp .hc{flex:none;width:min(30vw,400px);height:min(58vh,540px);border-radius:30px;overflow:hidden;position:relative;color:#fff;background:var(--p)}
.bp .hc img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform 1.2s var(--e)}.bp .hc:hover img{transform:scale(1.06)}
.bp .hc::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 45%,color-mix(in srgb,var(--p) 90%,transparent))}
.bp .hc .tx{position:absolute;inset:auto 24px 22px;z-index:1}.bp .hc .n{font-size:14px;opacity:.85}
.bp .hc h3{font-size:clamp(26px,2.6vw,40px)}
.bp .hc .go{position:absolute;top:20px;left:20px;z-index:1;width:48px;height:48px;border-radius:50%;background:var(--acc);color:var(--on-acc);display:grid;place-items:center;transform:rotate(45deg);transition:transform .5s var(--e)}.bp .hc:hover .go{transform:none}
.bp .hz.few .stick{position:static;height:auto;padding-block:110px 40px}.bp .hz.few .trk{width:auto;display:grid;grid-template-columns:repeat(var(--n),1fr);transform:none!important}.bp .hz.few .hc{width:auto}.bp .hz.few .hz-end{display:none}
.bp .hz-end{flex:none;width:min(28vw,360px);display:grid;place-content:center;gap:14px;text-align:center}
.bp .hz-end b{font-family:var(--l);font-weight:400;font-size:clamp(70px,8vw,120px);line-height:1;color:var(--p3)}
@media(max-width:860px){.bp .hz{height:auto!important}.bp .hz .stick{position:static;height:auto;padding-top:76px}.bp .hz .trk{width:auto;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding-bottom:6px;transform:none!important}.bp .hz .trk::-webkit-scrollbar{display:none}.bp .hc{width:76vw;height:auto;aspect-ratio:4/5;scroll-snap-align:center}.bp .hz-end{display:none}.bp .hz.few .trk{display:flex}.bp .hz.few .hc{width:76vw}.bp .hz.few .stick{padding-block:76px 0}}

/* highlight: held while its points light up */
.bp .hl{background:var(--cream);position:relative}
.bp .hl .stick{position:sticky;top:0;min-height:100vh;display:flex;align-items:center}
.bp .hl .cols{display:grid;grid-template-columns:1fr 1fr;gap:70px;align-items:center;width:100%;padding-block:90px}
.bp .hl .pic{border-radius:36px;overflow:hidden;background:#fff;aspect-ratio:1}.bp .hl .pic img{width:100%;height:100%;object-fit:cover;transition:transform .2s linear}
.bp .hl h2{font-size:clamp(34px,4.4vw,62px)}
.bp .hl ol{list-style:none;padding:0;margin:24px 0;counter-reset:f}
.bp .hl li{counter-increment:f;display:flex;gap:14px;align-items:center;padding:12px 0;border-bottom:1px solid var(--rule);font-size:18px;opacity:.32;transition:opacity .5s,transform .5s var(--e)}
.bp .hl li::before{content:counter(f,decimal-leading-zero);font-family:var(--l);font-size:15px;color:var(--p3)}
.bp .hl li.on{opacity:1;transform:translateX(-6px)}
.bp .hl .prog{height:4px;border-radius:2px;background:var(--rule);overflow:hidden;margin-bottom:24px}.bp .hl .prog i{display:block;height:100%;background:var(--p);transform-origin:right;transform:scaleX(0)}
.bp .hl .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:24px}
.bp .hl .stats div{background:#fff;border-radius:18px;padding:14px 16px}
.bp .hl .stats b{display:block;font-family:var(--l);font-weight:400;font-size:clamp(30px,3vw,44px);line-height:1.1;color:var(--p2)}
.bp .hl .stats span{font-size:13px;color:var(--soft);line-height:1.4;display:block;margin-top:6px}
@media(max-width:860px){.bp .hl{height:auto!important}.bp .hl .stick{position:static;min-height:0}.bp .hl .cols{grid-template-columns:1fr;gap:26px;padding-block:76px}.bp .hl li{opacity:1}.bp .hl .prog{display:none}}

.bp .ft-box{border-radius:36px;background:var(--p);color:var(--on-p);padding:clamp(32px,6vw,80px);display:grid;grid-template-columns:1.3fr 1fr;gap:30px;align-items:center}
.bp .ft-box h2{font-size:clamp(32px,4.4vw,62px)}.bp .ft-box p{opacity:.82;margin:12px 0 22px;max-width:44ch}
.bp .ft-box .dots{display:flex;flex-wrap:wrap;gap:8px}.bp .ft-box .dots span{border:1.5px solid color-mix(in srgb,var(--on-p) 35%,transparent);border-radius:999px;padding:8px 16px;font-size:15px}
@media(max-width:860px){.bp .ft-box{grid-template-columns:1fr}}

.bp .wall{position:relative;padding-block:40px 110px}
.bp .wall .ttl{font-size:clamp(34px,5vw,72px);margin:0 0 34px}
.bp .wall .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.bp .wt{border-radius:24px;overflow:hidden;aspect-ratio:4/5;will-change:transform}.bp .wt:nth-child(4n+2),.bp .wt:nth-child(4n+4){margin-top:90px}.bp .wt img{width:100%;height:100%;object-fit:cover}
@media(max-width:760px){.bp .wall .g4{grid-template-columns:1fr 1fr;gap:12px}.bp .wt:nth-child(4n+2),.bp .wt:nth-child(4n+4){margin-top:0}.bp .wt:nth-child(even){margin-top:50px}}

.bp .bento{display:grid;grid-template-columns:repeat(6,1fr);grid-auto-rows:minmax(200px,auto);gap:14px}
.bp .bx{border-radius:30px;padding:30px;min-width:0;grid-column:span 2;background:var(--cream)}
.bp .bx h3{font-size:clamp(22px,2.2vw,32px)}.bp .bx p{margin:10px 0 0;font-size:16px;max-width:42ch}
.bp .bx .no{font-family:var(--l);font-size:44px;line-height:1;color:var(--p3);margin-bottom:18px}
.bp .bx:nth-child(4n+1){grid-column:span 4;background:var(--p);color:var(--on-p)}.bp .bx:nth-child(4n+1) .no{color:var(--hi)}
.bp .bx:nth-child(4n+2){background:var(--acc);color:var(--on-acc)}.bp .bx:nth-child(4n+2) .no{color:inherit;opacity:.6}
.bp .bx:nth-child(4n){grid-column:span 4}
.bp .bento.n1 .bx{grid-column:1/-1}.bp .bento.n2 .bx{grid-column:span 3}.bp .bento.n3 .bx{grid-column:span 2}
@media(max-width:860px){.bp .bento{grid-template-columns:1fr;grid-auto-rows:auto}.bp .bento .bx{grid-column:auto!important}}

.bp .rb{margin-bottom:60px}.bp .rb .hd2{display:flex;justify-content:space-between;align-items:end;gap:20px;margin-bottom:20px}
.bp .rb h3{font-size:clamp(26px,3.2vw,44px)}.bp .rb .hd2 a{font-weight:600;border-bottom:2px solid var(--acc);white-space:nowrap}
.bp .rail{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:4px 20px 10px;margin-inline:-20px;scroll-padding-inline:20px}
.bp .rail::-webkit-scrollbar{display:none}.bp .rail .pc{flex:0 0 min(60vw,260px);scroll-snap-align:start}
.bp .pc{display:block;min-width:0}
.bp .pc .ph{aspect-ratio:1;border-radius:22px;overflow:hidden;position:relative;background:#fff;border:1px solid var(--rule)}
.bp .pc .ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:opacity .6s,transform 1s var(--e)}
.bp .pc .ph img.fit,.bp .gal img.fit,.bp .hl .pic img.fit{object-fit:contain;padding:7%;background:#fff}
.bp .pc .ph img+img{opacity:0}.bp .pc:hover .ph img:first-child{transform:scale(1.05)}.bp .pc:hover .ph img+img{opacity:1}
.bp .pc .mono{position:absolute;inset:0;display:grid;place-items:center;padding:14%;text-align:center;background:linear-gradient(150deg,var(--cream),color-mix(in srgb,var(--acc) 35%,var(--cream)));font-family:var(--d);font-weight:800;font-size:clamp(17px,2vw,24px);line-height:1.35;color:var(--p)}.bp .pc .mono span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;opacity:.55}.bp .pc .ph .mono img{position:static;width:46%;height:auto;max-height:46%;object-fit:contain;opacity:.5;mix-blend-mode:multiply;transform:none!important}
.bp .pc .k{font-size:12.5px;font-weight:600;color:var(--p3);margin-top:12px}
.bp .pc h4{font-family:var(--d);font-weight:600;font-size:17px;line-height:1.4;margin:2px 0 0}
.bp .pc .la{font-family:var(--l);font-size:14px;color:var(--soft);direction:ltr;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bp .pc .pr{font-weight:600;margin-top:4px}

.bp .revs .row{overflow:hidden;margin:10px 0;direction:ltr}.bp .revs .row>div{display:inline-flex;gap:16px;will-change:transform}
.bp .rc{flex:none;width:min(80vw,420px);background:#fff;border:1px solid var(--rule);border-radius:24px;padding:24px;direction:rtl}
.bp .rc p{margin:0 0 14px;font-size:16px}.bp .rc .who{display:flex;align-items:center;gap:10px;font-weight:600;font-size:14.5px}
.bp .rc .av{width:36px;height:36px;border-radius:50%;background:var(--acc);color:var(--on-acc);display:grid;place-items:center}
.bp .rc small{font-weight:400;color:var(--soft);margin-inline-start:auto}

.bp .story{background:var(--p);color:var(--on-p);padding-block:120px}
.bp .story h2{font-size:clamp(34px,5vw,72px);max-width:16ch}.bp .story .ey{color:var(--hi)}
.bp .tl{position:relative;margin-top:60px;display:grid;grid-template-columns:repeat(var(--n,3),1fr);gap:30px}
.bp .tl .line{position:absolute;top:13px;right:0;left:0;height:2px;background:color-mix(in srgb,var(--hi) 22%,transparent)}
.bp .tl .line i{position:absolute;inset:0;background:var(--hi);transform-origin:right;transform:scaleX(0)}
.bp .tl .st{position:relative;padding-top:48px}
.bp .tl .st::before{content:"";position:absolute;top:4px;right:0;width:20px;height:20px;border-radius:50%;background:var(--p);border:3px solid var(--hi)}
.bp .tl .yr{font-family:var(--l);font-size:clamp(40px,4.6vw,64px);line-height:1.1;color:var(--hi)}.bp .tl p{margin:8px 0 0;opacity:.85}
.bp .story .paras{columns:2;column-gap:50px;margin-top:36px;font-size:18px;opacity:.9}.bp .story .paras p{margin:0 0 18px;break-inside:avoid}
.bp .story blockquote{margin:70px 0 0;font-family:var(--d);font-weight:600;font-size:clamp(24px,3.4vw,48px);line-height:1.4;max-width:24ch}
@media(max-width:860px){.bp .story{padding-block:76px}.bp .tl{grid-template-columns:1fr;gap:6px}.bp .tl .line{display:none}.bp .story .paras{columns:1}}

.bp .ben .cols{display:grid;grid-template-columns:1fr 1.25fr;gap:70px;align-items:start}
.bp .ben h2{font-size:clamp(34px,4.8vw,66px);position:sticky;top:110px}
.bp .ben ul{margin:0;padding:0;list-style:none}.bp .ben li{display:grid;grid-template-columns:90px 1fr;gap:18px;padding:26px 0;border-bottom:1px solid var(--rule)}
.bp .ben li b{font-family:var(--l);font-weight:400;font-size:44px;line-height:1;color:var(--p3)}.bp .ben li h3{font-size:22px}.bp .ben li p{margin:6px 0 0;color:var(--soft)}
@media(max-width:860px){.bp .ben .cols{grid-template-columns:1fr;gap:14px}.bp .ben h2{position:static}.bp .ben li{grid-template-columns:64px 1fr}}

.bp .press{text-align:center;padding-block:20px 90px}
.bp .press .row{display:flex;justify-content:center;align-items:center;gap:clamp(24px,6vw,80px);flex-wrap:wrap;margin-top:22px}
.bp .press a{font-family:var(--l);font-size:clamp(24px,3vw,36px);opacity:.7}.bp .press a:hover{opacity:1}

.bp .cta{border-radius:40px;background:var(--acc);color:var(--on-acc);overflow:hidden;margin-bottom:120px}
.bp .cta .in{display:grid;grid-template-columns:1.4fr 1fr;gap:30px;align-items:center;padding:clamp(34px,7vw,90px)}
.bp .cta h2{font-size:clamp(34px,5vw,70px)}.bp .cta p{margin:12px 0 0;max-width:44ch}
.bp .cta .tk{background:var(--p);color:var(--hi);overflow:hidden;white-space:nowrap;padding:14px 0;direction:ltr}.bp .cta .tk>div{display:inline-flex;gap:40px;font-family:var(--d);font-weight:600;font-size:19px;will-change:transform}
@media(max-width:860px){.bp .cta{margin-bottom:76px}.bp .cta .in{grid-template-columns:1fr}}

.bp .ph-h{background:var(--p);color:var(--on-p);padding-block:140px 52px}
.bp .ph-h h1{font-size:clamp(44px,8.4vw,120px);line-height:1.15}.bp .ph-h p{opacity:.82;font-size:18px;max-width:52ch}.bp .ph-h .ey{color:var(--hi)}
@media(max-width:860px){.bp .ph-h{padding-block:104px 32px}}
.bp .tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:40;background:color-mix(in srgb,var(--paper) 96%,transparent);backdrop-filter:blur(8px);padding-block:12px;border-bottom:1px solid var(--rule)}
.bp .chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;max-width:100%}.bp .chips::-webkit-scrollbar{display:none}
.bp .chips button{flex:none;min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--rule);background:#fff;cursor:pointer;font-size:15px}
.bp .chips button[aria-pressed=true]{background:var(--p);color:var(--on-p);border-color:var(--p)}.bp .chips small{opacity:.6;margin-inline-start:6px}
.bp .srch{display:flex;gap:8px}.bp .srch input,.bp .srch select{font:inherit;font-size:16px;min-height:44px;border-radius:999px;border:1px solid var(--rule);background:#fff;padding:0 16px;color:var(--ink)}
.bp .srch input{width:220px}
.bp .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:32px 18px;padding-block:30px 110px}
.bp .empty{grid-column:1/-1;text-align:center;color:var(--soft);padding:60px 0}
@media(max-width:760px){.bp .grid{grid-template-columns:1fr 1fr;gap:24px 12px}.bp .srch{width:100%}.bp .srch input{flex:1;width:auto;min-width:0}}

.bp .pd{padding-block:100px 60px}.bp .crumb{font-size:14px;color:var(--soft);margin-bottom:18px}
.bp .pd .cols{display:grid;grid-template-columns:1.1fr 1fr;gap:56px;align-items:start}
.bp .gal{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:30px}.bp .gal::-webkit-scrollbar{display:none}
.bp .gal img{flex:0 0 100%;aspect-ratio:1;object-fit:cover;scroll-snap-align:start;border-radius:30px;background:#fff;border:1px solid var(--rule)}
.bp .gdots{display:flex;gap:6px;justify-content:center;margin-top:10px}.bp .gdots button{width:44px;height:44px;border:0;background:none;cursor:pointer;display:grid;place-items:center;padding:0}
.bp .gdots button::before{content:"";width:8px;height:8px;border-radius:4px;background:var(--rule);transition:width .4s var(--e),background .4s}.bp .gdots button[aria-current=true]::before{width:24px;background:var(--p)}
.bp .pd .info{position:sticky;top:96px}
.bp .pd h1{font-size:clamp(30px,3.8vw,52px)}.bp .pd .la{font-family:var(--l);font-size:20px;color:var(--soft);direction:ltr;text-align:right;margin-top:6px}
.bp .pd .price{font-family:var(--l);font-size:40px;margin:16px 0 4px;color:var(--p2)}
.bp .pd .size{display:inline-block;background:var(--cream);border-radius:999px;padding:6px 14px;font-size:14.5px;margin-top:10px}
.bp .pd .desc{font-size:17.5px;margin:14px 0}
.bp .pd .acts{display:flex;gap:10px;flex-wrap:wrap;margin:22px 0}
.bp .pd .note{font-size:14px;color:var(--soft)}
.bp .buybar{display:none}
@media(max-width:860px){.bp .pd{padding-block:84px 40px}.bp .pd .cols{grid-template-columns:1fr;gap:18px}.bp .pd .info{position:static}.bp .gal{margin-inline:-20px;border-radius:0;padding-inline:20px;scroll-padding-inline:20px}.bp .gal img{flex-basis:88%;border-radius:24px}
 .bp .pd .acts .main{display:none}
 .bp .buybar{display:flex;gap:10px;align-items:center;position:fixed;inset:auto 0 var(--tab);z-index:55;padding:10px 16px;background:color-mix(in srgb,var(--paper) 94%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-top:1px solid var(--rule)}
 .bp .buybar .pp{font-family:var(--l);font-size:22px;flex:none}.bp .buybar .btn{flex:1;min-height:50px}
 .bp.withbar{padding-bottom:calc(var(--tab) + 74px)}}

.bp .fd{max-width:860px;margin:0 auto;padding:110px 20px 120px}
.bp .fd .stp{font-family:var(--l);color:var(--p3);font-size:18px}.bp .fd h2{font-size:clamp(28px,4.2vw,52px);margin:8px 0 22px}
.bp .fd .op{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.bp .fd .op button{min-height:72px;border-radius:22px;border:1.5px solid var(--rule);background:#fff;cursor:pointer;font-size:17px;font-weight:600;padding:14px 18px;text-align:right;display:flex;flex-direction:column;gap:2px;transition:transform .35s var(--e),border-color .3s}
.bp .fd .op button small{font-weight:400;color:var(--soft);font-size:13.5px}.bp .fd .op button:hover{transform:translateY(-3px);border-color:var(--p)}
.bp .fd .bars{display:flex;gap:6px;margin-bottom:28px}.bp .fd .bars i{flex:1;height:4px;border-radius:2px;background:var(--rule)}.bp .fd .bars i.on{background:var(--p)}
.bp .fd .res{display:grid;grid-template-columns:repeat(3,1fr);gap:24px 16px}
.bp .fd .back{background:none;border:0;cursor:pointer;color:var(--soft);min-height:44px;padding:0;margin-top:18px;text-decoration:underline}
@media(max-width:760px){.bp .fd{padding-top:90px}.bp .fd .res{grid-template-columns:1fr 1fr}}

.bp .st-b{display:grid;grid-template-columns:1fr 1.4fr;gap:70px;padding-block:100px}
.bp .st-b .yr{font-family:var(--l);font-size:clamp(80px,13vw,190px);line-height:1;color:var(--p3);position:sticky;top:110px}
.bp .st-b p{font-size:19px;margin:0 0 20px}.bp .st-b .q{font-family:var(--d);font-size:clamp(22px,2.8vw,34px);font-weight:600;line-height:1.5;margin:26px 0;color:var(--p2)}
.bp .st-photo{border-radius:36px;overflow:hidden;height:min(62vh,600px);margin-top:50px}.bp .st-photo img{width:100%;height:100%;object-fit:cover}
.bp .steps{display:grid;gap:14px;counter-reset:s}.bp .stp2{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center;background:var(--cream);border-radius:30px;padding:24px;counter-increment:s}
.bp .stp2 img{border-radius:22px;aspect-ratio:4/3;object-fit:cover;width:100%}.bp .stp2 h3::before{content:counter(s,decimal-leading-zero) "  ";font-family:var(--l);color:var(--p3)}
.bp .stp2.np{grid-template-columns:1fr}
.bp .team{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:18px}.bp .team img{border-radius:24px;aspect-ratio:1;object-fit:cover;width:100%}.bp .team h3{font-size:19px;margin-top:10px}
@media(max-width:860px){.bp .st-b{grid-template-columns:1fr;gap:14px;padding-block:60px}.bp .st-b .yr{position:static}.bp .stp2{grid-template-columns:1fr;gap:16px}}
.bp .ct{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding-block:50px 120px}
.bp .ct>*{background:#fff;border:1px solid var(--rule);border-radius:26px;padding:28px;transition:transform .5s var(--e),background .4s}
.bp .ct a:hover{transform:translateY(-6px);background:var(--acc);color:var(--on-acc)}.bp .ct h3{font-size:22px;margin-bottom:6px}.bp .ct p{margin:0;color:var(--soft)}.bp .ct a:hover p{color:inherit}
.bp .ct bdi{direction:ltr}
@media(max-width:860px){.bp .ct{grid-template-columns:1fr}}

.bp .foot{background:var(--ink);color:var(--paper);padding-top:90px;overflow:hidden}
.bp .foot .cols{display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:30px;font-size:15px}
.bp .foot h4{font-size:14px;margin:0 0 12px;font-weight:600}.bp .foot a{display:block;margin:5px 0;opacity:.75}.bp .foot a:hover{opacity:1;color:var(--hi)}
.bp .foot .mark{margin-top:50px;text-align:center;font-family:var(--d);font-weight:800;font-size:clamp(80px,20vw,300px);line-height:1.3;color:var(--hi);-webkit-mask:linear-gradient(180deg,#000 30%,transparent 95%);mask:linear-gradient(180deg,#000 30%,transparent 95%);white-space:nowrap;overflow:hidden}
.bp .foot .fine{display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:13px;opacity:.55;border-top:1px solid rgba(255,255,255,.12);padding:18px 0 26px;position:relative}
@media(max-width:860px){.bp .foot .cols{grid-template-columns:1fr 1fr}.bp .foot .cols>div:first-child{grid-column:1/-1}}
@media(prefers-reduced-motion:reduce){.bp *{animation:none!important;transition:none!important}.bp [data-r]{opacity:1;transform:none}.bp .wd>span{transform:none}}
`

const IC: Record<string, string> = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  find: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  book: '<path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h6"/>',
  chat: '<path d="M4 18V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8z"/>',
}
const Ic = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden dangerouslySetInnerHTML={{ __html: IC[n] }} />
/** A picture that is not square (a tall bottle, a wide banner) is shown whole on white, never cut. */
const fit = (e: React.SyntheticEvent<HTMLImageElement>) => { const i = e.currentTarget; if (i.naturalHeight && Math.abs(i.naturalWidth / i.naturalHeight - 1) > 0.12) i.classList.add('fit') }
const Words = ({ t, delay = 0 }: { t: string; delay?: number }) => <>{words(t).map((w, i) => <span key={i}><span className="wd"><span style={{ animationDelay: `${delay + i * 0.08}s` }}>{w}</span></span>{' '}</span>)}</>

export default function BrandPulseView({ content: c, colorOverrides, className }: { content: BrandContent; colorOverrides?: Record<string, string>; className?: string }) {
  const k = { ...BASE, ...(colorOverrides || {}) }
  const ink = isHex(k.text) ? k.text : BASE.text
  // The hero is the brand colour, deepened until white words and a light accent both stand out on it.
  let p = isHex(k.accent) ? k.accent : BASE.accent
  for (let i = 0; i < 10 && contrast(p, '#FFFFFF') < 6.5; i++) p = mix(p, ink, 0.16)
  // The second colour lights buttons and the bright word on the hero; most brands give two close shades
  // (two browns), so when it does not stand out on the hero a pale tint of it does.
  let acc = isHex(k.primary) ? k.primary : BASE.primary
  // A tint of a dull colour (brown, grey) turns grey, so the tint comes from the livelier of the two colours,
  // and a warm cream stands in when neither has colour enough.
  if (contrast(acc, p) < 4.5) {
    const base = [acc, p].sort((x, y) => sat(y) - sat(x))[0]
    acc = sat(base) < 0.35 ? '#F4E3B5' : [0.55, 0.68, 0.8].map((w) => mix(base, '#FFF3D6', w)).find((x) => contrast(x, p) >= 4.5) || '#F4E3B5'
  }
  const hi = acc
  const vars = {
    '--paper': k.background, '--cream': k.surface, '--ink': ink, '--soft': k.muted, '--rule': k.border,
    '--p': p, '--p2': `color-mix(in srgb, ${p} 80%, ${ink})`, '--p3': `color-mix(in srgb, ${p} 75%, #888)`, '--acc': acc, '--hi': hi,
    '--on-p': onColor(p, ink), '--on-acc': onColor(acc, ink),
    '--d': `${display.style.fontFamily}, sans-serif`, '--b': `${body.style.fontFamily}, system-ui, sans-serif`, '--l': `${latin.style.fontFamily}, serif`,
    '--e': 'cubic-bezier(.2,.75,.1,1)',
  } as React.CSSProperties

  const [page, setPage] = useState<Page>({ id: 'home' })
  const root = useRef<HTMLDivElement>(null)
  const hdr = useRef<HTMLElement>(null)

  useEffect(() => {
    const on = () => { setPage(parse(window.location.hash)); window.scrollTo({ top: 0 }) }
    on()
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  /* ---------- data ---------- */
  const P = c.products.items
  const cats = useMemo(() => {
    const m = new Map<string, number[]>()
    P.forEach((x, i) => { const k2 = x.category?.trim(); if (k2) m.set(k2, [...(m.get(k2) || []), i]) })
    return [...m.entries()].map(([name, ids]) => ({ name, ids }))
  }, [P])
  const pics = (x: BrandContent['products']['items'][number]) => [x.photo, ...(x.photos || [])].filter((u): u is string => !!u)
  const withPic = P.map((x, i) => ({ x, i })).filter(({ x }) => pics(x).length)
  const prices = P.map((x) => priceNum(x.price)).filter((n) => !isNaN(n))
  const canFind = P.length >= 6 && (cats.length >= 2 || prices.length >= 6)
  const story = c.story
  const hl = c.highlight && P[c.highlight.product] ? { ...c.highlight, item: P[c.highlight.product] } : null
  const since = c.brand.since || c.timeline.items[0]?.year

  const wa = digits(c.contact.whatsapp)
  const tel = digits(c.contact.phone)
  const social = NETS.map((n) => ({ ...n, href: profileUrl(n.key, c.links[n.key]) })).filter((n) => n.href)
  /** Where «اطلب» goes. Never a cart: the brand sells where it already sells. */
  const order = (name?: string, link?: string) => {
    const msg = name ? `مرحبًا، أريد أن أطلب: ${name}` : 'مرحبًا'
    if (c.buy === 'store' && (link || c.links.store)) return { href: profileUrl('website', link || c.links.store)!, label: name ? 'اطلبه من المتجر' : 'تسوّق من المتجر' }
    if (c.buy === 'whatsapp' && wa) return { href: `https://wa.me/${wa.replace('+', '')}?text=${encodeURIComponent(msg)}`, label: name ? 'اطلبه على واتساب' : 'اطلب على واتساب' }
    if (c.buy === 'call' && tel) return { href: `tel:${tel}`, label: name ? 'اطلبه بالهاتف' : 'اتصل بنا' }
    if (c.buy === 'email' && c.contact.email) return { href: `mailto:${c.contact.email}?subject=${encodeURIComponent(msg)}`, label: name ? 'اطلبه بالبريد' : 'راسلنا' }
    if (c.buy === 'instagram' && c.links.instagram) return { href: profileUrl('instagram', c.links.instagram)!, label: name ? 'اطلبه على إنستغرام' : 'راسلنا على إنستغرام' }
    if (link) return { href: profileUrl('website', link)!, label: 'اطلبه من المتجر' }
    if (wa) return { href: `https://wa.me/${wa.replace('+', '')}?text=${encodeURIComponent(msg)}`, label: name ? 'اطلبه على واتساب' : 'اطلب على واتساب' }
    if (c.links.store) return { href: profileUrl('website', c.links.store)!, label: name ? 'اطلبه من المتجر' : 'تسوّق من المتجر' }
    if (tel) return { href: `tel:${tel}`, label: 'اتصل بنا' }
    const ig = profileUrl('instagram', c.links.instagram)
    if (ig) return { href: ig, label: 'راسلنا على إنستغرام' }
    if (c.contact.email) return { href: `mailto:${c.contact.email}`, label: 'راسلنا' }
    return null
  }
  const main = order()
  const ext = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener' } : {})

  const has = {
    story: story.paragraphs.length > 0 || !!story.quote || c.timeline.items.length > 0 || c.steps.items.length > 0 || c.team.items.length > 0,
    contact: !!(tel || wa || c.contact.email || c.contact.address || social.length || c.links.store),
  }
  const nav = [
    { id: 'home', label: 'الرئيسية', href: '#/', ic: 'home' },
    P.length > 0 && { id: 'products', label: c.products.heading || 'منتجاتنا', href: '#/products', ic: 'grid' },
    canFind && { id: 'finder', label: 'ساعدني أختار', short: 'اختر لي', href: '#/finder', ic: 'find' },
    has.story && { id: 'story', label: 'قصتنا', href: '#/story', ic: 'book' },
    has.contact && { id: 'contact', label: 'تواصل', href: '#/contact', ic: 'chat' },
  ].filter(Boolean) as { id: string; label: string; short?: string; href: string; ic: string }[]
  const cur = page.id === 'product' ? 'products' : page.id
  const light = page.id === 'product' || page.id === 'finder'

  /* ---------- motion ---------- */
  useEffect(() => {
    const el = root.current
    if (!el) return
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const reveal = el.querySelectorAll('[data-r]')
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('on'); io?.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px' }) : null
    reveal.forEach((e) => (io ? io.observe(e) : e.classList.add('on')))
    // counters
    const cio = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; cio?.unobserve(e.target)
      const t = e.target as HTMLElement; const raw = t.dataset.n || ''; const m = raw.match(/^(\D*)([\d.,]+)(.*)$/)
      if (!m || rm) { t.textContent = raw; return }
      const to = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, t0 = performance.now()
      const step = (now: number) => { const q = Math.min(1, (now - t0) / 1300), v = to * (1 - (1 - q) ** 3); t.textContent = m[1] + v.toFixed(dec) + m[3]; if (q < 1) requestAnimationFrame(step) }
      requestAnimationFrame(step)
    }), { threshold: 0.5 }) : null
    el.querySelectorAll<HTMLElement>('[data-n]').forEach((e) => (cio ? cio.observe(e) : (e.textContent = e.dataset.n || '')))

    // marquees and streams: the track is doubled once, then slides
    const loops = [...el.querySelectorAll<HTMLElement>('[data-loop]')].map((row) => {
      const tr = row.firstElementChild as HTMLElement
      return { row, tr, dir: +(row.dataset.loop || 1), x: 0, curve: row.hasAttribute('data-curve') }
    })
    const hz = el.querySelector<HTMLElement>('.hz'); const hzT = hz?.querySelector<HTMLElement>('.trk')
    const hlEl = el.querySelector<HTMLElement>('.hl'); const hlLis = hlEl ? [...hlEl.querySelectorAll('li')] : []
    const tl = el.querySelector<HTMLElement>('.tl .line i')
    const tiles = [...el.querySelectorAll<HTMLElement>('.wt')]
    const desk = () => window.innerWidth > 860
    const size = () => {
      if (hz && hzT) hz.style.height = desk() && !hz.classList.contains('few') ? `${hzT.scrollWidth - window.innerWidth + window.innerHeight + 80}px` : ''
      if (hlEl) hlEl.style.height = desk() && hlLis.length ? `${100 + hlLis.length * 45}vh` : ''
    }
    size(); window.addEventListener('resize', size)
    let lastY = window.scrollY, vel = 0, raf = 0
    const tick = () => {
      const y = window.scrollY; vel = vel * 0.86 + (y - lastY) * 0.14
      const h = hdr.current; if (h) { h.classList.toggle('solid', y > 30); h.classList.toggle('hide', y > lastY + 1 && y > 300) }
      lastY = y
      const vh = window.innerHeight
      if (!rm) {
        loops.forEach((l) => {
          if (!l.tr) return
          const w = l.tr.scrollWidth / 2; l.x += l.dir * (0.5 + Math.min(Math.abs(vel), 60) * 0.25); if (l.x > w) l.x -= w; if (l.x < 0) l.x += w
          l.tr.style.transform = `translate3d(${-l.x}px,0,0)`
          if (l.curve) { const cx = window.innerWidth / 2; [...l.tr.children].forEach((ch) => { const r = ch.getBoundingClientRect(); const d = Math.max(-1.4, Math.min(1.4, (r.left + r.width / 2 - cx) / cx)); (ch as HTMLElement).style.transform = `perspective(900px) rotateY(${d * 28}deg) translateZ(${Math.abs(d) * 60}px)`; (ch as HTMLElement).style.opacity = String(1 - Math.max(0, Math.abs(d) - 0.9) * 1.6) }) }
        })
        if (hz && hzT && desk() && !hz.classList.contains('few')) { const r = hz.getBoundingClientRect(); const dist = Math.max(0, hzT.scrollWidth - window.innerWidth + 40); const q = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - vh))); hzT.style.transform = `translate3d(${q * dist}px,0,0)` }
        if (hlEl && hlLis.length && desk()) {
          const r = hlEl.getBoundingClientRect(); const q = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - vh)))
          const n = Math.min(hlLis.length - 1, Math.floor(q * hlLis.length * 1.05)); hlLis.forEach((li, j) => li.classList.toggle('on', j <= n))
          const bar = hlEl.querySelector<HTMLElement>('.prog i'); if (bar) bar.style.transform = `scaleX(${q})`
          const im = hlEl.querySelector<HTMLElement>('.pic img'); if (im) im.style.transform = `scale(${1.25 - q * 0.25})`
        }
        tiles.forEach((t) => { const r = t.getBoundingClientRect(); const s = Math.max(0.82, Math.min(1, 1 - Math.abs((r.top + r.height / 2) / vh - 0.5) * 0.5)); t.style.transform = `scale(${s})` })
      }
      if (tl) { const r = tl.parentElement!.parentElement!.getBoundingClientRect(); tl.style.transform = `scaleX(${rm ? 1 : Math.max(0, Math.min(1, (vh * 0.8 - r.top) / (r.height + vh * 0.3)))})` }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => { cancelAnimationFrame(raf); io?.disconnect(); cio?.disconnect(); window.removeEventListener('resize', size) }
  }, [page, c])

  /* ---------- parts ---------- */
  const Card = ({ i }: { i: number }) => {
    const x = P[i]; const ph = pics(x)
    return (
      <a className="pc" href={`#/p/${i}`}>
        <div className="ph">{ph[0] ? <img src={ph[0]} alt={x.name} loading="lazy" onLoad={fit} /> : <span className="mono" aria-hidden>{c.brand.logo ? <img src={c.brand.logo} alt="" /> : <span>{x.category || c.brand.name}</span>}</span>}{ph[1] && <img src={ph[1]} alt="" loading="lazy" onLoad={fit} />}</div>
        {x.category && <div className="k">{x.category}</div>}
        <h4>{x.name}</h4>{x.latin && <div className="la">{x.latin}</div>}
        {x.price ? <div className="pr"><bdi>{money(x.price)}</bdi></div> : x.size ? <div className="pr" style={{ fontWeight: 400, color: 'var(--soft)' }}>{x.size}</div> : null}
      </a>
    )
  }
  const Title = ({ t, cls = '' }: { t: string; cls?: string }) => <h2 className={cls} data-r="">{t}</h2>

  function Home() {
    // One card per picture: a store that put the same photo on several products shows it once.
    const stream = withPic.filter(({ x }, j, a) => a.findIndex((y) => pics(y.x)[0] === pics(x)[0]) === j).slice(0, 14)
    const h1 = (c.brand.tagline || c.brand.name).trim(); const hw = words(h1); const cut = Math.ceil(hw.length / 2)
    const rails = cats.length >= 2 ? cats.slice(0, 3) : P.length ? [{ name: c.products.heading || 'منتجاتنا', ids: P.map((_, i) => i) }] : []
    const loopWords = (cats.length >= 2 ? cats.map((x) => x.name) : c.values.items.length >= 3 ? c.values.items.map((v) => v.title) : P.slice(0, 8).map((x) => x.latin || x.name))
    const values = c.values.items.slice(0, 4)
    return (
      <>
        <section className="hero">
          <div className="w"><div className="top">
            <div>
              {(c.brand.city || since) && <div className="ey">{[c.brand.city, since && `منذ ${since}`].filter(Boolean).join(' · ')}</div>}
              <h1>{hw.length > 2 ? <><Words t={hw.slice(0, cut).join(' ')} /><br /><em><Words t={hw.slice(cut).join(' ')} delay={0.2} /></em></> : <Words t={h1} />}</h1>
            </div>
            <div>
              {c.brand.intro && <p data-r="">{c.brand.intro}</p>}
              <div className="acts" data-r="">
                {P.length > 0 && <a className="btn" href={canFind ? '#/finder' : '#/products'}>{canFind ? 'ساعدني أختار' : 'تصفّح المنتجات'} <span className="ar">←</span></a>}
                {main && <a className="btn ol" href={main.href} {...ext(main.href)}>{main.label}</a>}
              </div>
              {(since || P.length > 1) && <div className="meta" data-r="">{since && /^\d{4}$/.test(since) && <div><b>{since}</b>سنة البداية</div>}{P.length > 1 && <div><b data-n={String(P.length)}>{P.length}</b>{pw(P.length)}</div>}{cats.length > 1 && <div><b data-n={String(cats.length)}>{cats.length}</b>{cw(cats.length)}</div>}</div>}
            </div>
          </div></div>
          {stream.length >= 5 ? (
            <div className="stream" data-loop="1" data-curve=""><div>{[...stream, ...stream].map(({ x, i }, j) => <a className="cv" key={j} href={`#/p/${i}`} aria-hidden={j >= stream.length || undefined} tabIndex={j >= stream.length ? -1 : undefined}><img src={pics(x)[0]} alt={x.name} /><span>{x.name}</span></a>)}</div></div>
          ) : c.hero.photo ? <div className="w"><div className="hphoto"><img src={c.hero.photo} alt="" /></div></div> : null}
        </section>

        {loopWords.length >= 3 && <div className="band" data-loop="1" aria-hidden><div>{[...loopWords, ...loopWords].map((t, i) => <span key={i}>{t}</span>)}</div></div>}

        {cats.length >= 2 && (
          <section className={`hz${cats.length <= 3 ? ' few' : ''}`} style={{ ['--n' as any]: cats.length }}><div className="stick">
            <div className="w sh"><div><div className="ey" data-r="">ابدأ من هنا</div><Title t="ماذا تبحث عنه؟" /></div><p data-r="">{cats.length} {cw(cats.length)}. اختر قسمًا لترى منتجاته.</p></div>
            <div className="trk">
              {cats.map((g) => { const im = g.ids.map((i) => pics(P[i])[0]).find(Boolean); return (
                <a className="hc" key={g.name} href={`#/products/${encodeURIComponent(g.name)}`}>{im && <img src={im} alt="" loading="lazy" />}<span className="go">←</span><div className="tx"><div className="n">{g.ids.length} {pw(g.ids.length)}</div><h3>{g.name}</h3></div></a>
              ) })}
              <div className="hz-end"><b>{P.length}</b><p>{pw(P.length)}</p><a className="btn dk" href="#/products">كل المنتجات <span className="ar">←</span></a></div>
            </div>
          </div></section>
        )}

        {hl && (
          <section className="hl"><div className="stick"><div className="w cols">
            <div className="pic">{pics(hl.item)[0] ? <img src={pics(hl.item)[0]} alt={hl.item.name} onLoad={fit} /> : null}</div>
            <div>
              <div className="ey">الأشهر عندنا</div>
              <h2>{hl.item.latin && <><span className="lat">{hl.item.latin}</span><br /></>}{hl.heading || hl.item.name}</h2>
              {hl.points.length > 0 && <><ol>{hl.points.map((t, j) => <li key={j}>{t}</li>)}</ol><div className="prog"><i /></div></>}
              {hl.stats.length > 0 && <div className="stats">{hl.stats.map((s, j) => <div key={j}><b data-n={s.value}>{s.value}</b><span>{s.label}</span></div>)}</div>}
              <a className="btn dk" href={`#/p/${c.highlight!.product}`}>التفاصيل <span className="ar">←</span></a>
            </div>
          </div></div></section>
        )}

        {canFind && (
          <section className="w sec" style={{ paddingBottom: 0 }}><div className="ft-box" data-r="">
            <div><div className="ey" style={{ color: 'var(--hi)' }}>لا تعرف من أين تبدأ؟</div><h2>نختار لك في خطوات قليلة</h2><p>قل لنا ماذا تبحث عنه{prices.length >= 6 ? ' وكم تريد أن تنفق' : ''}، ونعرض لك الأنسب من {P.length} {pw(P.length)}.</p><a className="btn" href="#/finder">ابدأ الآن <span className="ar">←</span></a></div>
            {cats.length > 1 && <div className="dots">{cats.slice(0, 6).map((g) => <span key={g.name}>{g.name}</span>)}</div>}
          </div></section>
        )}

        {c.gallery.images.length >= 4 && (
          <section className="wall"><div className="w"><h2 className="ttl" data-r="">{c.gallery.heading}</h2><div className="g4">{c.gallery.images.slice(0, 8).map((u, i) => <div className="wt" key={i}><img src={u} alt="" loading="lazy" /></div>)}</div></div></section>
        )}

        {values.length > 0 && (
          <section className="w sec"><div className="sh"><div><div className="ey" data-r="">ما نؤمن به</div><Title t={c.values.heading} /></div></div>
            <div className={`bento${values.length <= 3 ? ` n${values.length}` : ''}`}>{values.map((v, i) => <article className="bx" data-r="" key={i}><div className="no">{String(i + 1).padStart(2, '0')}</div><h3>{v.title}</h3>{v.text && <p>{v.text}</p>}</article>)}</div>
          </section>
        )}

        {rails.length > 0 && (
          <section className="w" style={{ paddingBlock: values.length ? '0 40px' : '110px 40px' }}>
            {rails.map((g) => (
              <div className="rb" key={g.name}><div className="hd2"><h3 data-r="">{g.name}</h3><a href={cats.length >= 2 ? `#/products/${encodeURIComponent(g.name)}` : '#/products'}>الكل ({g.ids.length}) ←</a></div>
                <div className="rail">{g.ids.slice(0, 12).map((i) => <Card key={i} i={i} />)}</div></div>
            ))}
            {c.products.note && <p style={{ color: 'var(--soft)' }}>{c.products.note}</p>}
          </section>
        )}

        {c.reviews.items.length >= 2 && (
          <section className="sec revs" style={{ paddingTop: 30 }}>
            <div className="w sh"><div><div className="ey" data-r="">قالوا عنّا</div><Title t={c.reviews.heading} /></div></div>
            {[c.reviews.items.slice(0, Math.ceil(c.reviews.items.length / 2)), c.reviews.items.slice(Math.ceil(c.reviews.items.length / 2))].filter((r) => r.length).map((row, ri) => (
              <div className="row" data-loop={ri ? '-1' : '1'} key={ri}><div>{[...row, ...row].map((r, j) => <article className="rc" key={j} aria-hidden={j >= row.length || undefined}><p>«{r.text}»</p><div className="who"><span className="av">{r.name.trim()[0]}</span>{r.name}{r.from && <small>{r.from}</small>}</div></article>)}</div></div>
            ))}
          </section>
        )}

        {(story.paragraphs.length > 0 || c.timeline.items.length > 0) && (
          <section className="story"><div className="w">
            <div className="ey" data-r="">قصتنا</div><Title t={story.heading} />
            {c.timeline.items.length >= 2
              ? <div className="tl" style={{ ['--n' as any]: Math.min(c.timeline.items.length, 4) }}><div className="line"><i /></div>{c.timeline.items.slice(0, 4).map((t, i) => <div className="st" data-r="" key={i}><div className="yr">{t.year}</div><p>{t.text}</p></div>)}</div>
              : <div className="paras">{story.paragraphs.slice(0, 2).map((t, i) => <p key={i} data-r="">{t}</p>)}</div>}
            {story.quote && <blockquote data-r="">«{story.quote}»</blockquote>}
            <a className="btn" style={{ marginTop: 36 }} href="#/story">القصة كاملة <span className="ar">←</span></a>
          </div></section>
        )}

        {c.benefits.items.length > 0 && (
          <section className="w sec ben"><div className="cols"><h2 data-r="">{c.benefits.heading}</h2><ul>{c.benefits.items.map((b, i) => <li key={i} data-r=""><b>{String(i + 1).padStart(2, '0')}</b><div><h3>{b.title}</h3>{b.text && <p>{b.text}</p>}</div></li>)}</ul></div></section>
        )}

        {c.press.items.length > 0 && (
          <section className="w press"><div className="ey" data-r="" style={{ justifyContent: 'center' }}>{c.press.heading}</div><div className="row" data-r="">{c.press.items.map((x, i) => <a key={i} dir="auto" href={x.url} target="_blank" rel="noopener">{x.name}</a>)}</div></section>
        )}

        {main && (
          <section className="w"><div className="cta" data-r="">
            <div className="in"><div><div className="ey" style={{ color: 'var(--p)' }}>{c.brand.name}</div><h2>{c.contact.heading}</h2>{c.brand.kind && <p>{c.brand.kind}</p>}</div>
              <div><a className="btn dk" href={main.href} {...ext(main.href)}>{main.label} <span className="ar">←</span></a></div></div>
            {loopWords.length >= 3 && <div className="tk" data-loop="-1" aria-hidden><div>{[...loopWords, ...loopWords].map((t, i) => <span key={i}>{t} ·</span>)}</div></div>}
          </div></section>
        )}
      </>
    )
  }

  function Products({ cat }: { cat?: string }) {
    const [sel, setSel] = useState(cat && cats.some((g) => g.name === cat) ? cat : '')
    const [q, setQ] = useState('')
    const [so, setSo] = useState('')
    let L = P.map((_, i) => i).filter((i) => (!sel || P[i].category === sel) && (!q || [P[i].name, P[i].latin, P[i].category, P[i].text].join(' ').toLowerCase().includes(q.toLowerCase())))
    if (so) L = [...L].sort((a, b) => { const x = priceNum(P[a].price), y = priceNum(P[b].price); if (isNaN(x)) return 1; if (isNaN(y)) return -1; return so === 'lo' ? x - y : y - x })
    return (
      <>
        <section className="ph-h"><div className="w"><div className="ey">{c.brand.name}</div><h1><Words t={sel || c.products.heading || 'منتجاتنا'} /></h1><p data-r="">{P.length} {pw(P.length)}{c.products.note ? `. ${c.products.note}` : ''}</p></div></section>
        <div className="w">
          {(cats.length > 1 || P.length > 8) && (
            <div className="tools">
              {cats.length > 1 && <div className="chips">{[{ name: '', n: P.length }, ...cats.map((g) => ({ name: g.name, n: g.ids.length }))].map((g) => <button key={g.name || 'all'} aria-pressed={sel === g.name} onClick={() => setSel(g.name)}>{g.name || 'الكل'}<small>{g.n}</small></button>)}</div>}
              <div className="srch"><input type="search" placeholder="ابحث عن منتج" aria-label="ابحث" value={q} onChange={(e) => setQ(e.target.value)} />{prices.length >= 4 && <select aria-label="الترتيب" value={so} onChange={(e) => setSo(e.target.value)}><option value="">الترتيب</option><option value="lo">الأقل سعرًا</option><option value="hi">الأعلى سعرًا</option></select>}</div>
            </div>
          )}
          <div className="grid">{L.length ? L.map((i) => <Card key={i} i={i} />) : <div className="empty">لا يوجد منتج بهذا الاسم.</div>}</div>
        </div>
      </>
    )
  }

  function Product({ i }: { i: number }) {
    const x = P[i] || P[0]
    const [g, setG] = useState(0)
    const gal = useRef<HTMLDivElement>(null)
    if (!x) return null
    const ph = pics(x)
    const go = order(x.name, x.link)
    const rel = P.map((_, j) => j).filter((j) => j !== i && (!x.category || P[j].category === x.category)).slice(0, 12)
    return (
      <>
        <section className="w pd">
          <div className="crumb"><a href="#/products">{c.products.heading || 'منتجاتنا'}</a>{x.category && <> / <a href={`#/products/${encodeURIComponent(x.category)}`}>{x.category}</a></>}</div>
          <div className="cols">
            <div>
              {ph.length ? <div className="gal" ref={gal} onScroll={(e) => { const el = e.currentTarget; const w = (el.firstElementChild as HTMLElement)?.offsetWidth + 10; setG(Math.round(Math.abs(el.scrollLeft) / w)) }}>{ph.map((u, j) => <img key={j} src={u} alt={j ? '' : x.name} onLoad={fit} />)}</div> : null}
              {ph.length > 1 && <div className="gdots">{ph.map((_, j) => <button key={j} aria-label={`صورة ${j + 1}`} aria-current={g === j} onClick={() => (gal.current?.children[j] as HTMLElement)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })} />)}</div>}
            </div>
            <div className="info">
              {x.category && <div className="ey">{x.category}</div>}
              <h1>{x.name}</h1>{x.latin && <div className="la">{x.latin}</div>}
              {x.size && <span className="size">{x.size}</span>}
              {x.price && <div className="price"><bdi>{money(x.price)}</bdi></div>}
              {x.text && <p className="desc">{x.text}</p>}
              <div className="acts">{go && <a className="btn dk main" href={go.href} {...ext(go.href)}>{go.label} <span className="ar">←</span></a>}{x.link && go?.href !== profileUrl('website', x.link) && <a className="btn ol" href={profileUrl('website', x.link)} target="_blank" rel="noopener">صفحته في المتجر</a>}</div>
            </div>
          </div>
        </section>
        {rel.length > 0 && <section className="w" style={{ paddingBottom: 100 }}><div className="rb"><div className="hd2"><h3 data-r="">من نفس القسم</h3></div><div className="rail">{rel.map((j) => <Card key={j} i={j} />)}</div></div></section>}
        {go && <div className="buybar">{x.price && <div className="pp"><bdi>{money(x.price)}</bdi></div>}<a className="btn dk" href={go.href} {...ext(go.href)}>{go.label}</a></div>}
      </>
    )
  }

  function Finder() {
    const [f, setF] = useState<{ cat?: string; band?: string }>({})
    const pool = P.map((_, i) => i).filter((i) => !f.cat || f.cat === '*' || P[i].category === f.cat)
    const pr = pool.map((i) => priceNum(P[i].price)).filter((n) => !isNaN(n)).sort((a, b) => a - b)
    const a = pr[Math.floor(pr.length / 3)], b = pr[Math.floor((pr.length * 2) / 3)]
    const unit = (P.find((x) => x.price)?.price || '').replace(/[\d.,٠-٩\s]+/g, ' ').trim()
    const money = (n: number) => (/^[£$€]/.test(unit) ? unit + n : `${n} ${unit}`).trim()
    const steps: { key: 'cat' | 'band'; q: string; opts: { v: string; l: string; s?: string }[] }[] = []
    if (cats.length >= 2) steps.push({ key: 'cat', q: 'ماذا تبحث عنه؟', opts: [...cats.map((g) => ({ v: g.name, l: g.name, s: `${g.ids.length} ${pw(g.ids.length)}` })), { v: '*', l: 'لا أعرف بعد' }] })
    if (pr.length >= 4 && a < b) steps.push({ key: 'band', q: 'كم تريد أن تنفق تقريبًا؟', opts: [{ v: `0-${a}`, l: `أقل من ${money(a)}` }, { v: `${a}-${b}`, l: `من ${money(a)} إلى ${money(b)}` }, { v: `${b}-1e9`, l: `أكثر من ${money(b)}` }, { v: '*', l: 'لا يهم' }] })
    const k2 = steps.findIndex((s) => f[s.key] == null)
    let res = pool
    if (f.band && f.band !== '*') { const [x, y] = f.band.split('-').map(Number); res = res.filter((i) => { const n = priceNum(P[i].price); return !isNaN(n) && n >= x && n <= y }) }
    return (
      <section className="fd">
        <div className="bars">{steps.map((_, j) => <i key={j} className={k2 === -1 || j <= k2 ? 'on' : ''} />)}</div>
        {k2 === -1 ? (
          <>
            <div className="stp">النتيجة</div>
            <h2>{res.length > 1 ? (res.length === 2 ? 'هذان أنسب منتجين لك' : `هذه أنسب ${Math.min(res.length, 6)} منتجات لك`) : res.length ? 'هذا هو الأنسب لك' : 'لم نجد منتجًا بهذه الشروط، جرّب خيارًا آخر'}</h2>
            <div className="res">{res.slice(0, 6).map((i) => <Card key={i} i={i} />)}</div>
            <button className="back" onClick={() => setF({})}>ابدأ من جديد</button>
          </>
        ) : (
          <>
            <div className="stp">{k2 + 1} من {steps.length}</div>
            <h2>{steps[k2].q}</h2>
            <div className="op">{steps[k2].opts.map((o) => <button key={o.v} onClick={() => setF({ ...f, [steps[k2].key]: o.v })}>{o.l}{o.s && <small>{o.s}</small>}</button>)}</div>
            {k2 > 0 && <button className="back" onClick={() => { const n = { ...f }; delete n[steps[k2 - 1].key]; setF(n) }}>رجوع</button>}
          </>
        )}
      </section>
    )
  }

  function Story() {
    return (
      <>
        <section className="ph-h"><div className="w"><div className="ey">قصتنا</div><h1><Words t={story.heading} /></h1>{story.photo && <div className="st-photo"><img src={story.photo} alt="" /></div>}</div></section>
        {(story.paragraphs.length > 0 || story.quote) && <div className="w st-b"><div className="yr" data-r="">{since || ''}</div><div>{story.paragraphs.map((t, i) => <p key={i} data-r="">{t}</p>)}{story.quote && <div className="q" data-r="">«{story.quote}»{story.signature && <div style={{ fontSize: 16, fontFamily: 'var(--b)', color: 'var(--soft)', marginTop: 8 }}>{story.signature}{story.role ? `، ${story.role}` : ''}</div>}</div>}</div></div>}
        {c.steps.items.length > 0 && <section className="w sec" style={{ paddingTop: 0 }}><div className="sh"><Title t={c.steps.heading} /></div><div className="steps">{c.steps.items.map((s, i) => <div className={`stp2${s.photo ? '' : ' np'}`} data-r="" key={i}>{s.photo && <img src={s.photo} alt="" loading="lazy" />}<div><h3>{s.title}</h3>{s.text && <p>{s.text}</p>}</div></div>)}</div></section>}
        {c.timeline.items.length > 0 && <section className="story"><div className="w"><Title t={c.timeline.heading} /><div className="tl" style={{ ['--n' as any]: Math.min(c.timeline.items.length, 4) }}><div className="line"><i /></div>{c.timeline.items.map((t, i) => <div className="st" data-r="" key={i}><div className="yr">{t.year}</div><p>{t.text}</p></div>)}</div></div></section>}
        {c.team.items.length > 0 && <section className="w sec"><div className="sh"><Title t={c.team.heading} /></div><div className="team">{c.team.items.map((m, i) => <div key={i} data-r="">{m.photo && <img src={m.photo} alt={m.name} loading="lazy" />}<h3>{m.name}</h3>{m.role && <p style={{ margin: 0, color: 'var(--soft)' }}>{m.role}</p>}</div>)}</div></section>}
        <div className="w" style={{ paddingBottom: 100 }}><a className="btn dk" href="#/products">{c.products.heading || 'منتجاتنا'} <span className="ar">←</span></a></div>
      </>
    )
  }

  function Contact() {
    const cards = [
      main && { t: main.label, d: c.brand.name, href: main.href },
      wa && { t: 'واتساب', d: <bdi>{c.contact.whatsapp}</bdi>, href: `https://wa.me/${wa.replace('+', '')}` },
      tel && { t: 'الهاتف', d: <bdi>{c.contact.phone}</bdi>, href: `tel:${tel}` },
      c.contact.email && { t: 'البريد', d: c.contact.email, href: `mailto:${c.contact.email}` },
      c.links.store && { t: 'المتجر', d: c.links.store.replace(/^https?:\/\//, ''), href: profileUrl('website', c.links.store) },
      ...social.map((s) => ({ t: s.label, d: c.links[s.key] as string, href: s.href })),
      c.contact.address && { t: 'العنوان', d: c.contact.address },
    ].filter(Boolean).filter((x, i, a) => !(x as { href?: string }).href || a.findIndex((y) => (y as { href?: string }).href === (x as { href?: string }).href) === i) as { t: string; d: React.ReactNode; href?: string }[]
    return (
      <>
        <section className="ph-h"><div className="w"><div className="ey">تواصل</div><h1><Words t={c.contact.heading} /></h1></div></section>
        <div className="w ct">{cards.map((x, i) => x.href ? <a key={i} data-r="" href={x.href} {...ext(x.href)}><h3>{x.t}</h3><p>{x.d}</p></a> : <div key={i} data-r=""><h3>{x.t}</h3><p>{x.d}</p></div>)}</div>
      </>
    )
  }

  return (
    <div ref={root} className={`bp${light ? ' lt' : ''}${page.id === 'product' && main ? ' withbar' : ''} ${className || ''}`} style={vars}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <header className="hd" ref={hdr}><div className="w bar">
        <a className="logo" href="#/">{c.brand.logo ? <img src={c.brand.logo} alt={c.brand.name} /> : c.brand.name}</a>
        <nav className="nav" aria-label="الصفحات">{nav.map((n) => <a key={n.id} href={n.href} className={cur === n.id ? 'cur' : ''}>{n.label}</a>)}</nav>
        {main && <a className="btn" href={main.href} {...ext(main.href)}>{main.label}</a>}
      </div></header>
      <main key={JSON.stringify(page)}>
        {page.id === 'home' && <Home />}
        {page.id === 'products' && <Products cat={page.cat} />}
        {page.id === 'product' && <Product i={page.i} />}
        {page.id === 'finder' && (canFind ? <Finder /> : <Products />)}
        {page.id === 'story' && <Story />}
        {page.id === 'contact' && <Contact />}
      </main>
      <footer className="foot"><div className="w">
        <div className="cols">
          <div><p style={{ margin: 0, fontSize: 18, maxWidth: '40ch' }}>{c.footer.tagline || c.brand.intro || c.brand.kind}</p></div>
          <div><h4>الصفحات</h4>{nav.map((n) => <a key={n.id} href={n.href}>{n.label}</a>)}</div>
          <div><h4>{c.brand.name}</h4>{main && <a href={main.href} {...ext(main.href)}>{main.label}</a>}{social.map((s) => <a key={s.key} href={s.href} target="_blank" rel="noopener">{s.label}</a>)}</div>
        </div>
        <div className="mark" aria-hidden>{c.brand.name}</div>
        <div className="fine"><span>© {c.brand.name}</span>{c.brand.city && <span>{c.brand.city}</span>}</div>
      </div></footer>
      <nav className="tabs" aria-label="التنقل">
        {nav.filter((n) => n.id !== 'contact' || !main).slice(0, main ? 4 : 5).map((n) => <a key={n.id} href={n.href} className={`tab${cur === n.id ? ' cur' : ''}`}><Ic n={n.ic} />{n.short || n.label.split(' ')[0]}</a>)}
        {main && <a className="tab go" href={main.href} {...ext(main.href)}><Ic n="chat" />اطلب</a>}
      </nav>
    </div>
  )
}
