'use client'

/**
 * SAMPLE ONLY (thread «إضافة رابط موقع سابق للمعالج», 2026-12-04) — not wired
 * to any reader. Three ways to let the owner paste his old website in step 1
 * («روابطك أولًا») and handle every link after pasting it. On the demo the
 * read is simulated with the demo's own photos; the real reader comes after
 * Anas picks one.
 */

import { useEffect, useState } from 'react'
import { Block, Field, Grid, Input, Notice } from './WizardShell'

export type Opt = 'a' | 'b' | 'c'

const PICS = ['/demo/restaurant/hero.webp', '/demo/restaurant/dish-1.webp', '/demo/restaurant/dish-2.webp', '/demo/restaurant/room-1.webp', '/demo/restaurant/dish-3.webp', '/demo/restaurant/room-2.webp', '/demo/restaurant/dish-4.webp', '/demo/restaurant/chef.webp']

type Kind = 'google' | 'instagram' | 'tiktok' | 'snapchat' | 'facebook' | 'site'
const KIND_AR: Record<Kind, string> = { google: 'خرائط جوجل', instagram: 'إنستغرام', tiktok: 'تيك توك', snapchat: 'سناب شات', facebook: 'فيسبوك', site: 'موقعك السابق' }
function kindOfUrl(u: string): Kind {
  const s = u.toLowerCase()
  if (/maps\.app\.goo\.gl|google\.[a-z.]+\/maps|goo\.gl\/maps/.test(s)) return 'google'
  if (/instagram\.com|^@/.test(s)) return 'instagram'
  if (/tiktok\.com/.test(s)) return 'tiktok'
  if (/snapchat\.com/.test(s)) return 'snapchat'
  if (/facebook\.com|fb\.com/.test(s)) return 'facebook'
  return 'site'
}
function host(u: string) {
  try { return new URL(/^https?:\/\//.test(u) ? u : 'https://' + u).host.replace(/^www\./, '') } catch { return u }
}
const valid = (u: string) => /\.[a-z]{2,}/i.test(u.trim())

/** What the reader would hand back for a site, in the words the owner sees. */
const FOUND = { photos: 24, items: 38, sections: 5, extra: ['الهاتف', 'أوقات الدوام', 'نبذة «من نحن»', 'رابط التوصيل'] }

const css = `
.ps-card{border:1px solid var(--line,rgba(127,127,127,.25));border-radius:18px;padding:14px 16px;display:grid;gap:10px;background:var(--card,transparent)}
.ps-top{display:flex;align-items:center;gap:12px}
.ps-ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-weight:700;background:var(--violet,#E2532A);color:#fff;flex:none;font-size:15px}
.ps-meta{flex:1;min-width:0;display:grid;gap:2px}
.ps-meta b{font-size:15.5px}
.ps-meta small{opacity:.72;font-size:14.5px;direction:ltr;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ps-st{font-size:14.5px;opacity:.85}
.ps-st[data-s=ok]{color:#3fa66b;opacity:1}
.ps-acts{display:flex;gap:8px;flex-wrap:wrap}
.ps-btn{min-height:40px;padding:0 14px;border-radius:99px;border:1px solid var(--line,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:14.5px;cursor:pointer}
.ps-btn[data-main]{background:var(--violet,#E2532A);border-color:transparent;color:#fff}
.ps-chips{display:flex;flex-wrap:wrap;gap:6px}
.ps-chip{font-size:14.5px;padding:4px 10px;border-radius:99px;background:rgba(127,127,127,.14)}
.ps-strip{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.ps-strip img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px}
.ps-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.ps-pick{position:relative;border:0;padding:0;background:none;cursor:pointer;border-radius:12px;overflow:hidden}
.ps-pick img{width:100%;aspect-ratio:1;object-fit:cover;display:block;opacity:.45;transition:opacity .2s}
.ps-pick[data-on] img{opacity:1}
.ps-pick span{position:absolute;inset-inline-start:6px;top:6px;background:var(--violet,#E2532A);color:#fff;font-size:12.5px;padding:2px 8px;border-radius:99px}
.ps-row{display:flex;align-items:center;gap:10px;font-size:15px;min-height:40px}
.ps-row input{width:20px;height:20px;accent-color:var(--violet,#E2532A)}
.ps-add{display:flex;gap:8px}
.ps-add .zb-in{flex:1}
.ps-list{display:grid;gap:10px}
.ps-busy{font-size:14.5px;opacity:.8}
@media (max-width:520px){.ps-strip{grid-template-columns:repeat(4,1fr)}.ps-strip img:nth-child(n+5){display:none}.ps-grid{grid-template-columns:repeat(3,1fr)}}
`

type L = { id: number; url: string; state: 'edit' | 'busy' | 'ok' }
let n = 0

/** One pasted link after it is pasted: what it is, what we read, and the two buttons. */
function LinkCard({ l, onEdit, onDrop, rich }: { l: L; onEdit: () => void; onDrop: () => void; rich?: boolean }) {
  const k = kindOfUrl(l.url)
  return (
    <div className="ps-card">
      <div className="ps-top">
        <span className="ps-ico" aria-hidden>{KIND_AR[k].slice(0, 1)}</span>
        <div className="ps-meta"><b>{KIND_AR[k]}</b><small>{host(l.url)}</small></div>
      </div>
      {l.state === 'busy' ? <p className="ps-busy">نقرأ الرابط الآن… يأخذ ثواني.</p> : k === 'site' ? (
        <>
          <p className="ps-st" data-s="ok">✓ قرأنا موقعك كله: الصفحات والقائمة والصور.</p>
          <div className="ps-chips">
            <span className="ps-chip">{FOUND.photos.toLocaleString('ar')} صورة</span>
            <span className="ps-chip">قائمة: {FOUND.items.toLocaleString('ar')} صنفًا في {FOUND.sections.toLocaleString('ar')} أقسام</span>
            {FOUND.extra.map((x) => <span key={x} className="ps-chip">{x}</span>)}
          </div>
          {rich ? <div className="ps-strip">{PICS.slice(0, 6).map((p) => <img key={p} src={p} alt="" />)}</div> : null}
          <p className="ps-st">نعرض عليك كل شيء في الخطوات التالية لتؤكده قبل أن نضعه في موقعك الجديد.</p>
        </>
      ) : <p className="ps-st" data-s="ok">✓ رابط صحيح. نقرؤه حين تضغط «التالي».</p>}
      <div className="ps-acts">
        <button type="button" className="ps-btn" onClick={onEdit}>عدّل الرابط</button>
        <button type="button" className="ps-btn" onClick={onDrop}>احذف</button>
        <a className="ps-btn" style={{ display: 'inline-grid', placeItems: 'center', textDecoration: 'none' }} href={/^https?:/.test(l.url) ? l.url : 'https://' + l.url} target="_blank" rel="noreferrer">افتحه</a>
      </div>
    </div>
  )
}

function useRead() {
  return (set: (fn: (l: L) => L) => void) => {
    set((l) => ({ ...l, state: 'busy' }))
    setTimeout(() => set((l) => ({ ...l, state: 'ok' })), 1600)
  }
}

/** أ — its own field under Google; once read it turns into a card you can change. */
function OptA() {
  const [l, setL] = useState<L>({ id: 0, url: '', state: 'edit' })
  const read = useRead()
  return (
    <Block title="موقعك السابق" optional hint="إن كان لك موقع من قبل، ألصق رابطه. نقرأ صفحاته كلها: القائمة والأسعار والصور والأوقات، ونضيف ما ينفع إلى موقعك الجديد.">
      {l.state === 'edit' ? (
        <div className="ps-add">
          <Input dir="ltr" aria-label="رابط موقعك السابق" value={l.url} onChange={(e) => setL({ ...l, url: e.target.value })} placeholder="https://www.yoursite.com" />
          <button type="button" className="ps-btn" data-main disabled={!valid(l.url)} onClick={() => read((fn) => setL((x) => fn(x)))}>اقرأه</button>
        </div>
      ) : (
        <LinkCard l={l} onEdit={() => setL({ ...l, state: 'edit' })} onDrop={() => setL({ id: 0, url: '', state: 'edit' })} />
      )}
    </Block>
  )
}

/** ب — one box for every link; we tell what each one is. */
function OptB({ seed }: { seed: string[] }) {
  const [list, setList] = useState<L[]>(() => seed.filter(Boolean).map((u) => ({ id: ++n, url: u, state: 'ok' as const })))
  const [v, setV] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const read = useRead()
  function add() {
    if (!valid(v)) return
    if (editing != null) {
      const id = editing
      setList((xs) => xs.map((x) => (x.id === id ? { ...x, url: v.trim() } : x)))
      read((fn) => setList((xs) => xs.map((x) => (x.id === id ? fn(x) : x))))
      setEditing(null)
    } else {
      const id = ++n
      setList((xs) => [...xs, { id, url: v.trim(), state: 'ok' }])
      read((fn) => setList((xs) => xs.map((x) => (x.id === id ? fn(x) : x))))
    }
    setV('')
  }
  return (
    <Block title="روابطك كلها هنا" hint="خرائط جوجل، إنستغرام، تيك توك، سناب شات، فيسبوك، أو موقعك السابق. ألصق كل رابط واضغط «أضف»، ونعرف نحن ما هو.">
      <div className="ps-add">
        <Input dir="ltr" aria-label="ألصق رابطًا" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} placeholder="ألصق أي رابط لك هنا" />
        <button type="button" className="ps-btn" data-main disabled={!valid(v)} onClick={add}>{editing != null ? 'احفظ' : 'أضف'}</button>
      </div>
      <div className="ps-list" style={{ marginTop: 12 }}>
        {list.map((l) => (
          <LinkCard key={l.id} l={l} onEdit={() => { setEditing(l.id); setV(l.url) }} onDrop={() => setList((xs) => xs.filter((x) => x.id !== l.id))} />
        ))}
      </div>
    </Block>
  )
}

/** ج — read it right here, and pick what to keep before going on. */
function OptC() {
  const [url, setUrl] = useState('')
  const [st, setSt] = useState<'edit' | 'busy' | 'ok'>('edit')
  const [on, setOn] = useState<string[]>(PICS)
  const [keep, setKeep] = useState<Record<string, boolean>>({ menu: true, phone: true, hours: true, about: true, order: true })
  return (
    <Block title="موقعك السابق" optional hint="ألصق رابط موقعك واضغط «اقرأه الآن». نعرض عليك هنا ما وجدناه، وتختار ما يدخل موقعك الجديد.">
      {st === 'edit' ? (
        <div className="ps-add">
          <Input dir="ltr" aria-label="رابط موقعك السابق" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.yoursite.com" />
          <button type="button" className="ps-btn" data-main disabled={!valid(url)} onClick={() => { setSt('busy'); setTimeout(() => setSt('ok'), 1800) }}>اقرأه الآن</button>
        </div>
      ) : st === 'busy' ? (
        <div className="ps-card"><p className="ps-busy">نقرأ {host(url)}: الصفحات، ثم القائمة، ثم الصور… يأخذ نحو ٢٠ ثانية.</p></div>
      ) : (
        <div className="ps-card">
          <div className="ps-top">
            <span className="ps-ico" aria-hidden>م</span>
            <div className="ps-meta"><b>وجدنا في موقعك</b><small>{host(url)}</small></div>
          </div>
          <p className="ps-st">الصور: اضغط الصورة لتبعدها. ({on.length.toLocaleString('ar')} مختارة)</p>
          <div className="ps-grid">
            {PICS.map((p) => {
              const sel = on.includes(p)
              return (
                <button key={p} type="button" className="ps-pick" data-on={sel ? '' : undefined} aria-pressed={sel} onClick={() => setOn((xs) => (sel ? xs.filter((x) => x !== p) : [...xs, p]))}>
                  <img src={p} alt="" />{sel ? <span>في موقعك</span> : null}
                </button>
              )
            })}
          </div>
          <div>
            {([['menu', `القائمة: ${FOUND.items.toLocaleString('ar')} صنفًا بأسعارها (تراها كاملة في خطوة القائمة)`], ['phone', 'الهاتف'], ['hours', 'أوقات الدوام'], ['about', 'نبذة «من نحن»'], ['order', 'رابط التوصيل']] as const).map(([k, t]) => (
              <label key={k} className="ps-row"><input type="checkbox" checked={keep[k]} onChange={(e) => setKeep({ ...keep, [k]: e.target.checked })} />{t}</label>
            ))}
          </div>
          <div className="ps-acts">
            <button type="button" className="ps-btn" onClick={() => setSt('edit')}>عدّل الرابط</button>
            <button type="button" className="ps-btn" onClick={() => { setUrl(''); setSt('edit') }}>احذف</button>
          </div>
        </div>
      )}
    </Block>
  )
}

export function PastSiteStyle() {
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}

/** Step 1 body for options أ and ج: the old fields stay, the site block goes under Google. */
export function PastSiteBlock({ opt }: { opt: Opt }) {
  return <><PastSiteStyle />{opt === 'c' ? <OptC /> : <OptA />}</>
}

/** Option ب replaces the step's fields with one box. */
export function OneBox({ seed = [] }: { seed?: string[] }) {
  return <><PastSiteStyle /><OptB seed={seed} /></>
}

export function useOpt(): Opt | null {
  const [o, setO] = useState<Opt | null>(null)
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('opt')
    setO(v === 'a' || v === 'b' || v === 'c' ? v : null)
  }, [])
  return o
}

export { Field, Grid, Notice }
