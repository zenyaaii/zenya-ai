import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { authEmail, verifyHookSignature, type AuthEmailKind } from '@/lib/auth-emails'

/**
 * Supabase Auth "Send Email" hook. When the hook is on, Supabase stops sending
 * its own login emails and posts each one here; we build it in the Beynoun
 * frame and send it through Resend with the brand pictures inside the email.
 *
 * Env: SEND_EMAIL_HOOK_SECRET — the secret Supabase shows for the hook
 * ("v1,whsec_…"). Without it every call is refused, so the hook cannot be
 * switched on by accident.
 */
export const dynamic = 'force-dynamic'

const KINDS: Record<string, AuthEmailKind> = {
  signup: 'signup',
  recovery: 'recovery',
  magiclink: 'magiclink',
  email: 'magiclink',
  invite: 'invite',
  email_change: 'email_change',
  reauthentication: 'reauthentication',
}

export async function POST(req: NextRequest) {
  const raw = await req.text()
  const secret = process.env.SEND_EMAIL_HOOK_SECRET || ''
  if (!verifyHookSignature(raw, req.headers, secret)) {
    return NextResponse.json({ error: { http_code: 401, message: 'bad signature' } }, { status: 401 })
  }

  let body: any
  try { body = JSON.parse(raw) } catch { return NextResponse.json({ error: { http_code: 400, message: 'bad json' } }, { status: 400 }) }
  const user = body?.user || {}
  const d = body?.email_data || {}
  const kind = KINDS[d.email_action_type as string]
  // Notices we do not send (password-changed goes out from our own route).
  if (!kind) return NextResponse.json({})

  const siteUrl = d.site_url || 'https://beynoun.com'
  const sends: { to: string; tokenHash?: string; token?: string }[] = []
  if (kind === 'email_change') {
    // Supabase's names are crossed on purpose (its docs): the CURRENT address
    // gets token_hash_new, the NEW address gets token_hash.
    if (d.token_hash_new && user.email) sends.push({ to: user.email, tokenHash: d.token_hash_new, token: d.token })
    if (d.token_hash && user.new_email) sends.push({ to: user.new_email, tokenHash: d.token_hash, token: d.token_new })
    if (!sends.length && (user.new_email || user.email)) sends.push({ to: user.new_email || user.email, tokenHash: d.token_hash || d.token_hash_new })
  } else {
    sends.push({ to: user.email, tokenHash: d.token_hash, token: d.token })
  }

  for (const s of sends) {
    const mail = authEmail(kind, { siteUrl, tokenHash: s.tokenHash, token: s.token, email: user.email, newEmail: user.new_email })
    const r = await sendEmail({ to: s.to, subject: mail.subject, text: mail.text, html: mail.html, tags: [{ name: 'kind', value: `auth_${kind}` }] })
    if (!r.ok) {
      console.error('[auth-email] send failed', kind, r)
      return NextResponse.json({ error: { http_code: 500, message: 'send failed' } }, { status: 500 })
    }
  }
  return NextResponse.json({})
}
