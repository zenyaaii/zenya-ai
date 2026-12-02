'use client'

import { useEffect, useMemo, useState } from 'react'

/**
 * «الفحص» — what «فاحص بينون» found on the live sites, ours and a
 * competitor's, at a glance (layout ج, Anas 2026-12-02): the averages, our
 * weakest sites, our commonest problems; each list opens in full. Fed by
 * /api/admin/checks, the last run scripts/qa/publish-run.mjs uploaded.
 * Rendered inside LeadStudio's `.ls` root; rules scoped `.qc`.
 */
export type CheckFinding = { g: string; s: 'high' | 'medium' | 'low' | 'info'; t: string; d: string }
export type CheckSite = {
  id: string; name: string; url: string; group: 'ours' | 'zyda' | 'mnasati'
  overall: number; gates: Record<string, number>; high: number; medium: number
  images?: number | null; colors95?: number | null; palette?: string | null
  reach?: { whatsapp: number; call: number; map: number } | null
  findings: CheckFinding[]; shots: Record<string, string>
}
export type CheckRun = { id?: string; at: string; source?: string; sites: CheckSite[] }
type Sev = CheckFinding['s']
type Who = 'all' | CheckSite['group']

const GATE: Record<string, string> = { '1': 'الألوان', '2': 'التصميم', '3': 'المعلومات', '4': 'التحميل', '5': 'الأزرار', '7': 'الامتلاء' }
const SEV: Record<Sev, { t: string; c: string; r: number }> = {
  high: { t: 'عالية', c: 't-err', r: 0 }, medium: { t: 'متوسطة', c: 't-warn', r: 1 }, low: { t: 'صغيرة', c: 't-mute', r: 2 }, info: { t: 'للعلم', c: 't-mute', r: 3 },
}
/** High and medium are what the tab is for; low and info wait behind «ملاحظات صغيرة». */
const big = (f: CheckFinding) => (SEV[f.s]?.r ?? 3) < 2
const GROUP: Record<CheckSite['group'], string> = { ours: 'مواقعنا', zyda: 'زيدا', mnasati: 'منصّتي' }
const tone = (n: number) => (n >= 90 ? 't-ok' : n >= 80 ? 't-warn' : 't-err')
const bare = (t: string) => t.replace(/\s*\(\d+\)\s*$/, '')
const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, '') } catch { return u } }
const avg = (xs: CheckSite[]) => (xs.length ? Math.round(xs.reduce((a, s) => a + s.overall, 0) / xs.length) : 0)
const bySev = (a: CheckFinding, b: CheckFinding) => SEV[a.s].r - SEV[b.s].r
const when = (iso: string) => {
  const d = new Date(iso), now = new Date()
  const t = d.toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === now.toDateString() ? `اليوم ${t}` : `${d.toLocaleDateString('ar', { day: 'numeric', month: 'long' })}، ${t}`
}

type Problem = { key: string; t: string; g: string; s: Sev; sites: { site: CheckSite; d: string }[] }
function problemsOf(sites: CheckSite[]): Problem[] {
  const m = new Map<string, Problem>()
  for (const site of sites) {
    const seen = new Set<string>()
    for (const f of site.findings) {
      if (!big(f)) continue
      const key = f.g + '|' + bare(f.t)
      const p = m.get(key) || { key, t: bare(f.t), g: f.g, s: f.s, sites: [] }
      if (SEV[f.s].r < SEV[p.s].r) p.s = f.s
      if (!seen.has(key)) { p.sites.push({ site, d: f.d }); seen.add(key) }
      m.set(key, p)
    }
  }
  return [...m.values()].sort((a, b) => SEV[a.s].r - SEV[b.s].r || b.sites.length - a.sites.length || a.t.localeCompare(b.t, 'ar'))
}

const Chev = () => <svg className="qc-chev" viewBox="0 0 24 24" aria-hidden><path d="M6 9l6 6 6-6" /></svg>

function Counts({ s }: { s: CheckSite }) {
  return (
    <span className="qc-cnt">
      {s.high > 0 && <i className={`tag ${SEV.high.c}`}><b className="num">{s.high}</b><span className="w"> عالية</span></i>}
      {s.medium > 0 && <i className={`tag ${SEV.medium.c}`}><b className="num">{s.medium}</b><span className="w"> متوسطة</span></i>}
      {s.high + s.medium === 0 && <i className="tag t-ok">نظيف</i>}
    </span>
  )
}

function SiteRow({ s }: { s: CheckSite }) {
  const main = s.findings.filter(big).sort(bySev)
  const low = s.findings.filter((f) => !big(f))
  return (
    <details className="qc-row">
      <summary>
        <b className={`qc-score num ${tone(s.overall)}`} aria-label={`الدرجة ${s.overall} من 100`}>{s.overall}</b>
        <span className="qc-nm">
          <span className="nm">{s.name}</span>
          <span className="mt">{s.group !== 'ours' && <><i className="tag t-mute">{GROUP[s.group]}</i> </>}<span className="ltr">{host(s.url)}</span></span>
        </span>
        <Counts s={s} />
        <Chev />
      </summary>
      <div className="qc-body">
        <div className="qc-gates">
          {Object.entries(s.gates).map(([g, v]) => (
            <span key={g} className={`qc-gate ${tone(v)}`}><span>{GATE[g] || g}</span><b className="num">{v}</b></span>
          ))}
        </div>
        {(s.shots['390'] || s.shots['1440']) && (
          <div className="qc-shots">
            {/* eslint-disable-next-line @next/next/no-img-element -- admin-only shots behind /api/admin, nothing for next/image to optimise */}
            {s.shots['390'] && <a href={s.shots['390']} target="_blank" rel="noreferrer" className="ph"><img src={s.shots['390']} alt={`${s.name} على الجوال`} loading="lazy" /></a>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.shots['1440'] && <a href={s.shots['1440']} target="_blank" rel="noreferrer" className="lp"><img src={s.shots['1440']} alt={`${s.name} على اللابتوب`} loading="lazy" /></a>}
          </div>
        )}
        {main.length > 0 ? (
          <ul className="qc-fl">
            {main.map((f, i) => (
              <li key={i}>
                <span className={`tag ${SEV[f.s].c}`}>{GATE[f.g] || f.g}</span>
                <div><b>{f.t}</b>{f.d && <span className="mt">{f.d}</span>}</div>
              </li>
            ))}
          </ul>
        ) : <div className="empty">لا مشكلة عالية ولا متوسطة.</div>}
        {low.length > 0 && (
          <details className="qc-low">
            <summary>و{low.length} ملاحظات صغيرة</summary>
            <ul className="qc-fl">
              {low.map((f, i) => <li key={i}><span className="tag t-mute">{GATE[f.g] || f.g}</span><div><b>{f.t}</b>{f.d && <span className="mt ltr-d">{f.d}</span>}</div></li>)}
            </ul>
          </details>
        )}
        <div className="qc-acts"><a className="btn sm ghost" href={s.url} target="_blank" rel="noreferrer">افتح الموقع</a></div>
      </div>
    </details>
  )
}

function ProblemRow({ p }: { p: Problem }) {
  const split = (['ours', 'zyda', 'mnasati'] as const).map((g) => [g, p.sites.filter((x) => x.site.group === g).length] as const).filter(([, n]) => n > 0)
  return (
    <details className="qc-row">
      <summary>
        <b className="qc-score qc-n num t-mute" aria-label={`في ${p.sites.length} مواقع`}>{p.sites.length}</b>
        <span className="qc-nm">
          <span className="nm">{p.t}</span>
          <span className="mt">{GATE[p.g] || p.g} · {split.map(([g, n]) => `${GROUP[g]} ${n}`).join(' · ')}</span>
        </span>
        <span className="qc-cnt"><i className={`tag ${SEV[p.s].c}`}>{SEV[p.s].t}</i></span>
        <Chev />
      </summary>
      <div className="qc-body">
        <ul className="qc-fl">
          {p.sites.map(({ site, d }) => (
            <li key={site.id}>
              <b className={`qc-score sm num ${tone(site.overall)}`}>{site.overall}</b>
              <div><b>{site.name}</b>{site.group !== 'ours' && <> <i className="tag t-mute">{GROUP[site.group]}</i></>}{d && <span className="mt">{d}</span>}</div>
            </li>
          ))}
        </ul>
      </div>
    </details>
  )
}

export default function Checks() {
  const [run, setRun] = useState<CheckRun | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/admin/checks', { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`)
        setRun(j.run ?? null)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
  }, [])
  if (err) return <div className="note">تعذّر تحميل الفحص: {err}</div>
  if (run === undefined) return <div className="note">جارٍ التحميل…</div>
  if (!run || !run.sites.length) return <div className="note">لم يُرفع أي فحص بعد. يظهر هنا آخر فحص حين يُشغَّل الفاحص.</div>
  return <Glance run={run} />
}

function Glance({ run }: { run: CheckRun }) {
  const [who, setWho] = useState<Who>('all')
  const [full, setFull] = useState<'sites' | 'problems' | null>(null)
  const groups = useMemo(() => (['ours', 'zyda', 'mnasati'] as const).filter((g) => run.sites.some((s) => s.group === g)), [run])
  const sites = useMemo(() => run.sites.filter((s) => who === 'all' || s.group === who).sort((a, b) => a.overall - b.overall), [run, who])
  const problems = useMemo(() => problemsOf(sites), [sites])
  const ours = useMemo(() => run.sites.filter((s) => s.group === 'ours'), [run])
  const ourProblems = useMemo(() => problemsOf(ours), [ours])
  const rivals = groups.filter((g) => g !== 'ours')

  const head = (
    <div className="qc-head">
      <h2>الفحص</h2>
      <span className="mt">آخر فحص {when(run.at)} · <span className="num">{run.sites.length}</span> موقعًا</span>
    </div>
  )

  if (full) {
    return (
      <div className="qc">
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        {head}
        <button className="btn sm ghost qc-back" onClick={() => setFull(null)}>← النظرة السريعة</button>
        {groups.length > 1 && (
          <div className="chips" role="group" aria-label="أي المواقع">
            <button aria-pressed={who === 'all'} onClick={() => setWho('all')}>الكل <span className="num">{run.sites.length}</span></button>
            {groups.map((g) => (
              <button key={g} aria-pressed={who === g} onClick={() => setWho(g)}>{GROUP[g]} <span className="num">{run.sites.filter((s) => s.group === g).length}</span></button>
            ))}
          </div>
        )}
        <div className="qc-list">{full === 'sites' ? sites.map((s) => <SiteRow key={s.id} s={s} />) : problems.map((p) => <ProblemRow key={p.key} p={p} />)}</div>
      </div>
    )
  }

  const weak = [...ours].sort((a, b) => a.overall - b.overall)
  return (
    <div className="qc">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {head}
      <div className="qc-tiles">
        <div className="fstep"><div className={`v num qc-v ${tone(avg(ours))}`}>{avg(ours)}</div><div className="l">متوسط مواقعنا</div></div>
        {rivals.map((g) => {
          const xs = run.sites.filter((s) => s.group === g)
          return <div key={g} className="fstep"><div className={`v num qc-v ${tone(avg(xs))}`}>{avg(xs)}</div><div className="l">متوسط {GROUP[g]}</div></div>
        })}
        <div className="fstep"><div className="v num">{ours.filter((s) => s.overall < 85).length}</div><div className="l">من مواقعنا تحت 85</div></div>
        <div className="fstep"><div className="v num">{ours.reduce((a, s) => a + s.high, 0)}</div><div className="l">مشكلة عالية عندنا</div></div>
      </div>
      <div className="qc-two">
        <section>
          <h3>أضعف مواقعنا</h3>
          <div className="qc-list">{weak.slice(0, 5).map((s) => <SiteRow key={s.id} s={s} />)}</div>
          <button className="more" onClick={() => { setWho('all'); setFull('sites') }}>كل المواقع ({run.sites.length}) ←</button>
        </section>
        <section>
          <h3>أهم مشاكلنا</h3>
          {ourProblems.length > 0
            ? <div className="qc-list">{ourProblems.slice(0, 5).map((p) => <ProblemRow key={p.key} p={p} />)}</div>
            : <div className="empty">لا مشكلة عالية ولا متوسطة في مواقعنا.</div>}
          {ourProblems.length > 0 && <button className="more" onClick={() => { setWho('ours'); setFull('problems') }}>كل المشاكل ({ourProblems.length}) ←</button>}
        </section>
      </div>
    </div>
  )
}

const CSS = `
.ls .qc{display:grid;gap:10px;min-width:0}
.ls .qc-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.ls .qc-head h2{margin:0;font-size:17px;font-weight:700}
.ls .qc-head .mt,.ls .qc .mt{color:var(--muted);font-size:12px}
.ls .qc .chips{margin:0}
.ls .qc-list{display:grid;gap:6px}
.ls .qc-row{background:var(--surface);border:1px solid var(--line);border-radius:12px;min-width:0}
.ls .qc-row>summary{list-style:none;display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:9px 12px;cursor:pointer;border-radius:12px}
.ls .qc-row>summary::-webkit-details-marker{display:none}
.ls .qc-row>summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.ls .qc-nm{min-width:0;display:grid}
.ls .qc-nm .nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ls .qc-nm .mt{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ls .qc-nm .mt .tag{font-size:10.5px;padding:0 7px}
.ls .qc-score{min-width:38px;height:30px;border-radius:9px;display:grid;place-items:center;font-size:14px;font-weight:700;background:var(--c-bg);color:var(--c)}
.ls .qc-score.sm{min-width:32px;height:24px;font-size:12.5px;border-radius:7px}
.ls .qc-cnt{display:flex;gap:4px;align-items:center}
.ls .qc-cnt .tag{font-style:normal}
.ls .qc-chev{width:16px;height:16px;stroke:var(--muted);fill:none;stroke-width:2;transition:transform .18s ease}
.ls .qc-row[open]>summary .qc-chev{transform:rotate(180deg)}
.ls .qc-row[open]>summary{border-bottom:1px solid var(--line);border-radius:12px 12px 0 0}
.ls .qc-body{padding:10px 12px 12px;display:grid;gap:10px;min-width:0}
.ls .qc-gates{display:flex;flex-wrap:wrap;gap:6px}
.ls .qc-gate{display:inline-flex;gap:6px;align-items:center;border-radius:8px;padding:3px 8px;font-size:12px;background:var(--sunk)}
.ls .qc-gate b{color:var(--c)}
.ls .qc-shots{display:flex;gap:8px;align-items:flex-start}
.ls .qc-shots a{display:block;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--sunk);flex:none}
.ls .qc-shots img{display:block;width:100%;height:auto}
.ls .qc-shots .ph{width:104px}
.ls .qc-shots .lp{width:min(320px,calc(100% - 112px))}
.ls .qc-fl{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ls .qc-fl li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:start;background:var(--sunk);border-radius:9px;padding:7px 10px;font-size:13px}
.ls .qc-fl li b{font-weight:600}
.ls .qc-fl li .mt{display:block;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ls .qc-low>summary{cursor:pointer;font-size:12.5px;color:var(--muted);padding:2px 0}
.ls .qc-low[open]>summary{margin-bottom:6px}
.ls .qc-acts{display:flex;gap:6px}
.ls .qc-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.ls .qc-v{color:var(--c)}
.ls .qc-two{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.ls .qc-two h3{margin:0 0 6px;font-size:14px;font-weight:700}
.ls .qc-two .more{display:block;margin-top:4px}
.ls .qc-back{justify-self:start}
@media (min-width:1100px){.ls .qc-two{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){
  .ls .qc-cnt .tag{padding:2px 7px;font-size:11px}
  .ls .qc-row>summary{gap:8px;padding:8px 10px}
  .ls .qc-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ls .qc-fl li{font-size:12.5px}
}
@media (prefers-reduced-motion:reduce){.ls .qc-chev{transition:none}}
`
