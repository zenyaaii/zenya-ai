/**
 * How the QA scripts reach the database. With NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY set (a laptop's .env.local) they use the service
 * client; otherwise SUPABASE_ACCESS_TOKEN through the Supabase management API,
 * which is what a cloud session has (it has no service key).
 */
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/** The service client, or null when its key is not set. */
export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const { createClient } = require(path.join(ROOT, 'node_modules', '@supabase/supabase-js'))
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/**
 * SQL through the management API (rows back as JSON), or null when there is
 * no token. A 5xx from its gateway passes, so it is tried again; anything
 * else is ours to fix and throws.
 */
export function managementSql() {
  const token = process.env.SUPABASE_ACCESS_TOKEN
  if (!token) return null
  const ref = process.env.SUPABASE_PROJECT_REF || 'cacvmeykpljvdpypjviy'
  return async (query) => {
    for (let i = 0; ; i++) {
      const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
      })
      if (r.ok) return r.json()
      if (r.status < 500 || i === 4) throw new Error(`management API ${r.status}: ${(await r.text()).slice(0, 300)}`)
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i))
    }
  }
}

/** A value as a dollar-quoted SQL literal, its tag random and absent from the text. */
export function lit(s) {
  let t
  do t = `$q${crypto.randomBytes(5).toString('hex')}$`; while (s.includes(t))
  return `${t}${s}${t}`
}
