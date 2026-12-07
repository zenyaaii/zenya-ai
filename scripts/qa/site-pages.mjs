#!/usr/bin/env node
/**
 * «فاحص بينون» — every page of one built site, as its owner first sees it.
 *
 * A generated site keeps its pages behind buttons (من نحن، القائمة، المعرض…),
 * not addresses, so a crawler that follows links sees the home page only.
 * This opens the site, presses each item of its menu (through the phone menu
 * on a phone), and measures every page: pictures that load or not, sideways
 * scrolling, covered text, small buttons, weak contrast, words left from a
 * test or a template, English words in an Arabic page, and a phone number a
 * visitor can tap.
 *
 *   node scripts/qa/site-pages.mjs --url https://beynoun.com/preview/restaurant/<id> --storage state.json [--out dir]
 */
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, launch, newContext, probe, watch } from './shared.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d }
const URL_ = arg('url')
const STORAGE = arg('storage')
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa-report', new Date().toISOString().slice(0, 10), 'site-pages')))
const WIDTHS = String(arg('widths', '390,1440')).split(',').map(Number)
if (!URL_) { console.error('usage: --url <site> [--storage state.json]'); process.exit(2) }
fs.mkdirSync(OUT, { recursive: true })

// words that mean a test answer or a template's sample text reached the site
const LEFTOVERS = ['دار نُور', 'شارع غورو', 'الجميزة', 'reservations@restaurant.com', '555 0140', 'سامي خوري', 'فاحص', 'اختبار', 'lorem', 'undefined', 'NaN', '[object Object]', 'yourname', 'example.com']
// a whole word, and NaN in its own case: «Hanan» is a reviewer, not a broken number
const leftIn = (text, x) => (/^[A-Za-z]+$/.test(x) ? new RegExp(`\\b${x}\\b`, x === 'NaN' ? '' : 'i').test(text) : text.toLowerCase().includes(x.toLowerCase()))
const SKIP = /قبول الكل|رفض غير الأساسي|إدارة التفضيلات|^موافق$|^واتساب$|احجز|احجزي|احجز الآن|بلّغ|المحرّر|المحرر|لوحة التحكم|فتح القائمة|إغلاق|اشترك|^\+?\d[\d\s]+$|@/
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c)

async function settle(page) {
  await page.waitForTimeout(1200)
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(innerHeight * 0.8)) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 200)) } scrollTo(0, 0) }).catch(() => {})
  await page.waitForTimeout(900)
}

async function measure(page, width, name) {
  const p = await probe(page, { coarse: width < 900, typeFloor: 12 }).catch((e) => ({ error: String(e.message || e) }))
  const text = p.text || ''
  const latin = Array.from(new Set((text.match(/[A-Za-z][A-Za-z'’-]{2,}/g) || []).filter((w) => !/^(beynoun|https?|www|com|gmail|outlook|hotmail)$/i.test(w))))
  const shot = `${name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${width}.jpg`
  await page.screenshot({ path: path.join(OUT, shot), type: 'jpeg', quality: 55, fullPage: true }).catch(() => {})
  return {
    page: name, width, shot,
    overflow: p.overflow ? p.overflow.scrollW - p.overflow.clientW : null,
    covered: (p.covered || []).slice(0, 3).map((x) => `«${x.text}» تحت ${String(x.by).split(' > ').pop()}`),
    smallTaps: (p.smallTaps || []).slice(0, 4).map((x) => `«${x.text || '؟'}» ${x.w}×${x.h}`),
    smallText: (p.smallText || []).length,
    lowContrast: (p.lowContrast || []).slice(0, 4).map((x) => `«${x.t}» ${x.ratio}:1 (${x.fg} على ${x.bg})`),
    brokenWords: (p.brokenWords || []).slice(0, 3).map((x) => x.t),
    neverShown: (p.neverShown || []).length,
    images: { total: p.images?.total ?? 0, visible: p.images?.visible ?? 0, broken: (p.images?.broken || []).length },
    bgImages: await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => /url\(/.test(getComputedStyle(e).backgroundImage) && e.getBoundingClientRect().width > 120).length).catch(() => 0),
    leftovers: LEFTOVERS.filter((x) => leftIn(text, x)),
    latin: latin.slice(0, 12),
    tel: (p.links || []).filter((l) => /^tel:/.test(l.href)).length,
    wa: (p.links || []).filter((l) => /wa\.me|whatsapp/i.test(l.href)).length,
    words: p.words, headings: (p.headings || []).slice(0, 8).map((h) => h.t),
  }
}

/** The menu's items: on a laptop, the header's; on a phone, what the menu button reveals. */
const visibleLabels = (page, roots) => page.evaluate(({ skip, roots }) => {
  const re = new RegExp(skip)
  const out = []
  const scope = roots ? [document.querySelector('header'), ...document.querySelectorAll('[role=dialog], nav')].filter(Boolean) : [document.body]
  for (const root of scope) for (const el of root.querySelectorAll('button, a')) {
    const t = (el.innerText || '').trim().replace(/\s+/g, ' ')
    const r = el.getBoundingClientRect()
    if (!t || t.length > 16 || r.width === 0 || r.height === 0 || re.test(t)) continue
    if (!out.includes(t)) out.push(t)
  }
  return out
}, { skip: SKIP.source, roots })

async function menuItems(page, phone) {
  if (!phone) return visibleLabels(page, true)
  const open = page.getByRole('button', { name: /فتح القائمة|القائمة الرئيسية|menu/i }).first()
  if (!(await open.isVisible().catch(() => false))) return visibleLabels(page, true)
  await page.evaluate(() => scrollTo(0, 0))
  const before = await visibleLabels(page, false)
  await open.click().catch(() => {})
  await page.waitForTimeout(800)
  const after = await visibleLabels(page, false)
  return after.filter((t) => !before.includes(t))
}

async function press(page, label, phone) {
  if (phone) {
    const open = page.getByRole('button', { name: /فتح القائمة|القائمة الرئيسية|menu/i }).first()
    // the drop-down animates in; pressing too early finds nothing
    if (await open.isVisible().catch(() => false)) { await open.click().catch(() => {}); await page.waitForTimeout(1200) }
  }
  for (const role of ['button', 'link']) {
    for (const el of await page.getByRole(role, { name: label, exact: true }).all()) {
      if (await el.isVisible().catch(() => false)) { await el.click({ timeout: 5000 }).catch(() => {}); return true }
    }
  }
  // a button whose text is the label but whose accessible name is not (an icon beside it, a hidden twin)
  const byText = page.locator('a, button').filter({ hasText: new RegExp(`^${escapeRe(label)}$`) })
  for (let i = 0; i < await byText.count(); i++) {
    const el = byText.nth(i)
    if (await el.isVisible().catch(() => false)) { await el.click({ timeout: 5000 }).catch(() => {}); return true }
  }
  return false
}

const browser = await launch()
const results = []
for (const w of WIDTHS) {
  const ctx = await newContext(browser, w, STORAGE ? { storageState: STORAGE } : {})
  const page = await ctx.newPage()
  const net = watch(page)
  const t = Date.now()
  const r = await page.goto(URL_, { waitUntil: 'load', timeout: 90000 }).catch(() => null)
  await settle(page)
  results.push({ ...(await measure(page, w, 'الرئيسية')), status: r?.status() ?? 0, loadMs: Date.now() - t })
  const items = await menuItems(page, w < 900)
  const startUrl = page.url()
  for (const label of items) {
    await page.goto(URL_, { waitUntil: 'load', timeout: 90000 }).catch(() => {})
    await page.waitForTimeout(1000)
    const ok = await press(page, label, w < 900)
    await settle(page)
    const m = await measure(page, w, label)
    m.reached = ok
    m.url = page.url() === startUrl ? '' : page.url()
    results.push(m)
  }
  results.push({ page: '—', width: w, menu: items, errors: [...net.pageErrors, ...net.console].slice(0, 8), failed: net.http.slice(0, 8) })
  console.log(`@${w}: ${items.length} صفحات في القائمة: ${items.join('، ')}`)
  await ctx.close()
}
await browser.close()
for (const x of results.filter((x) => x.page !== '—')) {
  const bad = [x.overflow > 0 && `تمرير جانبي ${x.overflow}px`, x.covered.length && `نص مغطى ${x.covered.length}`, x.images.broken && `صور مكسورة ${x.images.broken}`, x.leftovers.length && `بقايا: ${x.leftovers.join('، ')}`, x.lowContrast.length && `تباين ${x.lowContrast.length}`, x.reached === false && 'لم يصل إلى الصفحة'].filter(Boolean)
  console.log(`${String(x.width).padEnd(5)} ${x.page.padEnd(12)} صور ${x.images.visible}+${x.bgImages} كلمات ${x.words} ${bad.join(' · ')}`)
}
fs.writeFileSync(path.join(OUT, 'pages.json'), JSON.stringify(results, null, 1))
console.log('→', path.join(OUT, 'pages.json'))
