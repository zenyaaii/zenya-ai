#!/usr/bin/env node
/**
 * The «فاحص بينون» test account (Anas, 2026-12-07): team+qa@beynoun.com, a
 * free account whose site limit was raised so the deep check can build one
 * site per niche. No password is stored anywhere: every run sets a fresh one
 * through the management API, signs in with it on beynoun.com like a person,
 * and keeps only the browser state for that run.
 *
 *   node scripts/qa/qa-account.mjs signin <state.json>
 *   node scripts/qa/qa-account.mjs cleanup <state.json>   deletes every site of the test account
 */
import fs from 'node:fs'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { launch, newContext } from './shared.mjs'
import { managementSql, lit } from './supabase.mjs'

export const QA_EMAIL = 'team+qa@beynoun.com'
export const QA_USER = '7c94e260-7041-4582-9a24-58060647be32'
const BASE = process.env.QA_BASE || 'https://beynoun.com'

/** Signs the test account in on the live site; writes the browser state to `out`. */
export async function signIn(out) {
  const sql = managementSql()
  if (!sql) throw new Error('SUPABASE_ACCESS_TOKEN is not set')
  const pw = crypto.randomBytes(18).toString('base64url')
  const rows = await sql(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()),
    encrypted_password = extensions.crypt(${lit(pw)}, extensions.gen_salt('bf'))
    where id = ${lit(QA_USER)} and email = ${lit(QA_EMAIL)} returning id`)
  if (!rows.length) throw new Error('test account not found')
  const browser = await launch()
  try {
    const ctx = await newContext(browser, 1440)
    const page = await ctx.newPage()
    await page.goto(BASE + '/login', { waitUntil: 'networkidle', timeout: 90000 })
    await page.locator('input[name=email]:visible').fill(QA_EMAIL)
    await page.locator('input[name=password]:visible').fill(pw)
    const res = page.waitForResponse((r) => /auth\/v1\/token/.test(r.url()), { timeout: 30000 }).catch(() => null)
    await page.locator('button[type=submit]:visible').first().click()
    const r = await res
    if (!r || r.status() !== 200) throw new Error(`sign-in failed: ${r ? r.status() : 'no answer'}`)
    await page.waitForURL(/\/dashboard|\/theme|\/templates/, { timeout: 30000 }).catch(() => {})
    await ctx.storageState({ path: out })
  } finally { await browser.close() }
  return out
}

/** Every site the test account holds, deleted through the app as its owner would (with its pictures). */
export async function cleanup(state) {
  const sql = managementSql()
  const themes = await sql(`select id, slug from public.themes where user_id = ${lit(QA_USER)}`)
  if (!themes.length) return []
  const browser = await launch()
  const gone = []
  try {
    const ctx = await newContext(browser, 1440, { storageState: state })
    for (const t of themes) {
      const r = await ctx.request.delete(`${BASE}/api/themes/${t.id}?deleteImages=1`).catch((e) => ({ status: () => String(e.message) }))
      gone.push({ id: t.id, slug: t.slug, status: r.status() })
    }
  } finally { await browser.close() }
  return gone
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, file] = process.argv.slice(2)
  if (!file || !['signin', 'cleanup'].includes(cmd)) { console.error('usage: signin|cleanup <state.json>'); process.exit(2) }
  if (cmd === 'signin') { await signIn(file); console.log('signed in →', file) }
  else { const g = await cleanup(file); console.log(`deleted ${g.filter((x) => x.status === 200).length}/${g.length}`, JSON.stringify(g)) }
  fs.chmodSync(file, 0o600)
}
