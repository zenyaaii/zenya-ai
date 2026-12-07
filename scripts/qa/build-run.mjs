#!/usr/bin/env node
/**
 * «فاحص بينون» — the paid run: one wizard, start to built site.
 *
 * wizard.mjs stops before anything costs money. This one does what an owner
 * does: pastes the real links of a real business (Google Maps, Instagram),
 * lets the wizard read them, confirms what it found, answers only what the
 * wizard still asks for, presses the final build button, and waits for the
 * built site. Then it opens that site on a phone and a laptop and measures it.
 *
 * Every call to /api/* is timed, and what the checker typed itself is listed,
 * so the report can say which answers came from the links and which did not.
 * It costs money (Google Places, Apify, and the AI for the wizards that
 * generate), and uses one of the account's builds. Run it only on a go.
 *
 *   node scripts/qa/build-run.mjs --storage state.json --wizard new-restaurant \
 *     --maps "https://www.google.com/maps/place/…" --ig handle [--pick مطعم] [--out dir]
 */
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, launch, newContext, probe, watch } from './shared.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d }
const BASE = arg('base', 'https://beynoun.com')
const STORAGE = arg('storage')
const WIZARD = arg('wizard')
const PATHS = {
  'new-restaurant': '/theme/new/restaurant',
  'new-barber': '/theme/new/services?kind=barber',
  'new-gym': '/theme/new/services?kind=gym',
  'new-beauty': '/theme/new/services?kind=beauty',
  'new-car': '/theme/new/services?kind=car',
  'new-photo': '/theme/new/services?kind=photo',
  'new-services': '/theme/new/services?kind=other',
  'new-wellness': '/theme/new/wellness',
}
const PATH = arg('path', PATHS[WIZARD])
if (!STORAGE || !PATH) { console.error('usage: --storage state.json --wizard ' + Object.keys(PATHS).join('|') + ' --maps url [--ig handle]'); process.exit(2) }
const MAPS = arg('maps', '')
const IG = arg('ig', '')
const FIRST_LINK = arg('first-link') // a link to try first (e.g. the ?cid= form), then replace with --maps
const SERVICE = arg('service', '') // «خدمة أخرى» reads no services from the links: the one service an owner types
const WIDTH = Number(arg('width', 390))
const REHEARSE = argv.includes('--rehearse') // everything up to the final button, without pressing it
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa-report', new Date().toISOString().slice(0, 10), 'paid', WIZARD)))
fs.mkdirSync(OUT, { recursive: true })
// What the checker types when the wizard still asks after reading the links. Kept plain and neutral:
// a story with no facts in it, an address only if Google gave none, a number no real person holds.
const TYPED = {
  phone: '+447700900123', email: 'qa-wizard@beynoun.com',
  name: arg('name', ''), city: arg('city', ''), cuisine: arg('cuisine', 'مأكولات متنوعة'),
  story: arg('story', 'مكان يحب ضيوفه، ويقدّم لهم ما يعرفون به كل يوم.'),
}

// a whole word, and NaN in its own case: «Hanan» is a reviewer, not a broken number
const leftIn = (text, x) => (/^[A-Za-z]+$/.test(x) ? new RegExp(`\\b${x}\\b`, x === 'NaN' ? '' : 'i').test(text) : text.toLowerCase().includes(x.toLowerCase()))
const PLACEHOLDERS = ['دار نُور', 'شارع غورو', 'الجميزة', 'reservations@restaurant.com', '555 0140', 'سامي خوري', 'فاحص', 'اختبار', 'lorem', 'undefined', 'NaN', '[object Object]', 'yourname']
const T0 = Date.now()
const sec = () => Math.round((Date.now() - T0) / 100) / 10
const timeline = []
const typed = []
const findings = []
const note = (what, extra = {}) => { const x = { t: sec(), what, ...extra }; timeline.push(x); console.log(`[${x.t}s] ${what}${extra.detail ? ' — ' + extra.detail : ''}`) }
const find = (severity, title, detail = '') => { findings.push({ severity, title, detail }); console.log(`  ! ${severity}: ${title}${detail ? ' — ' + detail : ''}`) }

const browser = await launch()
const ctx = await newContext(browser, WIDTH, { storageState: STORAGE })
const page = await ctx.newPage()
const net = watch(page)

// every /api call: path, status, how long, when
const api = []
const pending = new Map()
page.on('request', (r) => { if (/\/api\//.test(r.url())) pending.set(r, Date.now()) })
const done = async (r, failed) => {
  if (!pending.has(r)) return
  const t = pending.get(r); pending.delete(r)
  let status = 0
  try { status = failed ? 'failed: ' + (r.failure()?.errorText || '') : ((await r.response())?.status() ?? 0) } catch { /* gone */ }
  const u = new URL(r.url())
  api.push({ path: u.pathname, method: r.method(), status, ms: Date.now() - t, at: Math.round((t - T0) / 100) / 10 })
}
page.on('requestfinished', (r) => done(r, false))
page.on('requestfailed', (r) => done(r, true))
const busy = (re) => [...pending.keys()].some((r) => re.test(new URL(r.url()).pathname))
async function settle(re, max) {
  const t = Date.now()
  await page.waitForTimeout(1200)
  while (busy(re) && Date.now() - t < max) await page.waitForTimeout(500)
  return !busy(re)
}

async function stepState() {
  return page.evaluate(() => {
    const c = document.querySelector('.zb-count')?.textContent || ''
    const m = /(\d+)\s*من\s*(\d+)/.exec(c.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    return {
      n: m ? Number(m[1]) : 0, of: m ? Number(m[2]) : 0,
      title: document.querySelector('.zb-h2')?.textContent?.trim() || '',
      note: document.querySelector('.zb-nav-note')?.textContent?.trim() || '',
      last: !!document.querySelector('.zb-go'),
    }
  }).catch(() => ({ n: 0, of: 0, title: '', note: '', last: false }))
}
const stageText = () => page.evaluate(() => (document.querySelector('.zb-stage')?.innerText || '').replace(/\n{2,}/g, '\n').slice(0, 2500)).catch(() => '')

/** An input by its label: aria-label, or the .zb-lab of the label around it. */
async function inputBy(re) {
  for (const el of await page.$$('.zb-stage input, .zb-stage textarea')) {
    if (!(await el.isVisible().catch(() => false))) continue
    const l = await el.evaluate((e) => (e.getAttribute('aria-label') || '') + ' | ' + (e.closest('label')?.querySelector('.zb-lab')?.textContent || ''))
    if (re.test(l)) return el
  }
  return null
}

/** The visible fields of this step with their labels and values (what the links filled in). */
const fieldValues = () => page.evaluate(() => Array.from(document.querySelectorAll('.zb-stage label.zb-f')).map((l) => {
  const i = l.querySelector('input, textarea, select'); if (!i || i.type === 'file' || i.type === 'checkbox') return null
  return { label: (l.querySelector('.zb-lab')?.textContent || '').replace('*', '').trim(), value: i.value, required: !!l.querySelector('.zb-req') }
}).filter(Boolean)).catch(() => [])

/** Fill only the required fields the links left empty, as an owner would. */
async function fillRequired() {
  for (const cell of await page.$$('.zb-stage label.zb-f')) {
    if (!(await cell.$('.zb-req'))) continue
    const el = await cell.$('input, textarea')
    if (!el || !(await el.isVisible().catch(() => false))) continue
    const info = await el.evaluate((e) => ({ type: e.type, tag: e.tagName, value: e.value, label: (e.closest('label')?.querySelector('.zb-lab')?.textContent || '').replace('*', '').trim() }))
    if (info.value.trim() || info.type === 'file') continue
    const l = info.label
    const v = info.type === 'email' || /بريد/.test(l) ? TYPED.email
      : info.type === 'tel' || /هاتف|جوال|واتساب/.test(l) ? TYPED.phone
      : /مطبخ/.test(l) ? TYPED.cuisine
      : /مدينة/.test(l) ? TYPED.city || 'المدينة'
      : /عنوان/.test(l) ? 'العنوان كما في خرائط جوجل'
      : /^عن |قصة|نبذة/.test(l) || info.tag === 'TEXTAREA' ? TYPED.story
      : /اسم/.test(l) ? TYPED.name || 'الاسم'
      : null
    if (v == null) continue
    await el.fill(v)
    typed.push({ step: (await stepState()).title, label: l, value: v })
  }
}

async function confirmFound() {
  const t = page.locator('.zb-stage button.zb-toggle', { hasText: 'راجعت ما جلبناه' }).first()
  if (await t.isVisible().catch(() => false) && (await t.getAttribute('aria-pressed')) !== 'true') { await t.click(); typed.push({ step: 'check', label: 'تأكيد', value: 'راجعت ما جلبناه، وهو صحيح' }) }
}

/** The restaurant's menu step: wait for the reading, say «نعم» to the menu it found, or note that it found none. */
async function menuStep() {
  const out = { found: null, filledItems: 0, waitedS: 0 }
  const t = Date.now()
  const flipBusy = () => page.locator('.rw-flip[role=status]').isVisible().catch(() => false)
  while (await flipBusy() && Date.now() - t < 300000) await page.waitForTimeout(1000)
  out.waitedS = Math.round((Date.now() - t) / 1000)
  const ask = page.locator('.rw-ask')
  if (await ask.isVisible().catch(() => false)) {
    out.found = (await ask.locator('.rw-ask-h').textContent().catch(() => '')).trim()
    out.pages = await ask.locator('button[aria-label^="صورة القائمة"]').count().catch(() => 0)
    const yes = ask.locator('.rw-ask-yes')
    if (await yes.isDisabled().catch(() => false)) {
      const all = ask.locator('button', { hasText: 'الكل' }).first()
      if (await all.isVisible().catch(() => false)) await all.click()
      else {
        // one page has no «اختر الكل» bar: an owner taps the page itself, as the hint under «نعم» says
        const pages = ask.locator('button[aria-label^="صورة القائمة"]')
        out.hint = (await ask.locator('.rw-ask-p[role=status]').textContent().catch(() => '')).trim() || null
        for (let i = 0; i < (await pages.count().catch(() => 0)); i++) await pages.nth(i).click().catch(() => {})
        out.tapped = await pages.count().catch(() => 0)
      }
    }
    out.yesLabel = (await yes.textContent().catch(() => '')).trim()
    await yes.click({ timeout: 5000 }).catch((e) => find('high', 'زر «نعم، املأ القائمة منها» لا يُضغط', String(e.message).slice(0, 100)))
    const t2 = Date.now()
    await page.waitForTimeout(1500)
    while (await flipBusy() && Date.now() - t2 < 240000) await page.waitForTimeout(1000)
    out.tidyS = Math.round((Date.now() - t2) / 1000)
    const replace = page.locator('.zb-stage button', { hasText: 'استبدل قائمتك بها' }).first()
    if (await replace.isVisible().catch(() => false)) await replace.click()
  } else {
    out.found = (await page.locator('.zb-stage').innerText().catch(() => '')).slice(0, 300)
  }
  out.filledItems = await page.$$eval('.zb-stage input[aria-label^="اسم الصنف"]', (xs) => xs.filter((x) => x.value.trim()).length).catch(() => 0)
  out.sample = await page.$$eval('.zb-stage input[aria-label^="اسم الصنف"]', (xs) => xs.map((x) => x.value.trim()).filter(Boolean).slice(0, 12)).catch(() => [])
  if (!out.filledItems) {
    const n = await inputBy(/اسم الصنف 1/), p = await inputBy(/سعر الصنف 1/)
    if (n && p) { await n.fill('صنف من الفاحص'); await p.fill('10'); typed.push({ step: 'menu', label: 'صنف واحد', value: 'صنف من الفاحص · 10' }) }
  }
  return out
}

/** The niche wizard's live preview of the site («معاينة موقعك»), measured at one width. */
async function peekSite(width) {
  await page.setViewportSize({ width, height: width < 900 ? 844 : 900 })
  await page.waitForTimeout(600)
  const btn = page.locator('.bw-peek')
  if (!(await btn.isVisible().catch(() => false))) return null
  await btn.click().catch(() => {})
  await page.waitForTimeout(1800)
  await page.evaluate(async () => { const sh = document.querySelector('.bw-sheet'); if (!sh) return; for (let y = 0; y < sh.scrollHeight; y += Math.round(innerHeight * 0.8)) { sh.scrollTop = y; await new Promise((r) => setTimeout(r, 220)) } sh.scrollTop = 0 }).catch(() => {})
  await page.waitForTimeout(800)
  const v = await page.evaluate((LEFT) => {
    const root = document.querySelector('.bw-sheet-site'); if (!root) return null
    const text = root.innerText || ''
    const imgs = Array.from(root.querySelectorAll('img'))
    return {
      words: text.split(/\s+/).filter(Boolean).length, imgs: imgs.length, broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).length,
      leftovers: LEFT.filter((x) => (/^[A-Za-z]+$/.test(x) ? new RegExp(`\\b${x}\\b`, x === 'NaN' ? '' : 'i').test(text) : text.toLowerCase().includes(x.toLowerCase()))),
      latin: Array.from(new Set(text.match(/[A-Za-z][A-Za-z'’-]{2,}/g) || [])).slice(0, 15),
      tel: root.querySelectorAll('a[href^="tel:"]').length, wa: root.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp"]').length,
      headings: Array.from(root.querySelectorAll('h1, h2')).map((h) => h.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 8),
      overflow: root.scrollWidth - root.clientWidth, text: text.slice(0, 1500),
    }
  }, PLACEHOLDERS).catch(() => null)
  if (v) { v.width = width; await page.locator('.bw-sheet-site').screenshot({ path: path.join(OUT, `peek-${width}.jpg`), type: 'jpeg', quality: 55 }).catch(() => {}) }
  await page.locator('.bw-sheet-top button').click().catch(() => {})
  await page.waitForTimeout(500)
  return v
}

// ── 1. open the wizard as the signed-in owner ───────────────────────────────
const resp = await page.goto(BASE + PATH, { waitUntil: 'load', timeout: 90000 })
note('فتح المعالج', { detail: `${resp?.status()} ${PATH}` })
for (const label of ['رفض', 'ضرورية فقط', 'قبول الكل', 'موافق', 'قبول']) {
  const b = page.locator('button', { hasText: label }).first()
  if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); break }
}
await page.waitForTimeout(1500)
// On an iPhone, the shake-to-report strip («هزّ هاتفك») asked again on every page when motion was
// not granted, and sat above every dialog, over «فهمت، أكمل التوليد» (paid run 2026-12-01; fixed in
// ShakeReport the same day: asked once is answered, and the strip sits under any open window). Until
// that fix is live, an owner answers it first: «لاحقًا». After it, this finds nothing to press.
async function laterStrip() {
  const later = page.locator('.rp-ios button.no')
  if (await later.isVisible().catch(() => false)) { await later.click().catch(() => {}); note('شريط «هزّ هاتفك» غطّى أسفل الشاشة: ضغط «لاحقًا»'); return true }
  return false
}
await page.waitForTimeout(1600)
await laterStrip()
const sheet = page.locator('[role=dialog][aria-modal=true]').filter({ has: page.locator('button') }).first()
if (await sheet.isVisible().catch(() => false)) {
  const pick = arg('pick')
  // the close button is an icon with an aria-label and no text, so skip it by its label too
  const btn = pick ? sheet.locator('button', { hasText: pick }).first() : sheet.locator('button:not([aria-label*="إغلاق"])').filter({ hasNotText: /إغلاق/ }).first()
  const label = (await btn.innerText().catch(() => '')).split('\n')[0]
  await btn.click({ timeout: 8000 }).catch(() => {})
  note('اختيار النوع', { detail: label })
  await page.waitForTimeout(1500)
}
await page.waitForSelector('.zb-count', { timeout: 30000 })

// ── 2. the links ────────────────────────────────────────────────────────────
let s = await stepState()
note(`خطوة ${s.n} من ${s.of}: ${s.title}`)
// Since PR #129 (2026-12-04) every wizard takes its links in ONE box («ألصق رابطًا» + «أضف»),
// one card per link; the older wizards had a field per kind. Use whichever the step shows.
const oneBox = await inputBy(/ألصق رابطًا/)
async function addLink(url) {
  const box = await inputBy(/ألصق رابطًا/)
  await box.fill(url)
  await page.locator('.lb-add button[data-main]').click({ timeout: 5000 })
  await page.waitForTimeout(700)
  const msg = (await page.locator('.lb-msg').textContent().catch(() => '') || '').trim()
  const cards = await page.locator('.lb-card').count()
  note('أضاف رابطًا', { detail: `${url.slice(0, 60)} → ${cards} بطاقة${msg ? ' · ' + msg : ''}` })
  return cards
}
const mapsBox = oneBox ? null : await inputBy(/خرائط جوجل/)
const igBox = oneBox ? null : await inputBy(/إنستغرام/)
if (!oneBox && !mapsBox) find('high', 'لا يوجد حقل لرابط خرائط جوجل في الخطوة الأولى')
const linkRead = {}
if (FIRST_LINK && mapsBox) {
  // the other form a Maps link takes: does the wizard read it?
  await mapsBox.fill(FIRST_LINK)
  await page.click('.zb-next')
  await settle(/\/api\/niche\/google/, 60000)
  await page.waitForTimeout(800)
  linkRead.firstLink = { link: FIRST_LINK, call: api.filter((a) => a.path === '/api/niche/google').at(-1) || null, said: await page.evaluate(() => Array.from(document.querySelectorAll('.zb-stage [class*="notice"], .zb-stage .zb-notice')).map((x) => x.textContent.trim()).join(' | ').slice(0, 400)).catch(() => '') }
  note('تجربة الرابط الأول', { detail: JSON.stringify(linkRead.firstLink).slice(0, 300) })
  await page.click('.zb-back').catch(() => {})
  await page.waitForTimeout(800)
}
if (oneBox) {
  let n = 0
  if (MAPS) { const c = await addLink(MAPS); if (c <= n) find('high', 'رابط خرائط جوجل لم يُقبل في صندوق الروابط'); n = c }
  if (IG) { const ig = /^https?:/.test(IG) ? IG : '@' + IG.replace(/^@/, ''); const c = await addLink(ig); if (c <= n) find('medium', 'حساب إنستغرام لم يُقبل في صندوق الروابط') }
} else {
  if (mapsBox) { const b = await inputBy(/خرائط جوجل/); await b.fill(MAPS) }
  if (IG) { const b = await inputBy(/إنستغرام/); if (b) await b.fill(IG); else find('medium', 'لا يوجد حقل إنستغرام') }
}
note('لصق الروابط', { detail: `${MAPS.slice(0, 80)} · ${IG || '—'}` })
await page.click('.zb-next')
const readOk = await settle(/\/api\/niche\/(google|social)/, 180000)
if (!readOk) find('high', 'قراءة الروابط لم تنتهِ خلال 3 دقائق')
await page.waitForTimeout(1500)
s = await stepState()
linkRead.google = api.filter((a) => a.path === '/api/niche/google').at(-1) || null
linkRead.social = api.filter((a) => a.path === '/api/niche/social').at(-1) || null
linkRead.after = await fieldValues()
linkRead.stage = await stageText()
note(`خطوة ${s.n}: ${s.title}`, { detail: `جوجل ${linkRead.google?.status ?? '—'} في ${Math.round((linkRead.google?.ms || 0) / 100) / 10}ث · إنستغرام ${linkRead.social?.status ?? '—'} في ${Math.round((linkRead.social?.ms || 0) / 100) / 10}ث` })
await page.screenshot({ path: path.join(OUT, 'check.jpg'), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {})

// ── 3. the rest of the questions ────────────────────────────────────────────
const steps = []
let menu = null
let guard = 0
while (guard++ < 24) {
  s = await stepState()
  const rec = { n: s.n, title: s.title, t: sec() }
  if (/القائمة/.test(s.title) && !menu) { menu = await menuStep(); rec.menu = menu; note('القائمة', { detail: `${menu.filledItems} صنفًا، انتظار ${menu.waitedS}ث` }) }
  if (/راجع ما وجدناه|بيانات/.test(s.title)) await confirmFound()
  // an owner looks at the step while it loads: wait for the photo pick and the colours before moving on
  if (busy(/\/api\/(photos|niche)\//)) { const w0 = Date.now(); await settle(/\/api\/(photos|niche)\//, 90000); rec.waitedS = Math.round((Date.now() - w0) / 1000) }
  if (/صور/.test(s.title)) rec.photos = await page.$$eval('.zb-stage img', (xs) => xs.filter((x) => x.getBoundingClientRect().width > 40).length).catch(() => 0)
  if (/^الخدمات/.test(s.title) && SERVICE) {
    const box = await inputBy(/اسم الخدمة/)
    if (box && !(await box.inputValue()).trim()) { await box.fill(SERVICE); typed.push({ step: s.title, label: 'اسم الخدمة', value: SERVICE }) }
  }
  // an owner fills what is marked required (*) and the links left empty; «التالي» does not stop for it, the build button does
  rec.fields = await fieldValues()
  await fillRequired()
  if (s.last) { rec.stage = await stageText(); steps.push(rec); break }
  const before = s.n
  await page.click('.zb-next', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(900)
  let after = await stepState()
  if (after.n === before) {
    rec.held = after.note
    await fillRequired(); await confirmFound()
    if (/خدمة/.test(after.note)) { const t = page.locator('.zb-stage button.zb-toggle[aria-pressed=false]').first(); if (await t.isVisible().catch(() => false)) { await t.click(); typed.push({ step: s.title, label: 'خدمة', value: 'أول خدمة في القائمة' }) } }
    await page.click('.zb-next', { timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(900)
    after = await stepState()
    if (after.n === before) {
      const skip = await page.$('.zb-skip')
      if (skip) { await skip.click().catch(() => {}); await page.waitForTimeout(800); after = await stepState(); rec.skipped = true }
      if (after.n === before) { find('high', `الأسئلة توقفت عند «${s.title}»`, after.note); steps.push(rec); break }
    }
  }
  steps.push(rec)
  note(`خطوة ${after.n}: ${after.title}`, rec.held ? { detail: 'طلبت: ' + rec.held } : {})
}

// ── 4. the final button ─────────────────────────────────────────────────────
const final = { pressedAt: null, url: null, themeId: null, ms: null, error: null }
s = await stepState()
const peeks = []
if (s.last && REHEARSE) {
  await page.screenshot({ path: path.join(OUT, 'review.jpg'), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {})
  note('تمرين: وصل إلى زر البناء ولم يضغطه', { detail: (await page.locator('.zb-go').innerText().catch(() => '')).trim() })
  // the niche wizards draw the site live («معاينة موقعك»): measure it there, so no build is spent
  for (const w of [390, 1440]) { const v = await peekSite(w); if (v) { peeks.push(v); console.log(`peek @${w}: صور ${v.imgs} مكسورة ${v.broken} بقايا ${v.leftovers.join('، ') || '—'} إنجليزي ${v.latin.slice(0, 6).join(' ')}`) } }
} else if (s.last) {
  await page.screenshot({ path: path.join(OUT, 'review.jpg'), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {})
  const go = page.locator('.zb-go button, .zb-go a').first()
  final.label = (await go.innerText().catch(() => '')).trim().split('\n')[0]
  final.pressedAt = sec()
  await go.click({ timeout: 10000 })
  note('ضغط زر البناء', { detail: final.label })
  const t = Date.now()
  while (Date.now() - t < 480000) {
    const u = page.url()
    if (/\/preview\//.test(u)) break
    if (/\/pricing|\/login/.test(u)) { final.error = 'انتقل إلى ' + new URL(u).pathname; break }
    await laterStrip()
    for (const label of ['فهمت، أكمل التوليد', 'توليد على أي حال']) {
      const b = page.locator('button', { hasText: label }).first()
      if (await b.isVisible().catch(() => false)) {
        const ok = await b.click({ timeout: 8000 }).then(() => true).catch(() => false)
        note(ok ? 'تأكيد' : 'زر التأكيد لا يُضغط', { detail: label })
        if (!ok) find('high', `«${label}» ظاهر ولا يُضغط`, 'شيء يغطيه')
      }
    }
    if (!busy(/\/api\/(generate|themes)/) && Date.now() - t > 20000) {
      const err = await page.evaluate(() => {
        const n = document.querySelector('.zb-nav-note[data-warn="true"], [role="alert"]')
        return n ? n.textContent.trim().slice(0, 300) : ''
      }).catch(() => '')
      if (err && !/\/preview\//.test(page.url()) && Date.now() - t > 30000) { final.error = err; break }
    }
    await page.waitForTimeout(1000)
  }
  final.ms = Date.now() - t
  final.url = page.url()
  final.themeId = (/\/preview\/[a-z-]+\/([0-9a-f-]{36})/.exec(final.url) || [])[1] || null
  note(final.themeId ? 'وصل الموقع' : 'لم يصل الموقع', { detail: `${Math.round(final.ms / 1000)}ث ${final.error || final.url}` })
  if (!final.themeId) find('high', 'زر البناء لم يُنتج موقعًا', final.error || final.url)
} else {
  find('high', 'لم يصل الفاحص إلى زر البناء', s.title)
}

// ── 5. the built site, on a phone and a laptop ──────────────────────────────
const site = []
if (final.themeId) {
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
  for (const w of [390, 1440]) {
    const c2 = await newContext(browser, w, { storageState: STORAGE })
    const p2 = await c2.newPage()
    const n2 = watch(p2)
    const t = Date.now()
    const r = await p2.goto(final.url.replace(/\?.*$/, ''), { waitUntil: 'load', timeout: 90000 }).catch(() => null)
    await p2.waitForTimeout(2500)
    // scroll through once, as a reader does, so lazy pictures and reveals load
    await p2.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(innerHeight * 0.8)) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 250)) } scrollTo(0, 0) }).catch(() => {})
    await p2.waitForTimeout(1500)
    const pr = await probe(p2, { coarse: w < 900, typeFloor: 12 }).catch((e) => ({ error: String(e.message || e) }))
    const text = pr.text || ''
    const v = {
      width: w, status: r?.status() ?? 0, loadMs: Date.now() - t,
      overflow: pr.overflow ? pr.overflow.scrollW - pr.overflow.clientW : null,
      covered: (pr.covered || []).length, smallTaps: (pr.smallTaps || []).length, smallText: (pr.smallText || []).length,
      lowContrast: (pr.lowContrast || []).slice(0, 6), brokenWords: (pr.brokenWords || []).slice(0, 5),
      images: pr.images, headings: (pr.headings || []).slice(0, 14).map((h) => h.t),
      placeholders: PLACEHOLDERS.filter((x) => leftIn(text, x)),
      tel: (pr.links || []).filter((l) => /^tel:/.test(l.href)).map((l) => l.href).slice(0, 3),
      wa: (pr.links || []).filter((l) => /wa\.me|whatsapp/.test(l.href)).map((l) => l.href.slice(0, 60)).slice(0, 3),
      words: pr.words, docH: pr.docH,
      errors: [...n2.pageErrors, ...n2.console].slice(0, 6), failed: n2.http.filter((h) => h.type !== 'image').slice(0, 6), brokenImgReq: n2.http.filter((h) => h.type === 'image').length,
      textHead: text.slice(0, 1200),
    }
    await p2.screenshot({ path: path.join(OUT, `site-${w}.jpg`), type: 'jpeg', quality: 55, fullPage: true }).catch(() => {})
    await p2.screenshot({ path: path.join(OUT, `site-${w}-top.jpg`), type: 'jpeg', quality: 70 }).catch(() => {})
    site.push(v)
    console.log(`site @${w}: ${v.status} ${v.loadMs}ms overflow ${v.overflow} covered ${v.covered} taps ${v.smallTaps} img ${v.images?.visible}/${v.images?.total} broken ${v.images?.broken?.length} placeholders ${v.placeholders.join(',') || '—'}`)
    await c2.close()
  }
}

const result = {
  wizard: WIZARD, path: PATH, width: WIDTH, startedAt: new Date(T0).toISOString(), totalS: sec(),
  links: { maps: MAPS, ig: IG }, linkRead, steps, menu, final, site, peeks, typed, api, findings,
  wizardErrors: { pageErrors: net.pageErrors, console: net.console.slice(0, 10), http: net.http.slice(0, 12) },
}
fs.writeFileSync(path.join(OUT, 'run.json'), JSON.stringify(result, null, 1))
console.log('→', path.join(OUT, 'run.json'))
await browser.close()
