import sharp from 'sharp'
import { type RGB, type CalmPalette, hexOf, rgbOf, toHsl, fromHsl, hueGap, contrast, readableTone, inkOn } from '@/utils/colour'

export { calmFor, type CalmPalette } from '@/utils/colour'

/**
 * A business's colours, the way a designer would take them (Anas,
 * 2026-11-30: «الوان الموقع تكون من المنيو ... ثاني شي من البوستس الموجوده في
 * منصات التواصل الاجتماعي لانها تاتي قريبه»), and the one colour system every
 * site is painted from («ج · هادئ لكل المواقع»).
 *
 * Where the colours come from, in this order, the first that has them:
 *   menu    the pages of its printed menu: their ground is the brand's own
 *           colour and their headings and prices its second colour
 *   social  its designed posts (a promotion, an announcement) and its profile
 *           picture: a business dresses them in its own colours. Plain photos
 *           among its posts (a dish, a haircut) are not read
 *   logo    its logo or sign
 *   place   its own room or front, last and lightest
 * Never its food: a dish photo is never handed in, and the photos of dishes
 * printed on a menu page are left out of that page's reading (they are
 * photographs among flat printed colour, and only the flat parts are read).
 *
 * Pixels only, no AI: the same pictures always give the same colours, at no
 * cost. When an AI already looked at the pictures (the photo judge), the
 * colours it named may stand in for a second colour the pixels did not find,
 * and they settle which colour of a room or a front is the business's own:
 * its sign, not its wooden counter (the paid run, 2026-11-30: «واشلي» read
 * as wood when its sign is blue). A named colour is taken only where the
 * pixels show it (the AI names, the pixels decide); black is the exception,
 * since every photo has black in its shadows and only a judge can tell a
 * black sign from them. Without a judge, the browns and tans of a room (wood,
 * leather, a floor) are never its colour unless another source shows them.
 *
 * The roles, as in the sample Anas chose from (2026-11-29, «ج · هادئ»):
 *   primary    the brand's main colour: every button, the chosen tab
 *   secondary  its second colour: prices, small titles, thin rules
 *   third      a colour chosen to go with the primary (its split
 *              complement), for a template that asks for one. The calm look
 *              draws none
 * and the calm system built on them (calmPalette): a white page, ink text
 * tinted by the primary, every text checked at 4.5:1 on what it sits on.
 */

export type BrandSource = 'menu' | 'social' | 'logo' | 'place'
export const SOURCE_ORDER: BrandSource[] = ['menu', 'social', 'logo', 'place']

export type BrandRoles = {
  primary: string
  secondary: string | null
  third: string
  from: { primary: BrandSource; secondary?: BrandSource | 'ai' }
}


const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const mean = (pts: RGB[]): RGB => {
  const s = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0])
  return [s[0] / pts.length, s[1] / pts.length, s[2] / pts.length]
}
const chromatic = (c: RGB, sMin = 0.18) => { const [, s, l] = toHsl(c); return s >= sMin && l >= 0.1 && l <= 0.88 }

/**
 * What a designed picture is printed in. The ground is the colour that covers
 * most of it; the inks are the coloured type and rules printed on that ground
 * (white or black type is not a brand colour and is left out). `graphic` is
 * the share of the picture made of flat colour: near 1 for a printed page or
 * a designed post, low for a photograph.
 */
export async function readDesigned(buf: Buffer): Promise<{ graphic: number; ground: { c: RGB; share: number } | null; inks: { c: RGB; share: number }[]; shapes: { c: RGB; share: number }[] }> {
  const W = 720, B = 12
  const { data, info } = await sharp(buf).rotate().resize(W, W, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width, h = info.height, total = w * h
  const at = (i: number): RGB => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]

  // The ground: the most common colour, at a coarse step so that paper
  // texture and JPEG noise fall in one bin.
  const bins = new Map<number, number>()
  const keyOf = (i: number) => ((data[i * 3] >> 4) << 8) | ((data[i * 3 + 1] >> 4) << 4) | (data[i * 3 + 2] >> 4)
  for (let i = 0; i < total; i++) { const k = keyOf(i); bins.set(k, (bins.get(k) || 0) + 1) }
  const topKey = Array.from(bins.entries()).sort((a, b) => b[1] - a[1])[0]?.[0]
  const inTop: RGB[] = []
  for (let i = 0; i < total; i++) if (keyOf(i) === topKey) inTop.push(at(i))
  if (!inTop.length) return { graphic: 0, ground: null, inks: [], shapes: [] }
  const g = mean(inTop)
  let near = 0
  for (let i = 0; i < total; i++) if (dist(at(i), g) < 34) near++

  // Flat blocks (a few colours cover them) are print; busy ones are photographs.
  let blocks = 0, flat = 0
  for (let by = 0; by + B <= h; by += B) for (let bx = 0; bx + B <= w; bx += B) {
    blocks++
    const coarse = new Map<number, number>()
    for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) {
      const i = y * w + x
      const k = ((data[i * 3] >> 5) << 6) | ((data[i * 3 + 1] >> 5) << 3) | (data[i * 3 + 2] >> 5)
      coarse.set(k, (coarse.get(k) || 0) + 1)
    }
    const counts = Array.from(coarse.values()).sort((a, b) => b - a)
    let acc = 0, need = 0
    for (const c of counts) { acc += c; need++; if (acc >= B * B * 0.92) break }
    if (need <= 4) flat++
  }

  // What is printed on the ground, as patches of not-ground. A patch that is
  // large and of many colours is a photograph (a dish on a menu page, the room
  // in a post) and is left out whole, edges included. Of the rest:
  //   shapes  flat patches of one colour (a headline, a logo, a band)
  //   type    thin strokes (prices, headings, rules). Thin coloured type loses
  //           colour to JPEG, which keeps the brightness of every pixel but
  //           shares its colour with the ground around it; so the colour of a
  //           thin stroke is taken back out of the ground (twice its distance
  //           from the ground in colour, its own brightness kept)
  // Round objects in a photo (a lemon on ice) are neither thin nor flat.
  const off = new Uint8Array(total)
  for (let i = 0; i < total; i++) off[i] = dist(at(i), g) > 60 ? 1 : 0
  // Where the page itself is: the rows and columns of blocks that are plain
  // ground. What lies outside (the wooden table a menu was photographed on,
  // whose dark grain is near the ground's colour) is not print.
  const bw = Math.floor(w / B), bh = Math.floor(h / B)
  const rowsOn = new Array(bh).fill(0), colsOn = new Array(bw).fill(0)
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let on = 0
    for (let y = by * B; y < by * B + B; y++) for (let x = bx * B; x < bx * B + B; x++) if (dist(at(y * w + x), g) < 34) on++
    if (on >= B * B * 0.7) { rowsOn[by]++; colsOn[bx]++ }
  }
  const firstLast = (a: number[], len: number) => { const ok = a.map((v) => v >= len * 0.3); return [ok.indexOf(true), ok.lastIndexOf(true)] }
  const [ry0, ry1] = firstLast(rowsOn, bw), [rx0, rx1] = firstLast(colsOn, bh)
  const py0 = ry0 * B, py1 = (ry1 + 1) * B - 1, px0 = rx0 * B, px1 = (rx1 + 1) * B - 1
  const seen = new Uint8Array(total)
  const stack = new Int32Array(total)
  const type: RGB[] = []
  const shapes: { c: RGB; n: number }[] = []
  const members: number[] = []
  const [gy, gcb, gcr] = ycc(g)
  for (let s0 = 0; s0 < total; s0++) {
    if (!off[s0] || seen[s0]) continue
    let top = 0, n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    const sum = [0, 0, 0], sq = [0, 0, 0]
    members.length = 0
    stack[top++] = s0; seen[s0] = 1
    while (top) {
      const i = stack[--top]
      members.push(i)
      const c = at(i)
      n++
      for (let k = 0; k < 3; k++) { sum[k] += c[k]; sq[k] += c[k] * c[k] }
      const x = i % w, y = (i / w) | 0
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      if (x > 0 && off[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1 }
      if (x < w - 1 && off[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1 }
      if (y > 0 && off[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[top++] = i - w }
      if (y < h - 1 && off[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[top++] = i + w }
    }
    if (n < 6 || y0 < py0 || y1 > py1 || x0 < px0 || x1 > px1) continue
    const sd = Math.sqrt([0, 1, 2].reduce((a, k) => a + sq[k] / n - (sum[k] / n) ** 2, 0))
    const width = n / (x1 - x0 + 1 + y1 - y0 + 1)
    if (sd < 24 && n >= total * 0.0015) { shapes.push({ c: [sum[0] / n, sum[1] / n, sum[2] / n], n }); continue }
    if (width > 4 || (n > total * 0.006 && sd >= 30)) continue
    const k = width <= 2.5 ? 2 : 1.5
    for (const i of members) {
      const p = at(i)
      // Grey type stays grey: only a stroke that kept some colour is restored
      // (restoring grey would turn the grain of a wooden menu into orange).
      if (toHsl(p)[1] < 0.12) { type.push(p); continue }
      const [yy, cb, cr] = ycc(p)
      type.push(rgbOfYcc(yy, gcb + (cb - gcb) * k, gcr + (cr - gcr) * k))
    }
  }

  // Coloured type, by hue family, each family the mean of its most saturated
  // fifth. White, black and grey type is not a brand colour.
  const fam = new Map<number, RGB[]>()
  for (const p of type) {
    if (!chromatic(p, 0.2)) continue
    const k = Math.round(toHsl(p)[0] / 30) % 12
    const f = fam.get(k) || []
    f.push(p)
    fam.set(k, f)
  }
  const inks = Array.from(fam.values())
    .filter((pts) => pts.length >= Math.max(30, type.length * 0.03))
    .map((pts) => {
      const best = pts.slice().sort((a, b) => toHsl(b)[1] - toHsl(a)[1]).slice(0, Math.max(8, Math.floor(pts.length * 0.2)))
      return { c: mean(best), share: pts.length / total }
    })
    .filter((x) => hueGap(x.c, g) >= 20 || Math.abs(toHsl(x.c)[2] - toHsl(g)[2]) > 0.45)
    .sort((a, b) => b.share - a.share)
  // Flat shapes of one colour, merged: a word of five letters is one colour.
  const flatShapes: { c: RGB; share: number }[] = []
  for (const x of shapes.sort((a, b) => b.n - a.n)) {
    const m = flatShapes.find((f) => dist(f.c, x.c) < 36)
    if (m) { const t = m.share + x.n / total; m.c = m.c.map((v, i) => (v * m.share + x.c[i] * (x.n / total)) / t) as RGB; m.share = t }
    else flatShapes.push({ c: x.c, share: x.n / total })
  }
  return { graphic: blocks ? flat / blocks : 0, ground: { c: g, share: near / total }, inks, shapes: flatShapes.filter((x) => chromatic(x.c, 0.18) || toHsl(x.c)[2] < 0.09) }
}

/** RGB ⇄ YCbCr (JPEG's own), to move a colour without moving its brightness. */
function ycc([r, g, b]: RGB): [number, number, number] {
  return [0.299 * r + 0.587 * g + 0.114 * b, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b]
}
function rgbOfYcc(y: number, cb: number, cr: number): RGB {
  const c = (v: number) => Math.max(0, Math.min(255, v))
  return [c(y + 1.402 * (cr - 128)), c(y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128)), c(y + 1.772 * (cb - 128))]
}

/** The main colours of a photograph of a room or a front (k-means, as the old reader did). */
async function readPlace(buf: Buffer, k = 6): Promise<{ c: RGB; share: number }[]> {
  const raw = await sharp(buf).rotate().resize(48, 48, { fit: 'cover' }).removeAlpha().raw().toBuffer()
  const pts: RGB[] = []
  for (let i = 0; i < raw.length; i += 3) pts.push([raw[i], raw[i + 1], raw[i + 2]])
  let cs: RGB[] = Array.from({ length: k }, (_, i) => pts[Math.floor((i + 0.5) * pts.length / k)])
  let as: number[] = []
  for (let it = 0; it < 8; it++) {
    as = pts.map((p) => { let bi = 0, bd = Infinity; cs.forEach((c, j) => { const d = dist(p, c); if (d < bd) { bd = d; bi = j } }); return bi })
    cs = cs.map((c, j) => { const m = pts.filter((_, i) => as[i] === j); return m.length ? mean(m) : c })
  }
  return cs.map((c, j) => ({ c, share: as.filter((a) => a === j).length / pts.length }))
}

/** A logo's own colour: the main colour of its opaque, coloured pixels. */
async function readLogo(buf: Buffer): Promise<RGB | null> {
  const { data, info } = await sharp(buf).rotate().resize(96, 96, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const fam = new Map<number, RGB[]>()
  for (let i = 0; i < info.width * info.height; i++) {
    const c: RGB = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    if (data[i * 4 + 3] < 128 || !chromatic(c, 0.22)) continue
    const k = Math.round(toHsl(c)[0] / 30) % 12
    const f = fam.get(k) || []
    f.push(c)
    fam.set(k, f)
  }
  const top = Array.from(fam.values()).sort((a, b) => b.length - a.length)[0]
  return top && top.length >= 40 ? mean(top) : null
}

/** A colour a source offers: its weight, and in how many of its pictures it was seen. */
type Cand = { c: RGB; w: number; from: BrandSource; ground: boolean; pics: number }

/** How much a colour found in each source counts. */
const WEIGHT: Record<BrandSource, number> = { menu: 1, social: 0.8, logo: 0.8, place: 0.3 }
const CAP: Record<BrandSource, number> = { menu: 6, social: 12, logo: 3, place: 6 }

/** The colours each source offers, strongest first. */
async function candidates(from: BrandSource, bufs: Buffer[]): Promise<Cand[]> {
  const out: Cand[] = []
  for (const buf of bufs.slice(0, CAP[from])) {
    try {
      if (from === 'place') {
        // Only a real colour of the room: paint, light, a sign. Its walls,
        // ceiling and daylight are greys and creams (saturation under 0.3:
        // «واشلي»'s cream wall #dbd4c7 and grey-blue window light #a5b5c4).
        for (const m of await readPlace(buf)) if (m.share >= 0.06 && chromatic(m.c, 0.3)) out.push({ c: m.c, w: m.share * WEIGHT.place, from, ground: false, pics: 1 })
        continue
      }
      const d = await readDesigned(buf)
      // A plain photo among the posts (a dish, a haircut) is not dressed in
      // the brand's colours: a designed post is mostly flat colour on one ground.
      if (from === 'social' && (d.graphic < 0.5 || !d.ground || d.ground.share < 0.2)) continue
      if (from === 'logo') {
        const ink = await readLogo(buf)
        if (ink) out.push({ c: ink, w: 0.5 * WEIGHT.logo, from, ground: false, pics: 1 })
      }
      if (d.ground && d.ground.share >= 0.12) {
        const [, s, l] = toHsl(d.ground.c)
        // A coloured ground is the brand's colour; a black or charcoal one can
        // be (a black menu, a black sign); white, cream, pale and grey paper
        // never is.
        if ((s >= 0.15 && l >= 0.03 && l <= 0.78) || (l < 0.18 && s < 0.25)) {
          out.push({ c: d.ground.c, w: d.ground.share * WEIGHT[from] * (s >= 0.15 ? 1 : 0.6), from, ground: true, pics: 1 })
        }
      }
      // Flat shapes (a headline, a logo, a band) stand for the brand like a
      // ground does, when they are coloured; type is thin, so its share is
      // scaled up to compete with other type, never with a ground.
      for (const k of d.shapes) if (chromatic(k.c, 0.18)) out.push({ c: k.c, w: Math.min(0.5, k.share * 6) * WEIGHT[from], from, ground: true, pics: 1 })
      for (const k of d.inks) out.push({ c: k.c, w: Math.min(0.3, k.share * 12) * WEIGHT[from], from, ground: false, pics: 1 })
    } catch { /* an unreadable picture gives nothing */ }
  }
  return out
}

/** Near colours as one, their weights added. */
function merge(cands: Cand[]): Cand[] {
  const out: Cand[] = []
  for (const x of cands.slice().sort((a, b) => b.w - a.w)) {
    const near = out.find((m) => dist(m.c, x.c) < 48 || (hueGap(m.c, x.c) < 12 && Math.abs(toHsl(m.c)[2] - toHsl(x.c)[2]) < 0.12 && chromatic(m.c) && chromatic(x.c)))
    if (near) {
      const t = near.w + x.w
      near.c = near.c.map((v, i) => (v * near.w + x.c[i] * x.w) / t) as RGB
      near.w = t
      near.ground = near.ground || x.ground
      near.pics += x.pics
    } else out.push({ ...x })
  }
  return out.sort((a, b) => b.w - a.w)
}

/** The split complement of the primary that sits best beside it: warm beside cool, cool beside warm. */
function thirdOf(p: RGB): RGB {
  const [h, s] = toHsl(p)
  const options = [h + 150, h + 210].map((x) => ((x % 360) + 360) % 360)
  const warm = (x: number) => x < 60 || x > 330
  const hue = options.find(warm) ?? options[0]
  let c = fromHsl(hue, Math.min(0.62, Math.max(0.42, s)), 0.46)
  c = rgbOf(readableTone(hexOf(c), '#ffffff', 4.5)) || c
  return c
}

/** Wood, leather, a tiled or wooden floor: the browns and tans every room has. */
const woody = (c: RGB) => { const [h, s, l] = toHsl(c); return h >= 15 && h <= 50 && s <= 0.75 && l >= 0.15 && l <= 0.72 }

/**
 * A colour the photo judge named, looked for in the pictures themselves: the
 * pixels near its hue that are paint or light (saturated, neither shadow nor
 * glare), and the colour they make together (the median of each of hue,
 * saturation and lightness, so a glowing sign and a painted one agree). Null
 * when the pictures do not show it: half a percent of one picture, or a fifth
 * of that in two. Measured on «واشلي» (2026-11-30): its blue sign and logo
 * cover 0.5–2.5% of five of its ten photos, and give #3da9e9 to the judge's
 * #1ea7e1.
 */
async function seenHue(bufs: Buffer[], named: RGB): Promise<RGB | null> {
  const hue = toHsl(named)[0]
  const hs: number[] = [], ss: number[] = [], ls: number[] = []
  let strong = 0, faint = 0
  for (const buf of bufs.slice(0, 12)) {
    try {
      const { data, info } = await sharp(buf).rotate().resize(200, 200, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      const n = info.width * info.height
      let m = 0
      for (let i = 0; i < n; i++) {
        const [h, s, l] = toHsl([data[i * 3], data[i * 3 + 1], data[i * 3 + 2]])
        let d = h - hue
        if (d > 180) d -= 360
        if (d < -180) d += 360
        if (s >= 0.35 && l >= 0.18 && l <= 0.82 && Math.abs(d) <= 18) { m++; hs.push(d); ss.push(s); ls.push(l) }
      }
      if (m >= n * 0.005) strong++
      else if (m >= n * 0.001) faint++
    } catch { /* an unreadable picture shows nothing */ }
  }
  if (!strong && faint < 2) return null
  const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]
  return fromHsl(hue + med(hs), med(ss), med(ls))
}

/**
 * The brand's roles from its own pictures, sources in Anas's order. Null when
 * no source has a colour of its own (the template's own look then stays).
 * `hint`: colours an AI already named for this business (the photo judge),
 * the first the main one. They decide a room's colour (seenHue), and stand
 * in for a second colour the pixels did not find.
 */
export async function brandRoles(sources: Partial<Record<BrandSource, Buffer[]>>, hint: string[] = []): Promise<BrandRoles | null> {
  const found = new Map<BrandSource, Cand[]>()
  for (const from of SOURCE_ORDER) {
    const bufs = sources[from] || []
    if (bufs.length) found.set(from, merge(await candidates(from, bufs)))
  }
  const hinted = hint.map(rgbOf).filter((c): c is RGB => !!c)
  const agree = (c: Cand) => SOURCE_ORDER.filter((f) => (found.get(f) || []).some((x) => dist(x.c, c.c) < 60 || (hueGap(x.c, c.c) < 14 && chromatic(x.c)))).length
  // A colour of the room alone is the weakest word on a brand: a wooden
  // counter, a wall, a floor. It counts when another source shows it too or
  // the judge named its hue; its browns and tans count only then.
  const backed = (c: Cand) => c.from !== 'place' || agree(c) >= 2 || hinted.some((h) => chromatic(h, 0.15) && hueGap(h, c.c) < 20)

  // The primary: the strongest colour of the first source that has one. A
  // coloured ground beats an ink of the same source (the page is the brand
  // colour; its type is the second colour). A black ground gives way to a
  // colour printed on it (orange titles on a black menu make an orange
  // brand), and is the brand itself when nothing coloured is printed on it.
  let primary: Cand | null = null
  for (const from of SOURCE_ORDER) {
    const list = (found.get(from) || []).filter((c) => !woody(c.c) || backed(c))
    const best = list.find((c) => c.ground && c.w >= 0.08 && chromatic(c.c, 0.15))
      || list.find((c) => chromatic(c.c) && ((c.pics >= 2 && c.w >= 0.01) || c.w >= 0.036 || (c.ground && c.w >= 0.02)))
      || list.find((c) => c.ground && c.w >= 0.08)
    if (best) { primary = best; break }
  }

  // Nothing but the room spoke, and a judge looked at it: its main colour,
  // where the pictures show it. A black it names is taken as it is (a black
  // sign); a white or grey one is no button colour, and the next is asked.
  if ((!primary || primary.from === 'place') && (sources.place || []).length && hinted.length) {
    const all = [...(sources.place || []), ...(sources.logo || []), ...(sources.social || []), ...(sources.menu || [])]
    for (const h of hinted.slice(0, 2)) {
      const [, s, l] = toHsl(h)
      if (s < 0.15) {
        if (l < 0.2) { primary = { c: h, w: 0, from: 'place', ground: false, pics: 0 }; break }
        continue
      }
      if (primary && hueGap(primary.c, h) < 20) break
      const seen = await seenHue(all, h)
      if (seen) { primary = { c: seen, w: 0, from: 'place', ground: false, pics: 0 }; break }
    }
  }
  if (!primary) return null

  // The second: a colour far enough from the primary, from the first source
  // (in the same order) that has one; within a source, a colour another
  // source shows too is the surer one.
  let second: Cand | undefined
  for (const from of SOURCE_ORDER) {
    // Seen once, faintly, it may be a stray object in a photo: it has to be
    // seen twice, or by another source, or be printed boldly. A room's colour
    // has to be backed as well.
    second = (found.get(from) || [])
      .filter((c) => chromatic(c.c, 0.2) && hueGap(c.c, primary!.c) >= 25 && (c.pics >= 2 || agree(c) >= 2 || c.w >= 0.036) && backed(c))
      .map((c) => ({ c, score: c.w * (agree(c) >= 2 ? 1.6 : 1) }))
      .sort((a, b) => b.score - a.score)[0]?.c
    if (second) break
  }
  let secondary: RGB | null = second?.c ?? null
  let secondFrom: BrandSource | 'ai' | undefined = second?.from
  if (!secondary) {
    const named = hint.map(rgbOf).filter((c): c is RGB => !!c && chromatic(c, 0.15) && hueGap(c, primary!.c) >= 25)[0]
    if (named) { secondary = named; secondFrom = 'ai' }
  }
  return {
    primary: hexOf(primary.c),
    secondary: secondary ? hexOf(secondary) : null,
    third: hexOf(thirdOf(primary.c)),
    from: { primary: primary.from, ...(secondFrom ? { secondary: secondFrom } : {}) },
  }
}

/** a over b, `t` of a. */
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)]

/** WCAG AA for text is 4.5:1. The palette aims a little over it, so a checker's rounding never fails a colour. */
const AA = 4.6

/**
 * «ج · هادئ»: a white page, ink text tinted by the brand, the primary on the
 * buttons and the chosen tab, the secondary on prices and small titles.
 * Every value is checked where it is drawn:
 *   accent     stands out on white (3:1, as a button shape must) and carries
 *              its label at 4.5:1 (white, or near-black on a light brand)
 *   secondary  reads on the page and on the cards at 4.5:1
 *   text/muted read on both at 4.5:1 or better
 * Saturation is capped (a brand colour stays itself, never neon).
 */
export function calmPalette(roles: { primary: string; secondary?: string | null }): CalmPalette {
  const P = rgbOf(roles.primary) || [22, 36, 74]
  const [h, s] = toHsl(P)
  const capped = (c: RGB, max: number): RGB => { const [hh, ss, ll] = toHsl(c); return fromHsl(hh, Math.min(ss, max), ll) }
  const white: RGB = [255, 255, 255]
  const surface = hexOf(mix(P, white, 0.045))
  let accent = readableTone(hexOf(capped(P, 0.78)), '#ffffff', 3)
  // The label is white wherever the brand can carry it a little deeper in its
  // own hue (a blue, a green, a teal: «واشلي»'s sky blue #219ce4 becomes
  // #167bb7 under white, not stay under black). An orange, a yellow or a tan
  // turns brown or olive when deepened, and a pink loses itself: those keep
  // their colour and take near-black.
  const deep = readableTone(accent, '#ffffff', 4.5)
  const [ah, , al] = toHsl(rgbOf(accent)!)
  const warm = ah >= 25 && ah <= 75
  if ((!warm && al - toHsl(rgbOf(deep)!)[2] <= 0.12) || contrast(inkOn(accent), accent) < 4.5) accent = deep
  // A margin over 4.5, and on the cards too: the button colour is also drawn as
  // text on the surface. «واشلي»'s #1681a0 read 4.49 under its white label and
  // 4.32 on its cards (paid run 2026-12-01).
  if (accent === deep) accent = readableTone(deep, '#ffffff', AA, [surface])
  const S = rgbOf(roles.secondary || '') || P
  const secondary = readableTone(hexOf(capped(S, 0.75)), '#ffffff', AA, [surface])
  const text = hexOf(fromHsl(h, Math.min(s, 0.22), 0.13))
  const muted = readableTone(hexOf(fromHsl(h, Math.min(s, 0.12), 0.4)), '#ffffff', AA, [surface])
  const border = hexOf(mix(rgbOf(text)!, white, 0.13))
  return { primary: accent, accent, secondary, background: '#ffffff', surface, text, muted, border }
}

/** A photo the photo judge looked at, as much of it as the colours need. */
type Looked = { jpeg: Buffer; src?: string; logoHint?: boolean; v: { kind: string; text?: boolean } }

/**
 * The roles from the photos the judge sorted (the wizard's menu finder, the
 * lead build): its menu pages, its designed posts and profile picture, its
 * logo or sign, its room and front. Dishes, drinks and people are never read.
 * `extra`: pictures that never were on the judge's sheet (the pages of an
 * Instagram menu highlight, the Instagram profile picture).
 */
export async function rolesFromJudged(judged: Looked[], extra: Partial<Record<BrandSource, Buffer[]>> = {}, hint: string[] = []): Promise<BrandRoles | null> {
  const social = (j: Looked) => j.src === 'instagram' || j.src === 'facebook'
  return brandRoles({
    menu: [...(extra.menu || []), ...judged.filter((j) => j.v.kind === 'menu').map((j) => j.jpeg)],
    social: [...(extra.social || []), ...judged.filter((j) => social(j) && j.v.text && j.v.kind !== 'menu').map((j) => j.jpeg)],
    logo: [...(extra.logo || []), ...judged.filter((j) => j.v.kind === 'logo' || j.logoHint).map((j) => j.jpeg)],
    place: [...(extra.place || []), ...judged.filter((j) => j.v.kind === 'exterior' || j.v.kind === 'interior').map((j) => j.jpeg)],
  }, hint)
}
