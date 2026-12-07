import { test, expect } from '@playwright/test'
import {
  domainPurchasedEmail,
  domainRefundEmail,
  paymentReceiptEmail,
  domainExpiringEmail,
  accountDeletedEmail,
  announcementEmail,
  welcomeEmail,
  trialReminderEmail,
  quotaReachedEmail,
  hostingExpiringEmail,
  passwordChangedEmail,
  paymentFailedEmail,
  subscriptionEndedEmail,
  sitePublishedEmail,
  domainLiveEmail,
} from '../../../lib/email'

// Every transactional email must render: Arabic + RTL, real injected data, a
// subject, and NO unresolved template artifacts (undefined / NaN / ${ / [object]).

type Rendered = { subject: string; text: string; html: string }

const ARABIC = /[؀-ۿ]/
const BROKEN = /undefined|NaN|\[object Object\]|\$\{/

function assertClean(r: Rendered, mustContain: string[]) {
  expect(r.subject, 'subject').toBeTruthy()
  expect(r.subject).toMatch(ARABIC)
  expect(r.text, 'text').toBeTruthy()
  expect(r.html, 'html').toContain('dir="rtl"')
  expect(r.html).toContain('lang="ar"')
  expect(r.html).toMatch(ARABIC)
  for (const needle of mustContain) {
    expect(r.html, `html should contain "${needle}"`).toContain(needle)
  }
  // No leaked template internals anywhere the user would see.
  expect(r.subject, 'subject clean').not.toMatch(BROKEN)
  expect(r.text, 'text clean').not.toMatch(BROKEN)
  expect(r.html, 'html clean').not.toMatch(BROKEN)
  // Nobody reads noreply@; every "write to us" points at a real inbox.
  expect(r.html, 'no noreply contact').not.toContain('noreply@')
  expect(r.text, 'no noreply contact').not.toContain('noreply@')
}

test('domain purchased email', () => {
  assertClean(
    domainPurchasedEmail({
      domain: 'matjari.com',
      years: 1,
      expiresAt: '2027-07-08T00:00:00Z',
      manageUrl: 'https://beynoun.com/dashboard/sites',
    }),
    ['matjari.com']
  )
})

test('domain refund email', () => {
  assertClean(
    domainRefundEmail({ domain: 'matjari.com', amountUsd: 17.99, manageUrl: 'https://beynoun.com' }),
    ['matjari.com', '17.99']
  )
})

test('payment receipt — each plan renders with the amount', () => {
  for (const plan of ['onetime', 'starter', 'pro', 'hosting'] as const) {
    assertClean(
      paymentReceiptEmail({
        plan,
        amountCents: 2499,
        taxCents: 375,
        currency: 'usd',
        country: 'SA',
        receiptNumber: 'ABCD-1234',
        dateIso: '2026-07-08T00:00:00Z',
        manageUrl: 'https://beynoun.com/dashboard',
      }),
      ['ABCD-1234']
    )
  }
})

test('domain expiring email', () => {
  const r = domainExpiringEmail({
    domain: 'matjari.com',
    daysUntil: 7,
    renewUrl: 'https://beynoun.com/dashboard/sites',
    retailUsd: 17.99,
  })
  assertClean(r, ['matjari.com', '17.99'])
})

test('account deleted email', () => {
  const r = accountDeletedEmail({ email: 'user@example.com' })
  assertClean(r, [])
})

test('announcement email', () => {
  assertClean(announcementEmail(), [])
})

test('welcome email — named and anonymous', () => {
  assertClean(welcomeEmail({ firstName: 'محمد', trialLimit: 2, manageUrl: 'https://beynoun.com/dashboard' }), ['محمد'])
  assertClean(welcomeEmail({}), [])
})

test('trial reminder email — pluralized remaining counts', () => {
  for (const remaining of [1, 2, 3]) {
    assertClean(trialReminderEmail({ firstName: 'سارة', remaining, manageUrl: 'https://beynoun.com/dashboard' }), ['سارة'])
  }
})

test('quota reached email', () => {
  assertClean(quotaReachedEmail({ firstName: 'محمد', trialLimit: 2, upgradeUrl: 'https://beynoun.com/pricing' }), ['محمد'])
  assertClean(quotaReachedEmail({ trialLimit: 1 }), [])
})

test('hosting expiring email — across the reminder window', () => {
  for (const daysUntil of [0, 1, 2, 5]) {
    assertClean(
      hostingExpiringEmail({
        firstName: 'سارة',
        daysUntil,
        endDate: '2026-08-01T00:00:00Z',
        manageUrl: 'https://beynoun.com/dashboard/billing',
      }),
      []
    )
  }
})

test('password changed email', () => {
  assertClean(passwordChangedEmail({ email: 'user@example.com' }), ['user@example.com'])
})

test('payment failed email — with and without a next attempt date', () => {
  assertClean(
    paymentFailedEmail({ firstName: 'محمد', planLabel: 'Pro', amountCents: 2499, currency: 'usd', nextAttemptIso: '2026-10-15T00:00:00Z' }),
    ['محمد', '$24.99', 'Pro']
  )
  assertClean(paymentFailedEmail({ planLabel: 'Starter', amountCents: 1499, currency: 'usd' }), ['$14.99'])
})

test('subscription ended email', () => {
  assertClean(subscriptionEndedEmail({ firstName: 'سارة', planLabel: 'Starter' }), ['سارة', 'Starter'])
})

test('site published email — carries the live link and escapes the name', () => {
  const r = sitePublishedEmail({ siteName: 'مطعم <b>الشام</b>', siteUrl: 'https://alsham.beynoun.com' })
  assertClean(r, ['https://alsham.beynoun.com', 'alsham.beynoun.com'])
  expect(r.html).not.toContain('<b>الشام</b>')
})

test('domain live email', () => {
  assertClean(domainLiveEmail({ domain: 'matjari.com' }), ['https://matjari.com'])
})

// ── 2026-12-07: pictures travel inside the email; colours survive dark mode ──
import { embedBrandImages } from '../../../lib/email'
import { authEmail, verifyHookSignature } from '../../../lib/auth-emails'
import crypto from 'crypto'

test('brand pictures are embedded as inline attachments', () => {
  const { html } = welcomeEmail({ firstName: 'محمد' })
  const out = embedBrandImages(html)
  expect(out.html).toContain('cid:beynoun-head')
  expect(out.html).toContain('cid:beynoun-foot')
  expect(out.html).not.toContain('https://beynoun.com/brand/email-')
  expect(out.attachments.map((a) => a.contentId).sort()).toEqual(['beynoun-foot', 'beynoun-head'])
})

test('every solid fill is also a background-image, and the button is paprika', () => {
  const { html } = welcomeEmail({})
  for (const m of html.matchAll(/background-color:(#[0-9A-Fa-f]{6})/g)) {
    expect(html).toContain(`linear-gradient(${m[1]},${m[1]})`)
  }
  expect(html).toContain('bgcolor="#E2532A"')
  expect(html).not.toContain('bgcolor="#F4EFE6" style="border-radius:999px')
})

test('copy: we build from a link, and the plain-text name carries its fatha', () => {
  const w = welcomeEmail({ firstName: 'محمد' })
  expect(w.html).toContain('رابطًا واحدًا')
  expect(w.html).not.toMatch(/اكتب فكرتك|ولّد/)
  expect(w.subject).toContain('بَـيْنون')
  expect(w.html).not.toMatch(/(?<![َـ])بينون/)
})

test('auth emails render with the right links', () => {
  const kinds = ['signup', 'recovery', 'magiclink', 'invite', 'email_change', 'reauthentication'] as const
  for (const k of kinds) {
    const m = authEmail(k, { siteUrl: 'https://beynoun.com/', tokenHash: 'abc123', token: '123456', email: 'a@b.co', newEmail: 'n@b.co' })
    assertClean(m, [])
    if (k === 'reauthentication') expect(m.html).toContain('123456')
    else expect(m.html).toContain(`https://beynoun.com/auth/callback?token_hash=abc123&amp;type=${k}`.replace('&amp;', '&'))
  }
})

test('send-email hook signature', () => {
  const secret = 'v1,whsec_' + Buffer.from('k'.repeat(32)).toString('base64')
  const raw = '{"x":1}', id = 'msg_1', ts = String(Math.floor(Date.now() / 1000))
  const sig = crypto.createHmac('sha256', Buffer.from('k'.repeat(32))).update(`${id}.${ts}.${raw}`).digest('base64')
  const h = (s: string) => new Headers({ 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': `v1,${s}` })
  expect(verifyHookSignature(raw, h(sig), secret)).toBe(true)
  expect(verifyHookSignature(raw + ' ', h(sig), secret)).toBe(false)
  expect(verifyHookSignature(raw, h(sig), '')).toBe(false)
})
