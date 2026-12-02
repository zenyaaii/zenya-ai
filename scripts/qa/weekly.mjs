#!/usr/bin/env node
/**
 * The weekly «فاحص بينون» run behind the admin «الفحص» tab (Anas, 2026-12-02):
 * every published site on a buildable template, then the six Zyda sites in
 * targets/zyda.json, then publish-run.mjs puts both on the tab.
 *
 *   node scripts/qa/weekly.mjs [--out <dir>] [--limit <n>] [--dry]
 *
 * Free: no AI and no Google Places, only page visits. About 30 minutes for
 * 110 sites at concurrency 4. Reads and writes the database the way
 * supabase.mjs says (the service key, or SUPABASE_ACCESS_TOKEN in a cloud
 * session). --dry runs the checker and stops before publishing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { serviceClient, managementSql } from './supabase.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const OUT = path.resolve(opt('out', path.join(ROOT, 'qa-report', `weekly-${new Date().toISOString().slice(0, 10)}`)))
const LIMIT = Number(opt('limit', 0)) || 0
// Storefront is a «قريبًا» template (Anas 2026-11-27): not checked.
const TEMPLATES = ['services', 'wellness', 'restaurant']

/* ── our sites: every published one on a buildable template ── */
let slugs
const db = serviceClient()
if (db) {
  const { data, error } = await db.from('themes').select('slug').eq('is_published', true).not('slug', 'is', null).in('template_type', TEMPLATES).order('published_at')
  if (error) throw new Error(`themes: ${error.message}`)
  slugs = data.map((r) => r.slug)
} else {
  const sql = managementSql()
  if (!sql) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_ACCESS_TOKEN')
  const rows = await sql(`select slug from public.themes where is_published and slug is not null and template_type in (${TEMPLATES.map((t) => `'${t}'`).join(',')}) order by published_at`)
  slugs = rows.map((r) => r.slug)
}
if (LIMIT) slugs = slugs.slice(0, LIMIT)
if (!slugs.length) throw new Error('no published sites found')
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'ours.json'), JSON.stringify(slugs.map((slug) => ({ slug }))))
let zyda = JSON.parse(fs.readFileSync(path.join(HERE, 'targets', 'zyda.json'), 'utf8'))
if (LIMIT) zyda = zyda.slice(0, Math.max(1, Math.ceil(LIMIT / 10)))
fs.writeFileSync(path.join(OUT, 'zyda.json'), JSON.stringify(zyda))
console.log(`«الفحص» الأسبوعي: ${slugs.length} من مواقعنا و${zyda.length} من زيدا → ${OUT}`)

/* ── check, then publish ── */
const node = (args) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' })
node([path.join(HERE, 'agent.mjs'), '--sites', path.join(OUT, 'ours.json'), '--concurrency', '4', '--out', path.join(OUT, 'ours')])
node([path.join(HERE, 'agent.mjs'), '--sites', path.join(OUT, 'zyda.json'), '--concurrency', '3', '--out', path.join(OUT, 'zyda')])
const failed = JSON.parse(fs.readFileSync(path.join(OUT, 'ours', 'summary.json'), 'utf8')).results.filter((r) => r.error).map((r) => r.id)
if (failed.length) console.log(`لم تُفتح ${failed.length}: ${failed.join(', ')}`)
if (argv.includes('--dry')) process.exit(0)
node([path.join(HERE, 'publish-run.mjs'), path.join(OUT, 'ours'), `zyda=${path.join(OUT, 'zyda')}`, '--source', 'scheduled'])
