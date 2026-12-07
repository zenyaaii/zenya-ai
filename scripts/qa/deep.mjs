#!/usr/bin/env node
/**
 * The deep «الفحص» (Anas, 2026-12-07; replaces the weekly run over every
 * customer site): every two weeks, the SYSTEM is used the way a new customer
 * uses it, once per live niche, and every result is looked at by hand.
 *
 * Per niche: a real business (a different one each run, from the leads list)
 * goes through the live wizard with its own links (build-run.mjs), the site
 * that comes out is published from the owner's account the way the dashboard
 * does, then used like a visitor (hands.mjs: every screen, every button,
 * every page change timed, a booking to the end) and measured page by page
 * (site-pages.mjs). Then the owner's side: the editor of that site and the
 * dashboard. Then beynoun.com itself. At the end every test site is deleted.
 *
 * It does not judge: it collects. The session that runs it reads summary.json,
 * LOOKS at the screenshots, decides whether each design fits its niche, tries
 * what is new since the last run (changes.txt), and writes the ranked report.
 * docs/qa-agent.md «The deep check» says how.
 *
 *   node scripts/qa/deep.mjs [--force] [--only barber,cafe] [--out dir] [--no-build]
 *
 * Costs money (Google Places, Apify, and the AI of the restaurant and
 * «خدمة أخرى» builds): about $1.3 a run. Without --force it runs only on the
 * fortnight it is due (counted from 2026-12-07), so a weekly schedule fires
 * it every other Monday.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { signIn, cleanup } from './qa-account.mjs'
import { launch, newContext } from './shared.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const BASE = 'https://beynoun.com'
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const today = new Date().toISOString().slice(0, 10)
const OUT = path.resolve(opt('out', path.join(ROOT, 'qa-report', `deep-${today}`)))
const LEADS = process.env.QA_LEADS || '/mnt/project-files/leads/arab-200/leads.json'

const DAY = 86400000
const since = Math.floor((Date.parse(today) - Date.parse('2026-12-07')) / DAY)
const run = Math.floor(since / 14)
if (!argv.includes('--force') && Math.floor(since / 7) % 2 !== 0) {
  console.log(`تم: الفحص العميق ليس موعده هذا الأسبوع (كل أسبوعين، القادم ${new Date(Date.parse(today) + 7 * DAY).toISOString().slice(0, 10)}).`)
  process.exit(0)
}

// Every niche a customer can pick today (gym paused, photo studio hidden: Anas 2026-11/12).
const NICHES = [
  { id: 'restaurant', name: 'مطعم', path: '/theme/new/restaurant', pick: 'مطعم', kind: 'مطعم', tpl: 'restaurant' },
  { id: 'cafe', name: 'مقهى', path: '/theme/new/restaurant', pick: 'مقهى', kind: 'كافيه', tpl: 'restaurant' },
  { id: 'sweets', name: 'حلويات ومخبز', path: '/theme/new/restaurant', pick: 'حلويات ومخبز', kind: 'حلويات', tpl: 'restaurant' },
  { id: 'barber', name: 'صالون حلاقة', path: '/theme/new/services?kind=barber', kind: 'صالون حلاقة', tpl: 'services' },
  { id: 'beauty', name: 'مركز تجميل', path: '/theme/new/wellness', pick: 'مركز تجميل', kind: 'مركز تجميل', tpl: 'services' },
  { id: 'spa', name: 'سبا ومساج', path: '/theme/new/wellness', pick: 'سبا ومساج', kind: 'مركز تجميل', offset: 3, tpl: 'services' },
  { id: 'car', name: 'ورشة سيارات', path: '/theme/new/services?kind=car', kind: 'صيانة سيارات', tpl: 'services' },
  { id: 'other', name: 'خدمة أخرى', path: '/theme/new/services?kind=other', kind: 'عيادة أسنان', service: 'تنظيف الأسنان', tpl: 'services' },
].filter((n) => !opt('only') || opt('only').split(',').includes(n.id))
const OWN_PAGES = ['/', '/templates', '/pricing', '/features', '/about', '/faq', '/contact', '/login', '/theme/new']

fs.mkdirSync(OUT, { recursive: true })
const node = (script, args, label) => {
  console.log(`\n── ${label}`)
  try { execFileSync(process.execPath, [path.join(HERE, script), ...args], { cwd: ROOT, stdio: 'inherit', timeout: 20 * 60000 }); return true }
  catch (e) { console.log(`  ✗ ${label}: ${String(e.message).split('\n')[0]}`); return false }
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }

// what changed on the site since the last deep run: the session tries these first
try {
  const log = execFileSync('git', ['log', '--since=15 days ago', '--no-merges', '--pretty=%h %ad %s', '--date=short', 'origin/main'], { cwd: ROOT, encoding: 'utf8' })
  fs.writeFileSync(path.join(OUT, 'changes.txt'), log)
  console.log(`ما تغيّر منذ آخر فحص: ${log.trim().split('\n').filter(Boolean).length} تغييرًا → changes.txt`)
} catch { /* a shallow clone: the session reads the PR list instead */ }

const STATE = path.join(OUT, 'state.json')
await signIn(STATE)
fs.chmodSync(STATE, 0o600)
const leftover = await cleanup(STATE)
if (leftover.length) console.log(`حُذفت ${leftover.length} مواقع فحص قديمة`)

const leads = readJson(LEADS) || []
const summary = { at: new Date().toISOString(), run, niches: [], owner: [], own: [] }

/** Publishes a built site the way the dashboard does; returns its public address and the time it took. */
async function publish(themeId, slug) {
  const browser = await launch()
  try {
    const ctx = await newContext(browser, 1440, { storageState: STATE })
    const t = Date.now()
    const r = await ctx.request.post(`${BASE}/api/themes/${themeId}/publish`, { data: { slug }, timeout: 60000 })
    return { status: r.status(), ms: Date.now() - t, url: `https://${slug}.beynoun.com`, answer: (await r.text()).slice(0, 200) }
  } finally { await browser.close() }
}

if (!argv.includes('--no-build')) for (const n of NICHES) {
  const pool = leads.filter((l) => l.kind === n.kind && l.maps)
  const lead = pool.length ? pool[(run + (n.offset || 0)) % pool.length] : null
  const dir = path.join(OUT, n.id)
  const rec = { niche: n.id, name: n.name, business: lead ? `${lead.name} · ${lead.city || ''}` : null }
  summary.niches.push(rec)
  if (!lead) { rec.error = 'لا يوجد نشاط حقيقي لهذا النيش في قائمة العملاء المحتملين'; console.log(`✗ ${n.name}: ${rec.error}`); continue }
  const ig = /instagram\.com\/([A-Za-z0-9._]+)/.exec(lead.social || '')?.[1]
  const args = ['--storage', STATE, '--wizard', 'new-' + n.id, '--path', n.path, '--maps', lead.maps, '--out', path.join(dir, 'build')]
  if (n.pick) args.push('--pick', n.pick)
  if (ig) args.push('--ig', ig)
  if (n.service) args.push('--service', n.service)
  node('build-run.mjs', args, `${n.name}: البناء من روابط «${lead.name}»`)
  const b = readJson(path.join(dir, 'build', 'run.json'))
  rec.build = b ? { totalS: b.totalS, linkRead: { google: b.linkRead?.google?.ms, social: b.linkRead?.social?.ms }, final: b.final, findings: b.findings, typed: b.typed } : null
  const themeId = /\/preview\/[a-z]+\/([0-9a-f-]{36})/.exec(b?.final?.url || '')?.[1]
  if (!themeId) { rec.error = b?.final?.error || 'لم يُبنَ الموقع'; continue }
  rec.themeId = themeId
  rec.preview = `${BASE}/preview/${n.tpl}/${themeId}`

  // the owner publishes it, then a visitor uses it
  const pub = await publish(themeId, `qa-${n.id}-${today.slice(5).replace('-', '')}-${run}`)
  rec.publish = pub
  console.log(`  نشر: ${pub.status} في ${pub.ms} م.ث → ${pub.url}`)
  const site = pub.status === 200 ? pub.url : rec.preview
  if (pub.status === 200) await new Promise((ok) => setTimeout(ok, 8000)) // the address answers a few seconds after
  node('hands.mjs', ['--url', site, '--out', path.join(dir, 'visitor'), '--booking', '--max', '30', ...(pub.status === 200 ? [] : ['--storage', STATE])], `${n.name}: زائر يستعمل الموقع`)
  node('site-pages.mjs', ['--url', rec.preview, '--storage', STATE, '--out', path.join(dir, 'pages')], `${n.name}: كل صفحات الموقع`)
  // the owner's side: the editor of this very site
  node('hands.mjs', ['--url', `${rec.preview}/edit`, '--storage', STATE, '--out', path.join(dir, 'editor'), '--max', '25'], `${n.name}: المالك في المحرّر`)
  rec.visitor = readJson(path.join(dir, 'visitor', 'hands.json'))?.findings || null
  rec.editor = readJson(path.join(dir, 'editor', 'hands.json'))?.findings || null
  rec.pages = readJson(path.join(dir, 'pages', 'pages.json')) ? 'pages/pages.json' : null
}

// the owner's dashboard, once, with the sites of this run still in it
for (const p of ['/dashboard', '/dashboard/sites', '/dashboard/bookings', '/dashboard/settings']) {
  const d = path.join(OUT, 'owner', p.replace(/\//g, '_').replace(/^_/, '') || 'home')
  node('hands.mjs', ['--url', BASE + p, '--storage', STATE, '--out', d, '--max', '25'], `لوحة العميل ${p}`)
  summary.owner.push({ page: p, findings: readJson(path.join(d, 'hands.json'))?.findings || null })
}

// beynoun.com itself, as a visitor who has not signed up yet
for (const p of OWN_PAGES) {
  const d = path.join(OUT, 'beynoun', p === '/' ? 'home' : p.replace(/\//g, '_').replace(/^_/, ''))
  node('hands.mjs', ['--url', BASE + p, '--out', d, '--max', '30'], `بينون ${p}`)
  summary.own.push({ page: p, findings: readJson(path.join(d, 'hands.json'))?.findings || null })
}

const gone = await cleanup(STATE)
summary.deleted = gone
fs.rmSync(STATE, { force: true })
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1))

const all = [...summary.niches.flatMap((n) => [...(n.build?.findings || []), ...(n.visitor || []), ...(n.editor || [])]), ...summary.owner.flatMap((o) => o.findings || []), ...summary.own.flatMap((o) => o.findings || [])]
const high = all.filter((f) => f.severity === 'high').length
const built = summary.niches.filter((n) => n.themeId).length
console.log(`\nتم: الفحص العميق — بُني ${built} من ${summary.niches.length} نيشات، ${all.length} ملاحظة (${high} عالية)، حُذفت ${gone.filter((g) => g.status === 200).length} مواقع فحص → ${OUT}`)
