'use client'

/**
 * «روابطك أولًا» as ONE box (Anas chose «ب · صندوق واحد», 2026-12-04).
 *
 * The owner pastes any link of his — Google Maps, Instagram, TikTok,
 * Snapchat, Facebook, X, YouTube or his old website — and presses «أضف». We
 * tell what it is and file it in the wizard's own field for it, so everything
 * after this step (the reads, the review, the build) is unchanged. Every link
 * he added is a card he can change («عدّل») or remove («احذف») at any time,
 * with what we did with it.
 *
 * A kind the template has no place for goes to the wizard's other links when
 * it has them; otherwise the box says plainly that this template does not use
 * it yet.
 */

import { useState } from 'react'
import { Input } from './WizardShell'

export type LinkKind = 'google' | 'instagram' | 'tiktok' | 'snapchat' | 'facebook' | 'x' | 'youtube' | 'site'
export type LinkState = 'idle' | 'busy' | 'ok' | 'fail'
type Slot = { value: string; set: (v: string) => void }
type Other = { id: string; label: string; url: string }

export const LINK_NAME: Record<LinkKind, string> = {
  google: 'خرائط جوجل', instagram: 'إنستغرام', tiktok: 'تيك توك', snapchat: 'سناب شات', facebook: 'فيسبوك', x: 'إكس', youtube: 'يوتيوب', site: 'موقعك السابق',
}
const ORDER: LinkKind[] = ['google', 'site', 'instagram', 'tiktok', 'snapchat', 'facebook', 'x', 'youtube']
/** The links we read on «التالي»; the rest become buttons on the site. */
const READ: LinkKind[] = ['google', 'instagram', 'site']

/** What a pasted link is. Null: not a link we can use («مطعمي» typed by mistake). */
export function linkKind(raw: string): LinkKind | null {
  const s = raw.trim().toLowerCase()
  if (!s) return null
  if (/^@[a-z0-9._]{2,30}$/.test(s)) return 'instagram'
  if (/(maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps|maps\.google\.|g\.page\/)/.test(s)) return 'google'
  if (/(^|\.|\/)instagram\.com|instagr\.am/.test(s)) return 'instagram'
  if (/(^|\.|\/)tiktok\.com/.test(s)) return 'tiktok'
  if (/(^|\.|\/)snapchat\.com/.test(s)) return 'snapchat'
  if (/(^|\.|\/)(facebook|fb)\.com|fb\.me\//.test(s)) return 'facebook'
  if (/(^|\.|\/)(twitter|x)\.com\//.test(s)) return 'x'
  if (/(^|\.|\/)(youtube\.com|youtu\.be)/.test(s)) return 'youtube'
  if (/(wa\.me|whatsapp\.com)/.test(s)) return null
  if (/^(https?:\/\/)?[^\s/]+\.[a-z؀-ۿ]{2,}(\/\S*)?$/i.test(s)) return 'site'
  return null
}

const hostOf = (u: string) => {
  try { return new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u.replace(/^@/, 'instagram.com/')).host.replace(/^www\./, '') } catch { return u }
}
const hrefOf = (k: LinkKind, u: string) => {
  const t = u.trim()
  if (/^https?:\/\//i.test(t)) return t
  if (k === 'instagram' && /^@?[A-Za-z0-9._]{2,30}$/.test(t)) return `https://www.instagram.com/${t.replace(/^@/, '')}/`
  return 'https://' + t
}

export default function LinksBox({
  slots, others, status = {}, template,
}: {
  slots: Partial<Record<LinkKind, Slot>>
  /** The wizard's own list of extra links, when it has one. */
  others?: { list: Other[]; set: (list: Other[]) => void }
  status?: Partial<Record<LinkKind, { state: LinkState; note?: string }>>
  /** «المطعم», «المركز»…: named when a link has no place in this template. */
  template: string
}) {
  const [v, setV] = useState('')
  const [editing, setEditing] = useState<{ kind?: LinkKind; other?: string } | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)

  const id = () => Math.random().toString(36).slice(2, 10)
  function file(url: string, before?: { kind?: LinkKind; other?: string }) {
    const k = linkKind(url)
    if (!k) {
      setMsg({ tone: 'bad', text: /^\+?\d[\d\s-]{6,}$/.test(url.trim()) ? 'هذا رقم هاتف. نأخذ هاتفك من جوجل أو تكتبه في الخطوة التالية.' : 'لم نعرف هذا الرابط. ألصقه كاملًا كما نسخته، مثل https://maps.app.goo.gl/… أو instagram.com/اسمك' })
      return false
    }
    // Moving an edited link: its old place is emptied first.
    if (before?.kind && before.kind !== k) slots[before.kind]?.set('')
    if (before?.other && others) others.set(others.list.filter((o) => o.id !== before.other))
    const slot = slots[k]
    if (slot && (!slot.value.trim() || before?.kind === k)) {
      slot.set(url.trim())
      setMsg({ tone: 'ok', text: `${before ? 'عدّلنا' : 'أضفنا'} رابط ${LINK_NAME[k]}.` })
      return true
    }
    if (slot && k !== 'site') {
      slot.set(url.trim())
      setMsg({ tone: 'ok', text: `عندك رابط ${LINK_NAME[k]} من قبل، فوضعنا الجديد مكانه.` })
      return true
    }
    // A second website, or a kind this template has no field for: the other links, when there are.
    if (others) {
      const list = before?.other ? others.list.filter((o) => o.id !== before.other) : others.list
      others.set([...list, { id: id(), label: k === 'site' ? hostOf(url) : LINK_NAME[k], url: url.trim() }])
      setMsg({ tone: 'ok', text: k === 'site' ? 'أضفناه رابطًا آخر. نقرأ موقعًا سابقًا واحدًا فقط: الأول.' : `أضفنا رابط ${LINK_NAME[k]}. يظهر زرًا في موقعك.` })
      return true
    }
    if (slot) { slot.set(url.trim()); setMsg({ tone: 'ok', text: `عندك رابط ${LINK_NAME[k]} من قبل، فوضعنا الجديد مكانه.` }); return true }
    setMsg({ tone: 'bad', text: `قالب ${template} لا يستعمل رابط ${LINK_NAME[k]} بعد. ألصق رابط خرائط جوجل أو إنستغرام أو موقعك السابق.` })
    return false
  }
  function submit() {
    if (!v.trim()) return
    if (file(v, editing || undefined)) { setV(''); setEditing(null) }
  }

  const cards: { key: string; kind: LinkKind | null; url: string; label: string; edit: () => void; drop: () => void }[] = []
  for (const k of ORDER) {
    const s = slots[k]
    if (!s?.value.trim()) continue
    cards.push({ key: k, kind: k, url: s.value, label: LINK_NAME[k], edit: () => { setEditing({ kind: k }); setV(s.value); setMsg(null) }, drop: () => { s.set(''); setMsg(null); if (editing?.kind === k) { setEditing(null); setV('') } } })
  }
  for (const o of others?.list || []) {
    if (!o.url.trim()) continue
    cards.push({ key: o.id, kind: null, url: o.url, label: o.label || 'رابط', edit: () => { setEditing({ other: o.id }); setV(o.url); setMsg(null) }, drop: () => { others!.set(others!.list.filter((x) => x.id !== o.id)); setMsg(null) } })
  }

  const line = (k: LinkKind | null) => {
    const st = k ? status[k] : undefined
    if (st?.state === 'busy') return { s: 'busy', t: 'نقرؤه الآن…' }
    if (st?.state === 'ok') return { s: 'ok', t: st.note || 'قرأناه.' }
    if (st?.state === 'fail') return { s: 'bad', t: st.note || 'تعذّرت قراءته. عدّله أو تابع بدونه.' }
    if (k && READ.includes(k) && slots[k]) return { s: '', t: 'نقرؤه حين تضغط «التالي».' }
    return { s: '', t: 'يظهر زرًا في موقعك.' }
  }

  return (
    <div className="zb-cell wide">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="zb-block">
        <p className="zb-block-h">روابطك كلها هنا</p>
        <div className="lb-add">
          <Input dir="ltr" aria-label="ألصق رابطًا" value={v} onChange={(e) => { setV(e.target.value); setMsg(null) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }} placeholder="ألصق أي رابط لك هنا" />
          <button type="button" className="lb-btn" data-main disabled={!v.trim()} onClick={submit}>{editing ? 'احفظ' : 'أضف'}</button>
          {editing ? <button type="button" className="lb-btn" onClick={() => { setEditing(null); setV('') }}>إلغاء</button> : null}
        </div>
        {msg ? <p className="lb-msg" data-tone={msg.tone} role={msg.tone === 'bad' ? 'alert' : 'status'}>{msg.text}</p> : null}
        <p className="zb-hint">خرائط جوجل، إنستغرام، تيك توك، سناب شات، فيسبوك، أو موقعك السابق إن كان لك موقع من قبل. ألصق كل رابط واضغط «أضف»، ونعرف نحن ما هو. من موقعك السابق نقرأ القائمة والأسعار والصور والأوقات.</p>
        {cards.length ? (
          <div className="lb-list">
            {cards.map((c) => {
              const l = line(c.kind)
              const on = editing && ((c.kind && editing.kind === c.kind) || editing.other === c.key)
              return (
                <div key={c.key} className="lb-card" data-on={on ? '' : undefined}>
                  <div className="lb-top">
                    <span className="lb-ico" aria-hidden>{c.label.slice(0, 1)}</span>
                    <div className="lb-meta"><b>{c.label}</b><small dir="ltr">{hostOf(c.url)}</small></div>
                  </div>
                  <p className="lb-st" data-s={l.s}>{l.s === 'ok' ? '✓ ' : ''}{l.t}</p>
                  <div className="lb-acts">
                    <button type="button" className="lb-btn" onClick={c.edit}>عدّل الرابط</button>
                    <button type="button" className="lb-btn" onClick={c.drop}>احذف</button>
                    <a className="lb-btn" href={hrefOf(c.kind || 'site', c.url)} target="_blank" rel="noreferrer noopener">افتحه</a>
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}
      </div>
    </div>
  )
}

const CSS = `
.lb-add{display:flex;gap:8px;align-items:stretch}
.lb-add .zb-in{flex:1}
.lb-msg{margin:10px 0 0;font-size:15px}
.lb-msg[data-tone=ok]{color:#3fa66b}
.lb-msg[data-tone=bad]{color:#e0614a}
.lb-list{display:grid;gap:10px;margin-top:14px}
@media (min-width:900px){.lb-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
.lb-card{border:1px solid var(--line,rgba(127,127,127,.25));border-radius:18px;padding:14px 16px;display:grid;gap:8px;background:var(--card,transparent)}
.lb-card[data-on]{border-color:var(--violet,#E2532A)}
.lb-top{display:flex;align-items:center;gap:12px}
.lb-ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-weight:700;background:var(--violet,#E2532A);color:#fff;flex:none;font-size:15px}
.lb-meta{flex:1;min-width:0;display:grid;gap:2px}
.lb-meta b{font-size:15.5px}
.lb-meta small{opacity:.72;font-size:14.5px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb-st{margin:0;font-size:14.5px;opacity:.85}
.lb-st[data-s=ok]{color:#3fa66b;opacity:1}
.lb-st[data-s=bad]{color:#e0614a;opacity:1}
.lb-acts{display:flex;gap:8px;flex-wrap:wrap}
.lb-btn{min-height:40px;padding:0 14px;border-radius:99px;border:1px solid var(--line,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:14.5px;cursor:pointer;display:inline-grid;place-items:center;text-decoration:none}
.lb-btn[data-main]{background:var(--violet,#E2532A);border-color:transparent;color:#fff}
.lb-btn:disabled{opacity:.5;cursor:default}
`
