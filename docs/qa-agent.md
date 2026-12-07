# «فاحص بينون» — the site-quality agent

A headless visitor that opens a site the way a customer's customer does (an
iPhone at 390 and a laptop at 1440, Arabic, no account, no preview link), scrolls
every page, and compares what it was given with what it was supposed to get.

It judges against a **reference**, never against taste. The reference is built
from the site's own data (the props the page was rendered from), the template's
rules, and the house design system. Anything the agent calls wrong, it can name
the rule for.

```
lib/qa/                      reference layer (TypeScript, real app code, bundled by esbuild)
  color.ts                   colour parsing (hex/rgb/color()/oklab/oklch/lab/lch), CIE Lab, ΔE2000, blends, WCAG contrast
  design-system.ts           Beynoun's palette and box system, read off components/app/v6/v6.css
  reference.ts               what each template MUST and MUST NOT show, built from a site's props
  flight.ts                  recovers those props from the page's RSC flight data (no DB, no login)
scripts/qa/
  probe.js                   in-page measurement, plain browser JS (works on any site, ours or not)
  agent.mjs                  crawls, judges, writes one JSON per site + summary.json
  wizard.mjs                 gate 6: walks the build wizards in and out (never presses «ابنِ»)
  shared.mjs                 browser context, probe loader, network watcher
  own-pages.json             the beynoun.com pages own mode checks
```

## Running it

Against a live host (the default is production; pass `--base` for a preview):

```bash
node scripts/qa/agent.mjs --url https://hamoudasalon.beynoun.com          # one customer site
node scripts/qa/agent.mjs --sites targets.json --concurrency 4 --google   # many: [{ "slug": "…" }]
node scripts/qa/agent.mjs --own [--only /,/pricing]                       # beynoun.com itself
node scripts/qa/agent.mjs --sites competitors.json                        # [{ "id","url","facts":{name,phone,address,…} }]
node scripts/qa/wizard.mjs [--storage state.json]                         # demo wizards; real ones with a signed-in test account
```

Output goes to `qa-report/<date>/` (ignored by git): `<id>.json` with gates,
findings and the pages it opened, `summary.json`, and JPEG screenshots under
`shots/`. `--google` checks each site against Google Places (rating, phone,
open/closed) using `GOOGLE_PLACES_API_KEY` or `google_places_api_key`, whichever
answers — in the cloud environment the upper-case one is refused by Places (New).

Two decisions of Anas (2026-11-27) are built in:

- **beynoun.com keeps its boxes as they are.** The boxes and night lights that
  were on the site that day are accepted (`ACCEPTED_OWN_BOXES`,
  `ACCEPTED_OWN_GRADIENTS` in `design-system.ts`). Own mode reports a box only
  when its class is new or it no longer measures what it did then.
- **Templates marked «قريبًا» are not wanted now.** Sites and wizards on them
  (`SOON_TEMPLATES`, read from the live template list in
  `components/zenya/redesign/data.ts`) are left out and named in the log. Add
  `--soon` to check them anyway.

## The gates

| Gate | What it measures | Reference |
|---|---|---|
| 1 Colours | Every painted colour, weighted by area, explained by the site's palette (exactly, or as a blend towards its grounds/ink). Whether the palette is the business's own (`colorOverrides` measured from its photos) or one of ours (stock preset, template default). | `reference.ts` STOCK, `design-system.ts` |
| 2 Design | Horizontal scroll, text under 12 rendered px, Arabic letter-spacing, tap targets (32 coarse / 24 fine), a word broken across two lines inside a button, covered text, contrast (4.5 / 3 large), fixed bars covering the phone screen, font count, text a visitor with Reduce Motion never sees (trap 13). In own mode also: boxes outside the v6 box system, gradients. | `docs/zenya-theme-check.md` floors |
| 3 Information | Each fact in the data (name, phone, services, menu items, prices, reviews…) shows on the site; sections that exist without data; forbidden copy; numbers no source backs; content a phone visitor never sees; duplicate pages; template English. Optional Google truth. | `reference.ts` |
| 4 Requests | Pages that do not open, failed requests (ours high, third party low), page errors, hydration mismatches, broken images, preview-host requests, mixed content. | — |
| 5 Actions | WhatsApp/call/map/email links exist and go to the number/address in the data; dead links; unlabelled buttons; every internal link opens. | `reference.ts` actions |
| 6 Entry & exit | Every wizard: steps advance, «السابق» keeps answers, the rail jumps, a reload restores the draft, «رجوع» leaves to a page that opens, the cookie layer does not block «التالي». Probe on every step against the house system. | `wizard.mjs` |
| 7 Fill | How full each section is against a floor per kind (3 services, 8 menu items, 6 photos…). | `agent.mjs` `want` |

Scores are 0–100 per gate; overall weights information 1.5 and actions 1.2.
A finding is one per *kind* of problem per site, with every page it is on and
up to twelve examples; the penalty grows with distinct offenders and is capped.

## Measurement traps (each one produced false reports before it was fixed)

1. **Reveal-on-scroll.** Content is transparent until it enters the screen and
   some fades out again when it leaves. The probe sweeps the page a screen at a
   time first and counts anything opaque at any point as seen. Content that is
   laid out but never opaque on a phone is reported (usually hover-only).
2. **Rotating sets and closed accordions are not hidden content.** A list whose
   on-show item changes within five seconds is rotating; an ancestor clipped to
   nothing is a closed accordion. Both are skipped.
3. **Contrast from the paint stack, not the parents.** A selected tab's pill, a
   badge tint and a card under a floating label are siblings. Ground is read
   from `elementsFromPoint` under the word with `pointer-events` forced on
   (pills are usually `pointer-events: none`), starting at the word's own
   element — anything above it is a bar passing over, not the ground. Words
   still animating are measured at a later stop. Text over a photo is counted,
   not scored.
4. **Covered text.** Measure the word's rect at test time (marquees move);
   ignore words clipped out of their own window; a see-through link stretched
   over a card hides nothing; a card under its neighbour in a fanned deck is the
   deck. The geometric pass only looks at what hit-testing cannot see (SVG
   icons, `pointer-events: none` layers) and never at fixed/sticky layers.
5. **Smooth scroll (Lenis).** `scrollTo` glides; the probe waits until
   `scrollY` arrives before measuring.
6. **`ERR_ABORTED`** is the browser cancelling (lazy frames, page close), not a
   failure.
7. **Latin words the business gave us** (reviewers' names, English reviews) are
   its own; only Latin from the template is reported.
8. **Headline numbers** are backed when the same number appears anywhere else in
   the data or is the length of a list there.
9. ZoomLock (`zoom: 0.85`) — `outerWidth` is stubbed and type is multiplied by
   the zoom, rects are not (see `docs/zenya-theme-check.md`, traps 1–2).
10. **Tabs draw their panel only when pressed.** The restaurant menu shows one
    category and renders the others on tap, so their dishes are in the props but
    not in the DOM. Before facts are compared, the agent presses every in-page
    button group (two or more short sibling buttons outside forms, dialogs, the
    header, the footer and navigation) and counts what each one shows. Customer
    sites have no `<main>`, and a `<button>` with no `type` reports `submit`, so
    neither can be part of the test. Without this, 12 of 14 restaurants were
    reported as hiding their own menu.
11. **A wizard can open on a «مشروعك أيّ واحد؟» sheet.** The walker answers it with
    the first choice that keeps the visitor in the wizard and records where the
    others go. Restaurant stays (`?kind=restaurant`); every wellness choice leads
    to the services wizard and closing returns to `/templates`, which is reported
    as «لا أحد يصل إلى أسئلة العافية نفسها», not as a stuck step.
12. **A rule on one side is a divider, not a box.** A list whose items are
    separated by a top border, over no ground of their own, is reported as a
    section that is not in a box («قسم مفصول بخط»), not as a box with radius 0. A
    capsule (header pill, chip) is the pill shape; its accent edge is how it shows
    it is selected, so its border is not judged.
13. **Reduce Motion is a different visitor.** Every pass above runs with motion
    on, so a page that reveals its sections only by animating them can be blank
    for someone who turned motion off (iPhone: الإعدادات ← تسهيلات الاستخدام ←
    الحركة ← تقليل الحركة) and still score well. It happened: the wellness
    template's `revealAnim` dropped its start and end states under
    `useReducedMotion()`, the server had already painted every section at
    `opacity: 0`, and nothing ever revealed them. The agent now reads the first
    page twice at phone width, with `reducedMotion: 'no-preference'` and
    `'reduce'`, the same slow sweep both times, and reports the lines only the
    first visitor could read. Three or more lost lines is a finding; fewer can be
    a rotating set that stops when motion is off. `--no-motion` skips the pass.

14. **«NaN» inside a name.** The leftover check once matched «Hanan», a
    reviewer on a photo studio, as NaN. Latin leftovers are whole words, and NaN
    is matched in its own case.
15. **A phone menu animates in.** Pressing an item 600 ms after opening the
    restaurant site's phone menu found no «القائمة» and reported the page as
    unreachable. The walker waits 1.2 s, and falls back to a button's text when
    its accessible name differs.
16. **A bot wall is not a dead link.** Zyda's sites answer 403 to any request
    that is not a browser, their own home page included, so the first run
    against them listed every internal link as broken. A link that gets 401,
    403 or 429 is opened as a page, the way a visitor opens it, before it is
    reported.
17. **Only a mobile takes WhatsApp, and a chain has many numbers.** A
    competitor's facts are Google's listing for one branch. Its phone is
    expected on a WhatsApp button only when it is a mobile (`mobileOf`, the
    rule the builds follow): a landline or a short unified line cannot take
    WhatsApp, and the first Zyda run called three such sites broken. A call
    button to another branch is not a wrong number: on a competitor it counts
    (medium, «لا زر اتصال برقم جوجل») only when no button reaches Google's
    number. Every result now carries `reach` (WhatsApp, call and map links
    counted) so two platforms are compared on the same count.

Checks that only a person had caught before they were added: a word broken
across two lines inside a button («اح / جز» when a long shop name squeezes the
restaurant header; «احج / ز / جلس / تك» when it squeezes the wellness one into
a circle), empty photo frames for dishes without a photo, a kind picker whose
every choice leaves the wizard, and sections that never appear with Reduce
Motion on.

## Competitors

`facts` for a competitor come from Google Places, never from us: name, phone,
address. Their inner pages are discovered from the home page (menu, category,
product, about, contact first). Gate 7 is not scored for them (we do not know
their data); colour discipline (`colorStats`: distinct colours covering 95% of
the paint) is measured the same way on every site so the two can be compared.

Self-serve sign-up, as of 2026-11-26: Zyda asks for a store link first (like
ours) and then a Kuwaiti WhatsApp number (+965, fixed); Mnasati is a sales form
behind Turnstile and reCAPTCHA. Neither can be completed without a GCC number,
so the comparison is against their live customer sites.

## The «الفحص» tab

The admin dashboard (`/dashboard/admin#checks`) shows the last run that was
put there: our averages beside a competitor's, our five weakest sites and our
five commonest problems, each list opening in full with every site's gates,
findings and first screen (layout ج, Anas 2026-12-02). A run gets there with

```bash
node scripts/qa/publish-run.mjs <our run dir> zyda=<their run dir>   # --dry counts it, writes nothing
```

which writes `public.qa_runs` (one row per run: the sites as JSON) and
`public.qa_shots` (phone and laptop first screens; only the newest three runs
keep theirs). It writes with the service key when `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` are set (`node --env-file=.env.local …` on a
laptop), and otherwise with `SUPABASE_ACCESS_TOKEN` through the management API,
which is what a cloud session has. A site the checker could not open goes up
as a 0 with the error as its finding. «مواقعنا» is every published site on a
buildable template (services, wellness, restaurant; storefront is «قريبًا»):

```sql
select slug from themes where is_published and slug is not null and template_type in ('services','wellness','restaurant');
```

`npm run qa:weekly` (`scripts/qa/weekly.mjs`) does all of it in one go: that
list, the six Zyda sites in `scripts/qa/targets/zyda.json`, both runs, then
the publish (`--source scheduled`). It is free (page visits only) and takes
about half an hour for 110 sites. A scheduled cloud session runs it every
week (Anas, 2026-12-02); `--limit 3 --dry` tries it on three sites without
publishing.

## The paid run: real links, the final button pressed

Two scripts do what the agent never does: they paste a real business's links
into a live wizard, answer every step, press the final button and open the
site that comes out. Each run spends money, so run them only when a person has
said the spend is fine (Anas, 2026-11-29). The first run is reported in
`content/research/1-reports/2026-11-29-paid-wizard-run.md`, the re-run after
the build fixes (same businesses, before and after) in
`content/research/1-reports/2026-12-01-paid-rerun.md`.

```bash
# one wizard, end to end; --rehearse stops at the final button (nothing is saved)
npm run qa:build -- --storage state.json --wizard new-barber \
  --maps "https://www.google.com/maps/place/<name>/@<lat>,<lng>,17z" --ig "@handle" [--rehearse] [--out dir]
# every page of a built site, through its own menu (the phone menu on a phone)
npm run qa:pages -- --url https://beynoun.com/preview/restaurant/<id> --storage state.json
```

- `--wizard` is one of new-restaurant, new-barber, new-gym, new-beauty, new-car,
  new-photo, new-services. Wellness has no way in (trap 11).
- `--first-link <url>` pastes that link first (a `maps.google.com/?cid=` link,
  say) and the `--maps` one after it. `--service "<name>"` is the one service a
  «خدمة أخرى» owner types: its links give no services, and the build button
  wants one.
- On an iPhone the shake-to-report strip used to cover «فهمت، أكمل التوليد»;
  the run presses «لاحقًا» when it shows (fixed in `ShakeReport` 2026-12-01).
- It types only what a customer must: a required field still empty after the
  link read gets a fixed, recognisable answer (`TYPED` in the script: phone
  +447700900123, email qa-wizard@beynoun.com, a one-line story). Anything else
  on the site came from the links.
- A free account builds two sites (`enforce_theme_quota`). The five niche
  wizards (barber, gym, beauty, car, photo) build in the browser with no AI, and
  their «معاينة موقعك» sheet is the renderer of the saved site, so
  `--rehearse` measures it at 390 and 1440 (`peek-<width>.jpg`). What a
  rehearsal cannot show is the save and the address.
- `run.json` holds the link-read times, every field after the read, each step,
  the menu found, the build time, the site at both widths and every `/api`
  call with its status and time.
- Cost of one run, 2026-11-29: a Google link read is two Place Details
  (Enterprise + Atmosphere, $0.025 each) and up to ten photos ($0.007 each),
  about $0.12 at list price; an Instagram read is $0.0023 on Apify. Short share
  links (maps.app.goo.gl) are followed, and since PR #110 so are
  `maps.google.com/?cid=` links.
- Cost of one run, 2026-12-01 (after PR #110): the restaurant no longer reads
  the Maps «Menu» tab. It looks for menu pages among the owner's own Google
  photos (Apify, $0.0001 to $0.02), then the Instagram menu highlight (about
  $0.013), and Sonnet reads at most a few pages: about $0.06 to $0.11 of AI. A
  restaurant site costs about $0.24 in all, a «خدمة أخرى» site about $0.18, a
  niche site about $0.12.

## The deep check: every niche, by hand, every two weeks

Anas, 2026-12-07, replacing the weekly run over every customer site («لا تفحص
كل المواقع»): check the SYSTEM and how it works with every live niche, as a
real person would, not as a crawler. Find where a button does nothing, where
the page hangs, where two sections leave an empty band, where good photos
were not fetched, whether page-to-page moves are smooth, whether booking works
to the end, whether the design fits the niche it was built for, how easy the
owner's side (editor, dashboard) is, and what is new since last time. End
with a ranked list of what to improve.

```bash
npm run qa:deep                       # due only every other Monday (from 2026-12-07)
npm run qa:deep -- --force --only barber,cafe
node scripts/qa/hands.mjs --url <page> --out <dir> [--storage s] [--booking]   # one page, by hand
```

- **The account.** `team+qa@beynoun.com` (`scripts/qa/qa-account.mjs`), a
  free account whose site limit was raised to 1000. No password is stored:
  each run sets a fresh one through the management API (`SUPABASE_ACCESS_TOKEN`)
  and signs in on `/login` like a person. Every site it holds is deleted at
  the start and the end of a run, through the app's own delete (pictures too).
- **The businesses.** A real one per niche from the leads list
  (`/mnt/project-files/leads/arab-200/leads.json`, or `QA_LEADS`), a different
  one each run. Spa has no lead of its own: a beauty centre stands in.
- **Per niche:** `build-run.mjs` (the live wizard, real links, the build
  button pressed), the site published from the owner's account under
  `qa-<niche>-<date>-<run>.beynoun.com`, `hands.mjs --booking` on it as a
  visitor, `site-pages.mjs` on every page, `hands.mjs` on its editor.
- **Then** the dashboard (`/dashboard`, sites, bookings, settings) and
  beynoun.com's own pages, as a visitor.
- **`hands.mjs`** keeps a picture of each screen (`shots/<width>-NN.jpg`),
  times the page in (LCP) and every stutter longer than 0.2 s, finds empty
  bands between sections (a stacked hit test, so a photo behind a scrim
  counts as filled), broken and soft pictures, presses every visible button
  and times the first visible change (over 1 s reads as broken), follows
  every link to our own pages and times the move from the tap to the new
  page's words on screen (over 2.5 s is slow), and tells a smooth move inside
  the app from a full reload (the blink a person sees), checks phone, WhatsApp
  and map links, and books: a service, tomorrow, a time, name and number,
  sent. On a preview the booking ends at «معاينة: لم يُرسل», which is right;
  on a published site whose owner has no booking plan the form is replaced by
  «احجز على واتساب», which it notes. Each button is tried on the page as it
  first stood: after anything that changed the page it is opened afresh, and
  a button that cannot be pressed is tried again on a fresh page (and through
  the phone menu) before it counts.
  It answers the cookie question first, as a person does, and leaves the
  owner's preview bar alone.
- **It collects, the session judges.** `summary.json` lists every finding;
  the session that runs it LOOKS at the screenshots, says per niche whether
  the design fits it, tries what `changes.txt` lists first, and writes the
  ranked report (to «البحوث» like every report). Nothing on the site is
  changed by a run: improvements are proposed with a sample first.
- Cost: about $1.3 a run (one restaurant-type AI build ≈ $0.24 × 3, «خدمة
  أخرى» ≈ $0.18, four niche builds ≈ $0.12 each).
- Since PR #129 every wizard takes its links in ONE box («ألصق رابطًا» +
  «أضف»); `build-run.mjs` adds them one by one there and falls back to the
  old per-kind fields.

## What it does not do

The agent never submits a form, presses a final build button, pastes a link
into a wizard (that would scrape and spend), or changes anything; only the paid
run above does, and only when it is asked to. The real wizards are
walked with a disposable test account.
