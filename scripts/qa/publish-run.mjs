#!/usr/bin/env node
/**
 * Puts a «فاحص بينون» run on the admin dashboard's «الفحص» tab
 * (public.qa_runs + public.qa_shots, supabase/migrations/20261202_qa_runs.sql).
 *
 *   node scripts/qa/publish-run.mjs <dir> [zyda=<dir> …] [--source scheduled] [--dry]
 *
 * Each <dir> is the --out folder of one scripts/qa/agent.mjs run. A bare
 * folder holds our own sites; `<group>=<dir>` a competitor's (zyda, mnasati).
 * A site the checker could not open is kept, as a site scoring 0 with the
 * error as its finding: a site that is down is the first thing to see.
 *
 * Writes with NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY when both
 * are set (on a laptop: node --env-file=.env.local …); otherwise with
 * SUPABASE_ACCESS_TOKEN through the Supabase management API, which is what a
 * cloud session has. Only the newest run keeps its shots (the tab shows no
 * other), and runs past KEEP_RUNS go.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const GROUPS = ['ours', 'zyda', 'mnasati']
const KEEP_SHOTS = 1 // the tab shows the newest run only
const KEEP_RUNS = 60

/* ── args ── */
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const DRY = argv.includes('--dry')
const SOURCE = opt('source', 'manual')
const runs = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--source')
  .map((a) => { const m = a.match(/^([a-z]+)=(.+)$/); return m ? { group: m[1], dir: m[2] } : { group: 'ours', dir: a } })
const die = (m) => { console.error(m); process.exit(1) }
if (!runs.length) die('usage: node scripts/qa/publish-run.mjs <dir> [zyda=<dir> …] [--source scheduled] [--dry]')
if (!['manual', 'scheduled'].includes(SOURCE)) die(`--source is manual or scheduled, not «${SOURCE}»`)
for (const r of runs) {
  if (!GROUPS.includes(r.group)) die(`unknown group «${r.group}» (${GROUPS.join(', ')})`)
  if (!fs.existsSync(path.join(r.dir, 'summary.json'))) die(`${r.dir}: no summary.json, so not a checker run folder`)
}

/* ── shots: the first screen only (the checker's shots run the whole page),
   the phone at its own width, the laptop at half ── */
const SCREEN = { 390: 844, 1440: 900 }
let sharp = null
try { sharp = require(path.join(ROOT, 'node_modules', 'sharp')) } catch { /* no shots then: a whole page is too big to keep */ }
async function firstScreen(file, width) {
  if (!sharp) return null
  try {
    const img = sharp(fs.readFileSync(file))
    const { width: w = width, height: h = SCREEN[width] } = await img.metadata()
    const top = img.extract({ left: 0, top: 0, width: Math.min(w, width), height: Math.min(h, SCREEN[width]) })
    return await (width > 400 ? top.resize({ width: 720 }) : top).jpeg({ quality: 60, mozjpeg: true }).toBuffer()
  } catch { return null }
}

/* ── read the runs (the CheckSite shape in components/dashboard/admin/Checks.tsx) ── */
const safe = (s) => String(s).replace(/[^a-z0-9._-]+/gi, '_').slice(0, 80) // as agent.mjs names its files
const sites = []
const shots = []
let at = ''
for (const { group, dir } of runs) {
  const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8'))
  if (summary.generatedAt > at) at = summary.generatedAt
  for (const row of summary.results || []) {
    if (sites.some((s) => s.id === row.id)) die(`${row.id} is in two runs`)
    if (row.error) {
      sites.push({
        id: row.id, name: row.name || row.id, url: row.url, group, overall: 0, gates: {}, high: 1, medium: 0,
        findings: [{ g: '4', s: 'high', t: 'لم يفتح الموقع للفاحص', d: String(row.error).slice(0, 220) }],
      })
      continue
    }
    const file = path.join(dir, `${safe(row.id)}.json`)
    const d = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : row
    const findings = (d.findings || []).map((x) => ({ g: String(x.gate), s: x.severity, t: x.title, d: String(x.detail || '').slice(0, 220) }))
    sites.push({
      id: d.id, name: d.name || d.id, url: d.url, group, overall: d.overall, gates: d.gates,
      high: findings.filter((x) => x.s === 'high').length, medium: findings.filter((x) => x.s === 'medium').length,
      images: d.images ?? null, colors95: d.colorStats?.colors95 ?? null, palette: d.paletteSource ?? null,
      reach: d.reach ?? null, findings,
    })
    for (const w of [390, 1440]) {
      const p = (d.pages || []).find((x) => x.width === w && x.shot)
      const src = p && path.join(dir, 'shots', p.shot)
      const jpeg = src && fs.existsSync(src) ? await firstScreen(src, w) : null
      if (jpeg) shots.push({ site: d.id, width: w, jpeg: jpeg.toString('base64') })
    }
  }
}
if (!sites.length) die('no sites in these runs')
const kb = (n) => `${Math.round(n / 1024)} KB`
const json = JSON.stringify(sites)
console.log(`${sites.length} مواقع (${GROUPS.map((g) => [g, sites.filter((s) => s.group === g).length]).filter(([, n]) => n).map(([g, n]) => `${g} ${n}`).join(' · ')}), ${shots.length} لقطة · ${kb(json.length)} + ${kb(shots.reduce((a, s) => a + s.jpeg.length, 0))} · ${at}`)
if (DRY) process.exit(0)

/* ── write ── */
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN
const REF = process.env.SUPABASE_PROJECT_REF || 'cacvmeykpljvdpypjviy'
let runId

if (URL_ && KEY) {
  const { createClient } = require(path.join(ROOT, 'node_modules', '@supabase/supabase-js'))
  const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.from('qa_runs').insert({ at, source: SOURCE, sites }).select('id').single()
  if (error) die(`qa_runs: ${error.message}`)
  runId = data.id
  for (const s of shots) {
    const { error: e } = await db.from('qa_shots').insert({ run_id: runId, site_id: s.site, width: s.width, jpeg: s.jpeg })
    if (e) console.warn(`shot ${s.site} ${s.width}: ${e.message}`)
  }
  const { data: newest } = await db.from('qa_runs').select('id').order('at', { ascending: false }).limit(KEEP_RUNS)
  const ids = (newest || []).map((r) => r.id)
  if (ids.length) {
    await db.from('qa_shots').delete().not('run_id', 'in', `(${ids.slice(0, KEEP_SHOTS).join(',')})`)
    if (ids.length >= KEEP_RUNS) await db.from('qa_runs').delete().not('id', 'in', `(${ids.join(',')})`)
  }
} else if (TOKEN) {
  // The management API takes SQL, not rows: every value goes in as a
  // dollar-quoted literal whose tag is random and absent from the text.
  const lit = (s) => { let t; do t = `$q${crypto.randomBytes(5).toString('hex')}$`; while (s.includes(t)); return `${t}${s}${t}` }
  const sql = async (query) => {
    for (let i = 0; ; i++) {
      const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
        method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
      })
      if (r.ok) return r.json()
      // 5xx from the API's gateway is passing; anything else is ours to fix.
      if (r.status < 500 || i === 4) die(`management API ${r.status}: ${(await r.text()).slice(0, 300)}`)
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i))
    }
  }
  const [row] = await sql(`insert into public.qa_runs (at, source, sites) values (${lit(at)}::timestamptz, ${lit(SOURCE)}, ${lit(json)}::jsonb) returning id`)
  runId = row.id
  for (const s of shots) {
    await sql(`insert into public.qa_shots (run_id, site_id, width, jpeg) values ('${runId}', ${lit(s.site)}, ${s.width}, ${lit(s.jpeg)}) on conflict do nothing`)
  }
  await sql(`delete from public.qa_shots where run_id not in (select id from public.qa_runs order by at desc limit ${KEEP_SHOTS});
    delete from public.qa_runs where id not in (select id from public.qa_runs order by at desc limit ${KEEP_RUNS});`)
} else {
  die('Set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_ACCESS_TOKEN')
}
console.log(`تم: الفحص ${runId} في تبويب «الفحص».`)
