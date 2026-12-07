#!/usr/bin/env node
/**
 * «فاحص بينون» by hand (Anas, 2026-12-07): one page used the way a person
 * uses it, not only measured. It times the page coming in, scrolls it screen
 * by screen and keeps a picture of each screen (for a person, or the session
 * running this, to look at), notes where the page stutters, where a band
 * between two sections is empty, which pictures are broken or too soft for
 * the screen, then presses every button and link it can see and times the
 * answer: what does nothing, what is slow, what throws an error, which phone,
 * WhatsApp or map link is malformed. With --booking it books, to the end,
 * on the site under test (the test account's own site: the owner email it
 * reaches is the test account's).
 *
 *   node scripts/qa/hands.mjs --url <page> --out <dir> [--storage state.json] [--booking] [--widths 390,1440] [--max 30]
 */
import fs from 'node:fs'
import path from 'node:path'
import { launch, newContext, watch } from './shared.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d }
const URL_ = arg('url')
const OUT = path.resolve(arg('out', 'qa-report/hands'))
const STORAGE = arg('storage')
const WIDTHS = String(arg('widths', '390,1440')).split(',').map(Number)
const MAX = Number(arg('max', 30))
const BOOK = argv.includes('--booking')
if (!URL_) { console.error('usage: --url <page> --out <dir>'); process.exit(2) }
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true })

const SLOW_MS = 1000 // a tap with nothing visible after a second reads as broken to a person
const findings = []
const find = (severity, where, what, detail = '') => { findings.push({ severity, where, what, detail }); console.log(`  ! ${severity} [${where}] ${what}${detail ? ' — ' + detail : ''}`) }

const browser = await launch()
const report = { url: URL_, at: new Date().toISOString(), widths: [] }

for (const w of WIDTHS) {
  const where = w < 900 ? 'جوال' : 'لابتوب'
  const ctx = await newContext(browser, w, STORAGE ? { storageState: STORAGE } : {})
  await ctx.addInitScript(() => {
    window.__qa = { long: [], lcp: 0 }
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__qa.long.push(Math.round(e.duration)) }).observe({ type: 'longtask', buffered: true }) } catch {}
    try { new PerformanceObserver((l) => { const e = l.getEntries().pop(); if (e) window.__qa.lcp = Math.round(e.startTime) }).observe({ type: 'largest-contentful-paint', buffered: true }) } catch {}
  })
  const page = await ctx.newPage()
  const net = watch(page)
  const t0 = Date.now()
  const resp = await page.goto(URL_, { waitUntil: 'load', timeout: 90000 }).catch((e) => { find('high', where, 'الصفحة لم تفتح', String(e.message).slice(0, 120)); return null })
  if (!resp) { await ctx.close(); continue }
  await page.waitForTimeout(2500)
  const v = { width: w, status: resp.status(), loadMs: Date.now() - t0 }
  // a person answers the cookie question first; note if it hides the page's own buttons
  const cookie = page.locator('button:visible', { hasText: /^(رفض غير الأساسي|قبول الكل|موافق|رفض|قبول)$/ }).first()
  if (await cookie.count()) { v.cookieBanner = true; await cookie.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(600) }
  if (v.status >= 400) find('high', where, `الصفحة ترجع ${v.status}`)

  // ── screen by screen, as a reader scrolls ──
  const docH = await page.evaluate(() => document.documentElement.scrollHeight)
  const vh = w < 900 ? 844 : 900
  v.screens = []
  for (let y = 0, i = 0; y < docH && i < 30; y += Math.round(vh * 0.9), i++) {
    await page.evaluate((y) => scrollTo(0, y), y)
    await page.waitForTimeout(450)
    const f = path.join('shots', `${w}-${String(i).padStart(2, '0')}.jpg`)
    await page.screenshot({ path: path.join(OUT, f), type: 'jpeg', quality: 60 }).catch(() => {})
    v.screens.push(f)
  }
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(600)
  const perf = await page.evaluate(() => ({ lcp: window.__qa.lcp, long: window.__qa.long }))
  v.lcp = perf.lcp
  v.longTasks = perf.long.filter((d) => d >= 200).length
  if (perf.lcp > (w < 900 ? 4000 : 3000)) find('medium', where, 'أكبر جزء في الصفحة يظهر متأخرًا', `${(perf.lcp / 1000).toFixed(1)} ث`)
  if (v.longTasks) find(v.longTasks > 3 ? 'medium' : 'low', where, 'تعليق (لاج) أثناء التحميل أو التمرير', `${v.longTasks} مرة أطول من 0.2 ث، أطولها ${Math.max(...perf.long)} م.ث`)

  // ── empty bands between sections, broken and soft pictures ──
  const look = await page.evaluate(({ phone }) => {
    const H = document.documentElement.scrollHeight, W = innerWidth
    const filled = (x, y) => {
      for (const el of document.elementsFromPoint(x, y - scrollY)) {
      if (el === document.body || el === document.documentElement) continue
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n)
        if (n.tagName === 'IMG' || n.tagName === 'VIDEO' || n.tagName === 'svg' || cs.backgroundImage !== 'none') return true
        if (n.childNodes && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return true
        if (n.tagName === 'INPUT' || n.tagName === 'BUTTON' || n.tagName === 'A' || n.tagName === 'CANVAS' || n.tagName === 'PICTURE') return true
        if (['::before', '::after'].some((p) => getComputedStyle(n, p).backgroundImage !== 'none')) return true
      }
      }
      return false
    }
    const gaps = []
    let run = 0, start = 0
    for (let y = 0; y < H; y += 16) {
      scrollTo(0, Math.max(0, y - innerHeight / 2))
      const any = [0.2, 0.5, 0.8].some((f) => filled(W * f, y))
      if (!any) { if (!run) start = y; run += 16 } else { if (run >= (phone ? 260 : 320)) gaps.push({ y: start, h: run }); run = 0 }
    }
    scrollTo(0, 0)
    const dpr = 2 // what a picture must hold on a retina screen; below half of that it looks soft
    const imgs = [...document.images].filter((i) => i.getBoundingClientRect().width > 80)
    const broken = imgs.filter((i) => i.complete && !i.naturalWidth).map((i) => (i.currentSrc || i.src).slice(0, 120))
    const soft = imgs.filter((i) => i.naturalWidth && i.naturalWidth < i.getBoundingClientRect().width * dpr * 0.5).map((i) => ({ src: (i.currentSrc || i.src).slice(0, 120), shown: Math.round(i.getBoundingClientRect().width), has: i.naturalWidth }))
    return { gaps, broken, soft, imgs: imgs.length }
  }, { phone: w < 900 })
  Object.assign(v, look)
  for (const g of look.gaps) find('medium', where, 'فراغ فارغ بين الأقسام', `عند ${g.y}px بطول ${g.h}px`)
  for (const b of look.broken) find('high', where, 'صورة مكسورة', b)
  if (look.soft.length) find('medium', where, `${look.soft.length} صورة ضعيفة الدقة لحجمها على الشاشة`, look.soft.slice(0, 3).map((s) => `${s.has}px لمكان ${s.shown}px`).join('، '))

  // ── every button and link a person can see ──
  // Each one is tried on the page as it first stood: a person who opened a window closes it, a
  // person who left the page comes back. So after anything that changed the page, it is opened
  // afresh, and a button that cannot be pressed is tried once more on a fresh page before it counts.
  const TAG = (MAX) => {
    const seen = new Set(), out = []
    for (const el of document.querySelectorAll('a[href], button, [role=button]')) {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      if (r.width < 8 || r.height < 8 || cs.visibility === 'hidden' || cs.display === 'none') continue
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue // «تراجع» with nothing to undo is right to do nothing
      const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
      const href = el.getAttribute('href') || ''
      // the owner's preview bar, the report strip and the cookie question are ours, not the page's
      if (/^(المحرّر|المحرر|لوحة التحكم|إخفاء الأدوات|إظهار الأدوات|بلّغ عن مشكلة|قبول الكل|رفض غير الأساسي|إدارة التفضيلات|موافق|قبول|رفض|ملفات الارتباط)$/.test(text)) continue
      const key = text + '|' + href
      if (seen.has(key)) continue
      seen.add(key)
      el.setAttribute('data-qa-hand', String(out.length))
      out.push({ i: out.length, text, href, tag: el.tagName, y: Math.round(r.top + scrollY) })
      if (out.length >= MAX) break
    }
    return out
  }
  const targets = await page.evaluate(TAG, MAX)
  async function fresh() {
    await page.goto(URL_, { waitUntil: 'load', timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const c = page.locator('button:visible', { hasText: /^(رفض غير الأساسي|قبول الكل|موافق|رفض|قبول)$/ }).first()
    if (await c.count()) { await c.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400) }
    // the same keys as the first pass, so «the 7th button» is the same button again
    await page.evaluate(({ src, T }) => { const again = (0, eval)('(' + src + ')')(500); for (const x of document.querySelectorAll('[data-qa-hand]')) x.removeAttribute('data-qa-hand'); const els = document.querySelectorAll('a[href], button, [role=button]'); for (const el of els) { const k = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '|' + (el.getAttribute('href') || ''); const m = T.find((t) => t.text + '|' + t.href === k); if (m && !document.querySelector(`[data-qa-hand="${m.i}"]`)) { const r = el.getBoundingClientRect(); if (r.width >= 8 && r.height >= 8) el.setAttribute('data-qa-hand', String(m.i)) } } return again.length }, { src: TAG.toString(), T: targets }).catch(() => {})
  }
  /** Presses target t the way a person finds it: scrolled to, at the top if the header hid, through the phone menu. */
  async function press(t, opts = {}) {
    const el = page.locator(`[data-qa-hand="${t.i}"]`)
    await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
    if (await el.click({ timeout: 4000, ...opts }).then(() => true).catch(() => false)) return true
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(500)
    if (await el.click({ timeout: 3000, ...opts }).then(() => true).catch(() => false)) return true
    if (t.text && await page.locator('a:visible, button:visible', { hasText: t.text }).first().click({ timeout: 3000, ...opts }).then(() => true).catch(() => false)) return true
    if (w < 900 && t.text) {
      const menu = page.locator('button:visible[aria-label*="القائمة"], button:visible:has-text("القائمة")').first()
      if (await menu.count()) { await menu.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(600); if (await page.locator('a:visible, button:visible', { hasText: t.text }).first().click({ timeout: 3000, ...opts }).then(() => true).catch(() => false)) return true }
    }
    return false
  }
  v.clicks = []
  const origin = new URL(URL_).origin
  let navs = 0, dirty = false, reloads = 0, softMoves = 0
  const reported = new Set()
  for (const t of targets) {
    const rec = { text: t.text, href: t.href }
    const label = t.text || t.href || t.tag
    const abs = t.href && !/^(tel|mailto|javascript):/.test(t.href) ? new URL(t.href, URL_).href : ''
    if (/^tel:/.test(t.href)) {
      const d = t.href.replace(/\D/g, '')
      rec.ok = d.length >= 8 && d.length <= 15
      if (!rec.ok) find('high', where, 'رقم الاتصال غير صالح', t.href)
    } else if (/wa\.me|whatsapp/.test(t.href)) {
      const m = t.href.match(/wa\.me\/(\d+)|phone=(\d+)/)
      rec.ok = !!m && (m[1] || m[2]).length >= 8
      if (!rec.ok) find('high', where, 'رابط واتساب بلا رقم صحيح', t.href.slice(0, 80))
    } else if (/^mailto:/.test(t.href)) {
      rec.ok = /@/.test(t.href)
    } else if (abs && abs.replace(/#.*$/, '') === URL_.replace(/#.*$/, '') && !t.href.startsWith('#')) {
      rec.ok = true; rec.self = true // a logo back to the page we are on
    } else if (abs && !t.href.startsWith('#') && new URL(abs).origin === origin && navs < 12 && !/\/(logout|auth)/.test(abs)) {
      // a link to another of our pages: press it as a person would and time the way across
      navs++
      if (dirty) { await fresh(); dirty = false }
      await page.evaluate(() => { window.__qaStay = 1 }).catch(() => {})
      const before = page.url()
      let clicked = await press(t, { noWaitAfter: true })
      if (!clicked) { await fresh(); await page.evaluate(() => { window.__qaStay = 1 }).catch(() => {}); clicked = await press(t, { noWaitAfter: true }) }
      const t1 = Date.now() // from the tap that worked, not from the search for it
      const moved = await page.waitForURL((u) => u.href !== before, { timeout: 10000 }).then(() => true).catch(() => false)
      rec.urlMs = Date.now() - t1
      // ready for a person: the new page has its words on screen (analytics that keep polling do not count)
      await page.waitForFunction(() => document.readyState !== 'loading' && (document.body?.innerText || '').trim().length > 40, null, { timeout: 15000 }).catch(() => {})
      rec.navMs = Date.now() - t1
      // the flag survives a move inside the app and dies with a full reload, which is the blink a person sees
      rec.reload = moved && !(await page.evaluate(() => window.__qaStay === 1).catch(() => false))
      if (rec.reload) reloads++; else if (moved) softMoves++
      rec.ok = clicked && moved
      if (!clicked) find('medium', where, `رابط «${label}» لا يُضغط`)
      else if (!moved) find('high', where, `رابط «${label}» لا ينقل إلى صفحته`, t.href)
      else if (rec.navMs > 2500) find('medium', where, `الانتقال إلى «${label}» بطيء`, `${(rec.navMs / 1000).toFixed(1)} ث حتى تكتمل الصفحة`)
      const st = moved ? ((await ctx.request.get(page.url(), { timeout: 20000 }).catch(() => null))?.status() ?? 0) : 0
      if (st >= 400) find('high', where, `صفحة «${label}» ترجع ${st}`)
      dirty = true
    } else if (abs && !t.href.startsWith('#')) {
      const r = await ctx.request.get(abs, { timeout: 20000, maxRedirects: 5 }).catch(() => null)
      rec.status = r ? r.status() : 0
      // social and map hosts refuse robots; only our own links must answer 2xx/3xx
      rec.ok = !!r && (rec.status < 400 || !abs.startsWith(origin))
      if (!rec.ok) find('high', where, `رابط «${label}» لا يفتح`, `${rec.status} ${abs.slice(0, 90)}`)
    } else {
      // an in-page button: press it and time the first visible change
      if (dirty) { await fresh(); dirty = false }
      const before = page.url(), errs = new Set([...net.pageErrors, ...net.console])
      const arm = () => page.evaluate(() => { window.__qaMut = 0; window.__qaObs?.disconnect(); window.__qaObs = new MutationObserver(() => { if (!window.__qaMut) window.__qaMut = performance.now() }); window.__qaObs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); window.__qaT = performance.now() }).catch(() => {})
      await arm()
      let clicked = await press(t)
      if (!clicked) { await fresh(); await arm(); clicked = await press(t) }
      await page.waitForTimeout(SLOW_MS + 300)
      const ms = await page.evaluate(() => (window.__qaMut ? Math.round(window.__qaMut - window.__qaT) : null)).catch(() => null)
      rec.ms = ms
      rec.navigated = page.url() !== before
      if (!clicked) find('medium', where, `زر «${label}» لا يُضغط`, 'حتى على صفحة مفتوحة من جديد')
      // a tab that is already chosen rightly changes nothing: worth a look, not an alarm
      else if (ms == null && !rec.navigated) find('low', where, `زر «${label}» لا يفعل شيئًا ظاهرًا`)
      else if (ms > SLOW_MS) find('medium', where, `زر «${label}» بطيء`, `${ms} م.ث`)
      const fr = [...new Set([...net.pageErrors, ...net.console])].filter((e) => !errs.has(e) && !reported.has(e))
      for (const e of fr) { reported.add(e); find('high', where, `خطأ بعد الضغط على «${label}»`, e) }
      dirty = rec.navigated || ms != null
    }
    v.clicks.push(rec)
  }
  v.moves = { soft: softMoves, reload: reloads }
  if (reloads) find(reloads > softMoves ? 'medium' : 'low', where, 'التنقل بين الصفحات يعيد تحميل الصفحة كاملة', `${reloads} من ${reloads + softMoves} انتقالًا (الشاشة ترمش بدل أن تنتقل بسلاسة)`)

  // ── a booking, to the end ──
  if (BOOK && w < 900) {
    await page.goto(URL_, { waitUntil: 'load', timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(2000)
    const b = { tried: false }
    const open = page.locator('a:visible, button:visible', { hasText: /احجز|احجزي|حجز موعد|اطلب موعد|احجز الآن/ }).first()
    if (await open.count()) {
      b.tried = true
      b.button = (await open.innerText().catch(() => '')).trim().slice(0, 40)
      const ta = Date.now()
      await open.click({ timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(1500)
      b.openMs = Date.now() - ta
      // a site whose owner has no booking plan takes bookings on WhatsApp instead of a form
      const inputs = await page.locator('input:visible:not([type=hidden]):not([type=checkbox]), textarea:visible').count()
      if (!inputs && await page.locator('a:visible[href*="wa.me"], a:visible[href*="whatsapp"]', { hasText: /احجز|واتساب/ }).count()) {
        b.mode = 'whatsapp'
        await page.screenshot({ path: path.join(OUT, 'shots', 'booking-form.jpg'), type: 'jpeg', quality: 60 }).catch(() => {})
        find('low', where, 'الحجز هنا على واتساب فقط، بلا نموذج حجز', 'المالك بلا باقة حجز؛ المعاينة تعرض له نموذجًا كاملًا')
        v.booking = b
      }
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
      // a person picks a service, a day and a time before typing: the first choice of each group of chips
      const form = page.locator('form:visible, [role=dialog]:visible, section:has(button:has-text("أرسل"))').last()
      for (const re of [/قص|خدمة|جلسة|غسيل|فحص/, /غدًا/, /\d+(:\d+)?\s*[صم]$/]) {
        const chip = form.locator('button:visible', { hasText: re }).first()
        if (await chip.count()) { await chip.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300) }
      }
      for (const inp of await page.locator('input:visible, textarea:visible, select:visible').all()) {
        const tag = await inp.evaluate((e) => e.tagName.toLowerCase())
        const type = tag === 'input' ? ((await inp.getAttribute('type')) || 'text') : tag
        if (['hidden', 'checkbox', 'radio', 'file', 'submit'].includes(type)) continue
        const hint = await inp.evaluate((e) => ['name', 'placeholder', 'aria-label', 'inputmode', 'autocomplete'].map((a) => e.getAttribute(a) || '').join(' ') + ' ' + (e.closest('label')?.textContent || ''))
        try {
          if (type === 'select') { const n = await inp.locator('option').count(); if (n > 1) await inp.selectOption({ index: 1 }) }
          else if (type === 'date') await inp.fill(tomorrow)
          else if (type === 'time') await inp.fill('18:00')
          else if (type === 'tel' || /هاتف|جوال|واتساب|phone|tel/i.test(hint)) await inp.fill('+447700900123')
          else if (type === 'email' || /بريد|email/i.test(hint)) await inp.fill('team+qa@beynoun.com')
          else if (type === 'number') await inp.fill('2')
          else if (type === 'textarea') await inp.fill('حجز تجربة من فاحص بينون')
          else if (type === 'text' || type === 'search') await inp.fill('فاحص بينون')
        } catch { /* a field that will not take text is noted by the answer below */ }
      }
      await page.screenshot({ path: path.join(OUT, 'shots', 'booking-form.jpg'), type: 'jpeg', quality: 60 }).catch(() => {})
      if (b.mode === 'whatsapp') { /* nothing to send: the WhatsApp link was checked with the other links */ } else {
      const sent = page.waitForResponse((r) => /\/api\/bookings/.test(r.url()), { timeout: 20000 }).catch(() => null)
      const submit = page.locator('form button[type=submit]:visible, button:visible', { hasText: /أرسل|تأكيد|أكّد|احجز|إرسال/ }).last()
      await submit.click({ timeout: 5000 }).catch(() => {})
      const r = await sent
      b.status = r ? r.status() : 0
      b.answer = r ? (await r.text().catch(() => '')).slice(0, 160) : ''
      await page.waitForTimeout(1500)
      await page.screenshot({ path: path.join(OUT, 'shots', 'booking-done.jpg'), type: 'jpeg', quality: 60 }).catch(() => {})
      b.after = (await page.locator('[role=dialog]:visible, [role=status]:visible, form:visible').first().innerText().catch(() => '')).slice(0, 200)
      b.preview = /معاينة: لم يُرسل/.test(b.after)
      if (b.preview) console.log('  الحجز: معاينة، وصل حتى التأكيد ولم يُرسل (الموقع غير منشور)')
      else if (b.status !== 200) find('high', where, 'الحجز لم يكتمل', `${b.status} ${b.answer || b.after.slice(0, 120)}`)
      }
    } else find('medium', where, 'لا يوجد زر حجز ظاهر')
    v.booking = b
  }

  v.errors = [...net.pageErrors, ...net.console].slice(0, 8)
  v.failed = [...net.failed, ...net.http].slice(0, 8)
  for (const e of [...new Set(net.pageErrors)].filter((e) => !reported.has(e)).slice(0, 3)) find('high', where, 'خطأ في الصفحة', e)
  report.widths.push(v)
  console.log(`${where}: ${v.status} ${v.loadMs}ms LCP ${v.lcp}ms، ${v.screens.length} شاشة، ${v.clicks.length} زر، ${look.broken.length} مكسورة، ${look.gaps.length} فراغ`)
  await ctx.close()
}
report.findings = findings
fs.writeFileSync(path.join(OUT, 'hands.json'), JSON.stringify(report, null, 1))
console.log('→', path.join(OUT, 'hands.json'))
await browser.close()
