"use client"

import { ARABIC_TYPE_DEFAULT } from '@/utils/theme-editor-typography'
import { useEffect, useRef, useState } from 'react'
import { ratingOf } from '@/lib/rating'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import { SERVICE_PRESETS } from '@/utils/services/presets'
import type { ServiceInput } from '@/utils/services/input'
import ImageUploadField from '@/components/ImageUploadField'
import DevFillButton from '@/components/DevFillButton'
import ExampleFillButton from '@/components/ExampleFillButton'
import GenerationOverlay from '@/components/GenerationOverlay'
import { useNotify } from '@/components/ui/Notify'
import AiContentDisclaimer from '@/components/AiContentDisclaimer'
import { generateErrorText } from '@/lib/generate-error'
import OwnerReviewsFields, { reviewsPayload, reviewsUrlOf, validReviewsOf, type ReviewDraft, type ReviewsForm } from '@/components/zenya/build/OwnerReviewsFields'
import { calmFor, type CalmPalette } from '@/utils/colour'
import { hoursLine, kindOf, ltr, mobileOf } from '@/utils/links-first'
import { BW_CSS } from '@/components/zenya/build/links-first-css'
import NicheWizard from '@/components/zenya/build/NicheWizard'
import { isLiveKind } from '@/utils/services/kinds'
import KindPicker from '@/components/zenya/build/KindPicker'
import WizardShell, {
  AddButton, Block, Card, Field, Grid, Handoff, Input, Notice, Presets, Review, Textarea, Toggle, Uploads,
  type WizardStep,
} from '@/components/zenya/build/WizardShell'
import LinksBox from '@/components/zenya/build/LinksBox'
import { readOldSite, siteRows, siteSummary, itemsOf, type SiteFound } from '@/components/zenya/build/old-site'

type Form = {
  brand_name: string
  category: string
  city: string
  region: string
  owner_name: string
  years_in_business: string
  phone: string
  whatsapp: string
  email: string
  address: string
  instagram: string
  tiktok: string
  snapchat: string
  facebook: string
  x: string
  youtube: string
  emergency_service: boolean
  availability: string
  response_time: string
  services: Array<{ id: string; name: string; description: string; price_from: string; badge: string }>
  areas_served: string
  differentiators: string
  story_brief: string
  owner_title: string
  quote_seed: string
  hero_image_url: string
  team_image_url: string
  before_image_url: string
  after_image_url: string
  gallery_image_urls: string[]
  review_rating: string
  review_count: string
  reviews: ReviewDraft[]
  reviews_url: string
  licenses: string
  guarantees: string
  promo_offer: string
  style_preset: ServiceInput['style_preset']
} & Links

type Read = 'idle' | 'busy' | 'ok' | 'fail'

/** What /api/niche/google gave for his listing. */
type GoogleFound = {
  place_id?: string; name?: string; latin?: string; type?: string; rating?: number; count?: number; maps_url?: string
  reviews?: { name: string; rating: number; text: string; when?: string }[]
  periods?: Parameters<typeof hoursLine>[0]
  contact?: { phone?: string; address?: string; city?: string; area?: string; country?: string }
  photos?: string[]
}

/**
 * Links first, like the six niche wizards (Anas chose «أ · مثل الستة»,
 * 2026-11-30): his Google Maps listing and his Instagram are read into the
 * answers, he checks what we read, and the photographer picks the photos.
 * All of it is kept with the draft, so a reload never reads (and pays for)
 * his links a second time.
 */
type Links = {
  maps_url: string
  /** The name on the sign in Latin letters (the English half of a two-language Google name). */
  brand_latin: string
  /** He said what we read from his links is right. */
  checked: boolean
  /** What he says we read wrong, kept so the reader can be fixed. */
  scrape_issue: string
  google: GoogleFound | null
  google_photos: string[]
  ig_photos: string[]
  /** His Instagram profile picture, copied to our storage: read for his colours, never shown. */
  ig_logo: string
  ig_done: boolean
  /** The Instagram photos he put in his site. */
  ig_used: string[]
  /** Google photos kept off the site: hidden by him, or turned down by the photographer until he shows them. */
  hidden_photos: string[]
  /** Why the photographer turned a photo down (a face, a woman, a tattoo, a poster), shown under it. */
  photo_why: Record<string, string>
  /** The photographer's gallery, best first. */
  gallery_pick: string[]
  /** He chose the big photo himself: the photographer's pick no longer replaces it. */
  photos_touched: boolean
  /** The photos the photographer already looked at: a new set is looked at again. */
  photos_key: string
  /** His own colours in the calm system («ج · هادئ لكل المواقع»), in this template's keys. */
  own_colors: Record<string, string> | null
  /** Where his main colour was read: his posts, his logo, his place. */
  own_from: string
  /** The sources those colours were read from. */
  own_key: string
  /** «ألوان نشاطك» chosen; '' = the preset's colours. */
  own_look: '' | 'own'
  /** His old website («موقعك السابق»), and what we read from it. */
  website: string
  site: SiteFound | null
}

const LINKS_BLANK: Links = {
  maps_url: '', brand_latin: '', checked: false, scrape_issue: '', google: null, google_photos: [], ig_photos: [], ig_logo: '', ig_done: false, ig_used: [],
  hidden_photos: [], photo_why: {}, gallery_pick: [], photos_touched: false, photos_key: '', own_colors: null, own_from: '', own_key: '', own_look: '', website: '', site: null,
}

/** The lines this wizard once wrote for him: shown on his site when untouched (paid run, 2026-11-29). */
const OLD_AVAILABILITY = 'السبت–الخميس، 8 ص – 6 م'
const OLD_RESPONSE = 'استجابة في نفس اليوم لمعظم مناطق الخدمة'

/** Where his colours were read, in the words of the colour step. */
const OWN_FROM: Record<string, string> = { social: 'من منشوراتك', logo: 'من شعارك', place: 'من صور نشاطك', menu: 'من قائمة أسعارك' }
/** The ready looks in the owner's words: the paid re-run of 2026-12-01 showed «Cobalt» and its English line. */
const LOOKS_AR = SERVICE_PRESETS.map((p) => ({ ...p, name: p.ar.name, vibe: p.ar.vibe, description: p.ar.description }))

function newId() {
  return Math.random().toString(36).slice(2, 9)
}

function buildSampleForm(): Form {
  return {
    brand_name: 'إتقان لخدمات المنازل',
    category: 'السباكة والتكييف',
    city: 'الرياض',
    region: 'منطقة الرياض',
    owner_name: 'خالد العتيبي',
    years_in_business: '12 سنة',
    phone: '+966 11 555 0187',
    whatsapp: '+966 55 555 0187',
    email: 'hello@itqan.sa',
    instagram: '@itqan.sa',
    tiktok: '',
    snapchat: 'itqan.sa',
    facebook: '',
    x: '',
    youtube: '',
    address: 'طريق الملك فهد، حي العليا، الرياض',
    emergency_service: true,
    availability: 'السبت–الخميس، 8 ص – 6 م',
    response_time: 'استجابة في نفس اليوم لمعظم مناطق الخدمة',
    services: [
      { id: newId(), name: 'إصلاح التسريبات الطارئ', description: 'نتعامل مع انفجار المواسير وطوارئ خطوط المياه خلال ساعتين، ليلًا أو نهارًا.', price_from: 'يبدأ من 129 ﷼', badge: 'على مدار الساعة' },
      { id: newId(), name: 'تركيب سخّانات المياه', description: 'تركيب سخّانات فورية وتقليدية بضمان 10 سنوات.', price_from: 'يبدأ من 1,490 ﷼', badge: 'الأكثر طلبًا' },
      { id: newId(), name: 'صيانة التكييف', description: 'فحص من 21 نقطة في الربيع أو الخريف ليعمل نظامك بأعلى كفاءة.', price_from: 'يبدأ من 89 ﷼', badge: 'موسمي' },
    ],
    areas_served: 'العليا\nالملقا\nحطين\nالنرجس\nالياسمين',
    differentiators: 'أسعار مقطوعة معلنة مسبقًا — دون مفاجآت\nفنّيون مرخّصون ومعتمدون\nخدمة في نفس اليوم عبر وسط الرياض\nضمان على جودة العمل لسنتين',
    story_brief: 'بدأت «إتقان» عام 2013 بشاحنة واحدة في شرق الرياض. نشأ خالد وهو يصلح الأشياء في مواقع عمل والده — وكانت القاعدة دائمًا «اتركه أنظف مما وجدته». وبعد اثنتي عشرة سنة، لا يزال ذلك معيارنا. نصل في الموعد، ونقدّم أسعارًا مقطوعة، ونعامل كل بيت كأنه بيتنا.',
    owner_title: 'المؤسّس وكبير الفنّيين',
    quote_seed: 'أسعار صادقة وعمل نظيف — هذا هو العمل كله.',
    hero_image_url: '',
    team_image_url: '',
    before_image_url: '',
    after_image_url: '',
    gallery_image_urls: [],
    review_rating: '4.9',
    review_count: '+320',
    reviews: [
      { id: newId(), name: 'سلطان ح.', text: 'اتصلت الصبح على تسريب تحت المغسلة، ووصل الفني قبل الظهر. السعر نفس اللي قالوه بالتلفون.', detail: 'إصلاح التسريبات الطارئ', rating: '5' },
    ],
    reviews_url: '',
    licenses: 'رخصة سباكة احترافية رقم M-39817\nشهادة اعتماد فنّي',
    guarantees: 'ضمان على جودة العمل لسنتين\nرضا تام أو نعيد العمل',
    promo_offer: 'فحص مجاني مع أي عرض سعر للتركيب',
    style_preset: 'cobalt',
    ...LINKS_BLANK,
  }
}

const INITIAL_FORM: Form = {
  brand_name: '',
  category: '',
  city: '',
  region: '',
  owner_name: '',
  years_in_business: '',
  phone: '',
  whatsapp: '',
  email: '',
  instagram: '',
  tiktok: '',
  snapchat: '',
  facebook: '',
  x: '',
  youtube: '',
  address: '',
  emergency_service: false,
  availability: '',
  response_time: '',
  services: [{ id: newId(), name: '', description: '', price_from: '', badge: '' }],
  areas_served: '',
  differentiators: '',
  story_brief: '',
  owner_title: '',
  quote_seed: '',
  hero_image_url: '',
  team_image_url: '',
  before_image_url: '',
  after_image_url: '',
  gallery_image_urls: [],
  review_rating: '',
  review_count: '',
  reviews: [],
  reviews_url: '',
  licenses: '',
  guarantees: '',
  promo_offer: '',
  style_preset: 'cobalt',
  ...LINKS_BLANK,
}

const EMAIL_RE = /^\S+@\S+\.\S+$/

/**
 * The general wizard's answers outlive a reload (a call, another app), kept in
 * this browser per account like the niche and restaurant wizards' drafts.
 */
const DRAFT_PREFIX = 'beynoun:services-form:v1:'
function loadDraft(userId: string): Form | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + userId) || 'null')
    // Over the defaults: a draft saved before a field existed still loads.
    if (d && Array.isArray(d.services) && Array.isArray(d.reviews)) {
      // The lines we once wrote for him are not his: an untouched one is emptied.
      if (d.availability === OLD_AVAILABILITY) d.availability = ''
      if (d.response_time === OLD_RESPONSE) d.response_time = ''
      return { ...INITIAL_FORM, ...d } as Form
    }
  } catch { /* unreadable: start empty */ }
  return null
}

/** What the general wizard's category starts as, for a kind picked in the sheet. */
const KIND_CATEGORY: Record<string, string> = {}

/**
 * /theme/new/services. The owner arrives here from a template's «ابنِ», so
 * the kind sheet opens first (Anas, 2026-11-10): a barber goes straight to
 * the barber's questions, every other kind to the general services wizard
 * with its category already written. ?kind= keeps the choice on reload.
 */
export default function ServicesWizardPage() {
  const router = useRouter()
  const [kind, setKind] = useState<string | null | undefined>(undefined)
  const [authed, setAuthed] = useState(false)
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('kind')
    setKind(k)
    let cancelled = false
    createClient().auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return
      if (!user) { router.push('/login?mode=signup&next=' + encodeURIComponent('/theme/new/services' + (k ? '?kind=' + k : ''))); return }
      setAuthed(true)
    })
    return () => { cancelled = true }
  }, [router])
  const choose = (id: string | null) => {
    const u = new URL(window.location.href)
    if (id) u.searchParams.set('kind', id); else u.searchParams.delete('kind')
    window.history.replaceState(null, '', u.toString())
    setKind(id)
    window.scrollTo({ top: 0 })
  }
  if (kind === undefined || !authed) {
    return <div className="grid min-h-[60vh] place-items-center text-[14.5px] font-medium opacity-70">جارٍ التحميل…</div>
  }
  if (isLiveKind(kind)) return <NicheWizard key={kind} kind={kind} onBack={() => choose(null)} />
  return (
    <>
      <GeneralServicesWizard key={kind || 'none'} category={kind ? KIND_CATEGORY[kind] : undefined} onBack={kind ? () => choose(null) : undefined} />
      {kind ? null : <KindPicker group="services" onPick={choose} />}
    </>
  )
}

function GeneralServicesWizard({ category, onBack }: { category?: string; onBack?: () => void }) {
  const router = useRouter()
  const { toast, confirm } = useNotify()
  const [authReady, setAuthReady] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [restored, setRestored] = useState(false)
  const [form, setForm] = useState<Form>(() => ({ ...INITIAL_FORM, category: category || '' }))
  // The form the wizard opened with: no draft is kept until it changes.
  const blank = useRef(form)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorKey, setErrorKey] = useState(0)
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  const [acked, setAcked] = useState(false)
  const [step, setStep] = useState(0)
  // Links first: what Google and Instagram gave us.
  const [gState, setGState] = useState<Read>('idle')
  const [gMsg, setGMsg] = useState('')
  const [igState, setIgState] = useState<Read>('idle')
  const [igMsg, setIgMsg] = useState('')
  const [siteRun, setSiteRun] = useState<'idle' | 'busy' | 'fail'>('idle')
  const [siteMsg, setSiteMsg] = useState('')
  const [picking, setPicking] = useState(false)
  const lookTouched = useRef(false)

  useEffect(() => {
    let cancelled = false
    createClient().auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return
      if (!user) {
        router.push('/login?mode=signup&next=/theme/new/services')
        return
      }
      setUserId(user.id)
      const draft = loadDraft(user.id)
      if (draft) {
        setForm(draft)
        // What his links gave stays read: a reload does not read (and pay for) them again.
        setGState(draft.google ? 'ok' : 'idle')
        setIgState(draft.ig_done ? 'ok' : 'idle')
        lookTouched.current = !!draft.own_colors && draft.own_look === ''
        setRestored(true)
      }
      setAuthReady(true)
    })
    return () => { cancelled = true }
  }, [router])

  useEffect(() => {
    if (!userId || form === blank.current) return
    try { localStorage.setItem(DRAFT_PREFIX + userId, JSON.stringify(form)) } catch { /* storage full or blocked: the answers stay on the page */ }
  }, [userId, form])

  function dropDraft() {
    if (!userId) return
    try { localStorage.removeItem(DRAFT_PREFIX + userId) } catch { /* nothing was kept */ }
  }
  async function startFresh() {
    const { confirmed } = await confirm({ title: 'مسح النموذج والبدء من جديد؟', message: 'ستُحذف مسوّدتك الحالية.', confirmText: 'ابدأ من جديد', tone: 'danger' })
    if (!confirmed) return
    dropDraft()
    const fresh = { ...INITIAL_FORM, category: category || '' }
    blank.current = fresh
    lookTouched.current = false
    setForm(fresh)
    setGState('idle'); setGMsg(''); setIgState('idle'); setIgMsg('')
    setRestored(false)
    setError(null)
    setStep(0)
  }

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }
  function updateService(id: string, patch: Partial<Form['services'][number]>) {
    setForm((prev) => ({ ...prev, services: prev.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
  }
  function addService() {
    setForm((prev) => ({ ...prev, services: [...prev.services, { id: newId(), name: '', description: '', price_from: '', badge: '' }] }))
  }
  function removeService(id: string) {
    setForm((prev) => ({ ...prev, services: prev.services.filter((s) => s.id !== id) }))
  }
  function setGalleryAt(idx: number, url: string) {
    setForm((prev) => {
      const next = [...prev.gallery_image_urls]
      if (url) next[idx] = url
      else next.splice(idx, 1)
      return { ...prev, gallery_image_urls: next.filter(Boolean) }
    })
  }

  // ── Links first: his Google listing and his Instagram, read into the answers ──
  async function fetchGoogle() {
    if (!form.maps_url.trim() || gState === 'busy') return
    setGState('busy'); setGMsg('')
    try {
      const res = await fetch('/api/niche/google', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: form.maps_url.trim(), name: form.brand_name, city: form.city }),
      })
      const j: GoogleFound & { error?: string } = await res.json().catch(() => ({}))
      if (!res.ok) {
        setGState('fail')
        setGMsg(j?.error === 'not_google_link' ? 'هذا ليس رابط خرائط جوجل. انسخه من زر «مشاركة» في الخرائط.'
          : j?.error === 'not_found' ? 'لم نجد المكان من هذا الرابط. جرّب رابط «مشاركة» من صفحة نشاطك في الخرائط.'
          : j?.error === 'too_many' ? 'محاولات كثيرة. انتظر قليلًا ثم أعد.'
          : j?.error === 'sign_in' ? 'سجّل الدخول لنجلب بياناتك من جوجل.'
          : 'تعذّر الوصول إلى جوجل الآن. يمكنك المتابعة، ونعيد المحاولة عند البناء.')
        return
      }
      const line = hoursLine(j.periods)
      // The reviews a business would show: 4 stars and up, each with its writer's name.
      const good = (j.reviews || []).filter((r) => r.text && r.name && r.rating >= 4).slice(0, 5)
      const photos = Array.isArray(j.photos) ? j.photos : []
      setForm((p) => ({
        ...p,
        google: { place_id: j.place_id, name: j.name, latin: j.latin, type: j.type, rating: j.rating, count: j.count, maps_url: j.maps_url, reviews: j.reviews, periods: j.periods, contact: j.contact, photos },
        // The Arabic name is the site's name; the English half of a two-language Google name is the Latin one.
        brand_name: p.brand_name || j.name || '',
        brand_latin: p.brand_latin || j.latin || '',
        category: p.category || j.type || '',
        // His links carry no list of services, and the build needs one: Google's
        // word for the place starts it («مغسلة ملابس»), for him to rename (paid
        // re-run 2026-12-01). Never over a service he wrote.
        services: p.services.some((x) => x.name.trim()) || !kindOf(j.type) ? p.services
          : [{ ...(p.services[0] || { id: newId(), description: '', price_from: '', badge: '' }), name: kindOf(j.type) }, ...p.services.slice(1)],
        city: p.city || j.contact?.city || '',
        region: p.region || j.contact?.area || '',
        address: p.address || j.contact?.address || '',
        phone: p.phone || j.contact?.phone || '',
        // A mobile only: a 9200 line or a landline cannot take WhatsApp.
        whatsapp: p.whatsapp || mobileOf(j.contact?.phone),
        availability: p.availability || line,
        review_rating: p.review_rating || (j.rating ? Number(j.rating).toFixed(1) : ''),
        review_count: p.review_count || (j.count ? String(j.count) : ''),
        reviews_url: p.reviews_url || j.maps_url || '',
        reviews: p.reviews.length ? p.reviews : good.map((r) => ({ id: newId(), name: r.name, text: r.text, rating: String(r.rating), detail: '', origin: 'google' as const, when: r.when })),
        google_photos: photos,
        hero_image_url: p.hero_image_url || photos[0] || '',
      }))
      setGState('ok')
    } catch {
      setGState('fail'); setGMsg('تعذّر الوصول إلى جوجل الآن. يمكنك المتابعة.')
    }
  }

  async function fetchInstagram() {
    if (form.instagram.trim().length < 2 || igState === 'busy') return
    setIgState('busy'); setIgMsg('')
    try {
      const res = await fetch('/api/niche/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instagram: form.instagram.trim() }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setIgState('fail')
        setIgMsg(j?.error === 'not_found' ? 'لم نجد هذا الحساب. تأكد من الاسم، أو تابع بدونه.'
          : j?.error === 'not_instagram' ? 'اكتب اسم الحساب مثل @yourname أو الصق رابطه.'
          : j?.error === 'too_many' ? 'محاولات كثيرة. تابع بدونه الآن.'
          : 'تعذّر قراءة الحساب الآن. تابع بدونه.')
        return
      }
      setForm((p) => ({ ...p, ig_done: true, ig_photos: Array.isArray(j.photos) ? j.photos.filter((u: unknown) => typeof u === 'string') : [], ig_logo: typeof j.logo === 'string' ? j.logo : '' }))
      setIgState('ok')
    } catch { setIgState('fail'); setIgMsg('تعذّر قراءة الحساب الآن. تابع بدونه.') }
  }

  /** His old website. What fills a field fills only an empty one. */
  async function fetchSite() {
    if (form.website.trim().length < 4 || siteRun === 'busy') return
    setSiteRun('busy'); setSiteMsg('')
    const r = await readOldSite(form.website, 'services', false)
    if (!r.ok) { setSiteRun('fail'); setSiteMsg(r.msg); return }
    const s = r.site
    setSiteRun('idle')
    setForm((p) => ({
      ...p, site: s,
      brand_name: p.brand_name || s.name,
      phone: p.phone || s.contact.phone,
      whatsapp: p.whatsapp || mobileOf(s.contact.whatsapp || s.contact.phone),
      email: p.email || s.contact.email,
      address: p.address || s.contact.address,
      availability: p.availability || s.hours,
      story_brief: p.story_brief || s.about,
      instagram: p.instagram || s.socials.instagram || '',
      tiktok: p.tiktok || s.socials.tiktok || '',
      snapchat: p.snapchat || s.socials.snapchat || '',
      facebook: p.facebook || s.socials.facebook || '',
      x: p.x || s.socials.x || '',
      youtube: p.youtube || s.socials.youtube || '',
      maps_url: p.maps_url || s.socials.maps || '',
    }))
  }
  /** His price list from the old site into «خدماتك»: a service he has gets its price, a new one is added. */
  function addSiteServices() {
    setForm((p) => {
      const list = p.services.filter((x) => x.name.trim())
      const norm = (t: string) => t.replace(/\s+/g, ' ').trim()
      for (const c of p.site?.menu || []) for (const it of c.items) {
        const hit = list.find((x) => norm(x.name) === norm(it.name))
        if (hit) { if (it.price) hit.price_from = it.price }
        else list.push({ id: newId(), name: it.name, description: it.description, price_from: it.price, badge: '' })
      }
      return { ...p, services: list.length ? list : p.services }
    })
  }

  // Leaving «روابطك أولًا» reads what he pasted, as the six wizards do.
  useEffect(() => {
    if (steps[step]?.id !== 'check') return
    if (gState === 'idle' && form.maps_url.trim().length > 8) void fetchGoogle()
    if (igState === 'idle' && form.instagram.trim().length >= 2) void fetchInstagram()
    if (!form.site && siteRun === 'idle' && form.website.trim().length >= 4) void fetchSite()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // ── The photographer: once per set of photos, after his links are read ──
  // He casts the big photo, the «من نحن» photo and the gallery, turns down a
  // face, a woman, a tattoo or a poster, and reads his colours from what he
  // sorted (lib/build/pick-photos). One look, about $0.02.
  const reading = gState === 'busy' || igState === 'busy' || siteRun === 'busy'
  const pickKey = [...form.google_photos, ...form.ig_photos, ...(form.site?.photos || [])].filter((u, i, all) => all.indexOf(u) === i).slice(0, 22).join('|')
  async function pickNow(key: string) {
    setPicking(true)
    try {
      const r = await fetch('/api/photos/pick', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photos: key.split('|'), logo: form.ig_logo || undefined, about: [form.category, form.city].filter(Boolean).join('، ') }),
      })
      const j = r.ok ? await r.json().catch(() => null) : null
      const bad: Record<string, string> = {}
      for (const x of Array.isArray(j?.photos) ? j.photos : []) if (x && !x.ok && typeof x.url === 'string') bad[x.url] = String(x.why || '')
      const str = (u: unknown) => (typeof u === 'string' && u && !bad[u] ? u : '')
      const calm: CalmPalette | null = j?.brand?.calm && typeof j.brand.calm.accent === 'string' ? j.brand.calm : null
      setForm((p) => {
        // What the photographer turned down starts off the site; he can show it again.
        const hidden = Array.from(new Set([...p.hidden_photos, ...Object.keys(bad).filter((u) => p.google_photos.includes(u))]))
        const heroOk = p.hero_image_url && !bad[p.hero_image_url] && !hidden.includes(p.hero_image_url)
        const gallery: string[] = (Array.isArray(j?.gallery) ? j.gallery : []).map(str).filter(Boolean)
        const story = p.team_image_url || str(j?.story)
        // No photo good enough for the top (none of «واشلي»'s ten was): the
        // best he kept, as the site would show it, so the step shows the truth.
        const kept = [...gallery, ...p.google_photos.filter((u) => !hidden.includes(u) && !bad[u])].find((u) => u && u !== story) || ''
        const hero = (p.photos_touched && heroOk ? p.hero_image_url : '') || str(j?.hero) || (heroOk ? p.hero_image_url : '') || kept
        // His Instagram photos the photographer put in the site join it; the rest stay his to tap.
        const igPicked = [hero, ...gallery].filter((u) => p.ig_photos.includes(u) || !!p.site?.photos.includes(u))
        return {
          ...p, photos_key: key, hidden_photos: hidden, photo_why: { ...p.photo_why, ...bad }, hero_image_url: hero, gallery_pick: gallery,
          ig_used: Array.from(new Set([...p.ig_used.filter((u) => !bad[u]), ...igPicked])),
          // «من نحن»: the inside of his place or hands at work, never a stock picture while he has his own.
          team_image_url: story,
          ...(calm ? { own_colors: calmFor('general', calm), own_from: String(j.brand.roles?.from?.primary || ''), own_key: 'p:' + key } : {}),
          own_look: calm && !lookTouched.current ? 'own' : p.own_look,
        }
      })
    } catch {
      setForm((p) => ({ ...p, photos_key: key }))
    } finally {
      setPicking(false)
    }
  }
  useEffect(() => {
    if (step < 2 || picking || reading || !pickKey || form.photos_key === pickKey) return
    void pickNow(pickKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, picking, reading, pickKey, form.photos_key])

  // His colours when the photographer gave none (no photos to look at, or the
  // look failed): his posts, his profile picture and his Google photos, read
  // on their own. The pixels decide; no AI.
  const colourAsk = JSON.stringify({ social: form.ig_photos.slice(0, 8), logo: form.ig_logo ? [form.ig_logo] : [], place: form.google_photos.filter((u) => !form.hidden_photos.includes(u)).slice(0, 4) })
  useEffect(() => {
    if (form.own_colors || step < 2 || picking || reading) return
    if (pickKey && form.photos_key !== pickKey) return
    const ask = JSON.parse(colourAsk) as Record<string, string[]>
    if (!Object.values(ask).some((v) => v.length)) return
    const k = 's:' + colourAsk
    if (form.own_key === k) return
    const ctl = new AbortController()
    const t = setTimeout(() => {
      fetch('/api/niche/colors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: colourAsk, signal: ctl.signal })
        .then((r) => (r.ok || r.status === 422 ? r.json() : null))
        .then((j) => {
          if (!j) return
          const calm: CalmPalette | null = j.calm && typeof j.calm.accent === 'string' ? j.calm : null
          setForm((p) => ({
            ...p, own_key: k,
            ...(calm ? { own_colors: calmFor('general', calm), own_from: String(j.roles?.from?.primary || '') } : {}),
            own_look: calm && !lookTouched.current ? 'own' : p.own_look,
          }))
        })
        .catch(() => { /* aborted, or no colour of his own: the presets stay */ })
    }, 600)
    return () => { clearTimeout(t); ctl.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colourAsk, form.own_colors, form.own_key, step, picking, reading, pickKey, form.photos_key])

  // ── The site's photos: the photographer's order first, then the rest he kept ──
  const keptGoogle = form.google_photos.filter((u) => !form.hidden_photos.includes(u))
  const sitePhotos = [...keptGoogle, ...form.ig_used, ...form.gallery_image_urls].filter((u, i, all) => !!u && all.indexOf(u) === i)
  const heroUrl = form.hero_image_url && !form.hidden_photos.includes(form.hero_image_url) ? form.hero_image_url : ''
  // No big photo chosen: his own first photo still beats a stock picture.
  const heroSite = heroUrl || sitePhotos.find((u) => u !== form.team_image_url && /^https?:\/\//.test(u)) || ''
  const galleryUrls = [...form.gallery_pick.filter((u) => sitePhotos.includes(u)), ...sitePhotos]
    .filter((u, i, all) => all.indexOf(u) === i && u !== heroSite && u !== form.team_image_url && /^https?:\/\//.test(u)).slice(0, 8)
  const ownColors = form.own_look === 'own' ? form.own_colors : null
  const g = form.google
  const found = (gState === 'ok' && !!g) || (igState === 'ok' && form.ig_photos.length > 0) || !!form.site

  const validServices = form.services.filter((s) => s.name.trim().length >= 2)
  const validReviews = validReviewsOf(form.reviews)
  function patchReviews(fn: (prev: ReviewsForm) => Partial<ReviewsForm>) {
    setForm((prev) => ({ ...prev, ...fn(prev) }))
  }
  const ok = {
    basics: form.brand_name.trim().length >= 2 && form.category.trim().length >= 2 && form.city.trim().length >= 2,
    contact: form.phone.trim().length >= 4 && EMAIL_RE.test(form.email.trim()),
    services: validServices.length >= 1,
    story: form.story_brief.trim().length >= 20,
  }
  const required = [
    form.brand_name.trim().length >= 2, form.category.trim().length >= 2, form.city.trim().length >= 2,
    form.phone.trim().length >= 4, EMAIL_RE.test(form.email.trim()), validServices.length >= 1, form.story_brief.trim().length >= 20,
  ]
  const pct = Math.round((required.filter(Boolean).length / required.length) * 100)

  function validate(): string | null {
    if (form.brand_name.trim().length < 2) return 'يرجى إدخال اسم النشاط التجاري.'
    if (form.category.trim().length < 2) return 'يرجى إدخال فئة الخدمة.'
    if (form.city.trim().length < 2) return 'يرجى إدخال المدينة الرئيسية.'
    if (form.phone.trim().length < 4) return 'يرجى إدخال رقم هاتف للتواصل.'
    if (!EMAIL_RE.test(form.email.trim())) return 'يرجى إدخال بريد إلكتروني صحيح.'
    if (found && !form.checked) return 'راجع ما جلبناه من روابطك، ثم أكّد أنه صحيح.'
    if (form.story_brief.trim().length < 20) return 'أخبرنا المزيد عن قصة النشاط.'
    if (validServices.length < 1) return 'أضف خدمة واحدة على الأقل لتوليد الموقع.'
    return null
  }

  function buildPayload(): ServiceInput {
    return {
      brand: {
        name: form.brand_name.trim(),
        category: form.category.trim(),
        city: form.city.trim(),
        region: form.region.trim() || undefined,
        owner_name: form.owner_name.trim() || undefined,
        years_in_business: form.years_in_business.trim() || undefined,
        latin: form.brand_latin.trim() || undefined,
      },
      contact: {
        phone: form.phone.trim(),
        // Empty: his phone, when it is a mobile that can take WhatsApp.
        whatsapp: form.whatsapp.trim() || mobileOf(form.phone) || undefined,
        email: form.email.trim(),
        address: form.address.trim() || undefined,
        emergency_service: form.emergency_service,
        availability: form.availability.trim() || undefined,
        response_time: form.response_time.trim() || undefined,
      },
      services: validServices.map((s) => ({
        name: s.name.trim(),
        description: s.description.trim() || undefined,
        price_from: s.price_from.trim() || undefined,
        badge: s.badge.trim() || undefined,
      })),
      social: {
        instagram: form.instagram.trim() || undefined,
        tiktok: form.tiktok.trim() || undefined,
        snapchat: form.snapchat.trim() || undefined,
        facebook: form.facebook.trim() || undefined,
        x: form.x.trim() || undefined,
        youtube: form.youtube.trim() || undefined,
      },
      areas_served: splitLines(form.areas_served).slice(0, 12),
      differentiators: splitLines(form.differentiators).slice(0, 8),
      story: {
        brief: form.story_brief.trim(),
        owner_title: form.owner_title.trim() || undefined,
        quote_seed: form.quote_seed.trim() || undefined,
      },
      visuals: {
        hero_image_url: heroSite || undefined,
        team_image_url: form.team_image_url.trim() || undefined,
        before_image_url: form.before_image_url.trim() || undefined,
        after_image_url: form.after_image_url.trim() || undefined,
        gallery_image_urls: galleryUrls,
      },
      social_proof: {
        review_rating: ratingOf(form.review_rating),
        review_count: form.review_count.trim() || undefined,
        reviews: reviewsPayload(form.reviews),
        reviews_url: reviewsUrlOf(form.reviews_url),
        licenses: splitLines(form.licenses).slice(0, 6),
        guarantees: splitLines(form.guarantees).slice(0, 6),
        promo_offer: form.promo_offer.trim() || undefined,
      },
      style_preset: form.style_preset,
    }
  }

  function fail(msg: string) {
    setError(msg)
    setErrorKey((k) => k + 1)
    const idx = steps.findIndex((s) => !s.optional && !s.complete)
    if (idx >= 0) setStep(idx)
  }

  function startGenerate() {
    setError(null)
    const err = validate()
    if (err) return fail(err)
    if (!acked) { setDisclaimerOpen(true); return }
    void handleGenerate()
  }

  async function handleGenerate() {
    setError(null)
    const err = validate()
    if (err) return fail(err)
    setLoading(true)
    try {
      const payload = buildPayload()
      const generateRes = await fetch('/api/generate-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const generateJson = await generateRes.json()
      if (!generateRes.ok || !generateJson?.content) throw new Error(generateErrorText(generateJson))

      const preset = SERVICE_PRESETS.find((p) => p.id === form.style_preset) || SERVICE_PRESETS[0]
      const saveRes = await fetch('/api/themes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: form.brand_name.trim(),
          images: payload.visuals.gallery_image_urls || [],
          primaryColor: (ownColors || preset.colors).primary,
          secondaryColor: (ownColors || preset.colors).accent,
          content: {
            business_type: 'services', style_preset: form.style_preset, typography_preset: ARABIC_TYPE_DEFAULT.services, services: generateJson.content, input: payload,
            ...(ownColors ? { color_overrides: ownColors } : {}),
            meta: { links_first: true, checked: form.checked, scrape_issue: form.scrape_issue.trim() || undefined, links_read: { google: gState, instagram: igState } },
            ...(form.google?.place_id ? { google: { place_id: form.google.place_id, rating: form.google.rating, count: form.google.count } } : {}),
          },
        }),
      })
      const saveJson = await saveRes.json()
      if (saveRes.status === 401) { router.push('/login?mode=signup&next=/theme/new/services'); return }
      if (saveRes.status === 402) {
        toast({ type: 'warning', message: 'لقد بلغت حدّ القوالب المجانية. يرجى الترقية للمتابعة.' })
        router.push('/pricing')
        return
      }
      if (!saveRes.ok || !saveJson?.id) throw new Error(saveJson?.error || 'فشل الحفظ')
      // The site holds the answers now; the next visit starts a new one.
      dropDraft(); setUserId(null)
      router.push(`/preview/services/${saveJson.id}?created=1`)
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ ما أثناء توليد موقعك.')
      setErrorKey((k) => k + 1)
      setLoading(false)
    }
  }

  // ── «راجع ما وجدناه»: what his links gave, in the six wizards' words ──
  const hoursFrom = hoursLine(g?.periods)
  const readList: { what: string; from: string; where: string }[] = []
  if (gState === 'ok' && g) {
    if (g.name) readList.push({ what: 'الاسم', from: 'من جوجل', where: 'تحت في «بيانات النشاط»' })
    if (g.type) readList.push({ what: 'فئة الخدمة', from: 'من جوجل', where: g.type })
    // The number isolated left to right, or the line shows it backwards («10141 9200 966+»).
    if (g.contact?.phone) readList.push({ what: 'الهاتف', from: 'من جوجل', where: ltr(g.contact.phone) })
    if (g.contact?.address) readList.push({ what: 'العنوان', from: 'من جوجل', where: g.contact.address })
    if (hoursFrom) readList.push({ what: 'أوقات العمل', from: 'من جوجل', where: hoursFrom })
    const rv = form.reviews.filter((r) => r.origin === 'google').length
    if (rv) readList.push({ what: `${rv.toLocaleString('ar')} تقييمات بأسماء كاتبيها`, from: 'من جوجل', where: 'في خطوة التقييمات، احذف ما لا تريده' })
    if (form.google_photos.length) readList.push({ what: `${form.google_photos.length.toLocaleString('ar')} صور`, from: 'من جوجل', where: 'في خطوة الصور، والمصوّر يختار منها صورة الواجهة' })
  }
  if (igState === 'ok' && form.ig_photos.length) readList.push({ what: `${form.ig_photos.length.toLocaleString('ar')} صور`, from: 'من إنستغرام', where: 'في خطوة الصور، اختر منها ما تريد' })
  if (form.site) readList.push(...siteRows(form.site, { menu: itemsOf(form.site.menu) ? 'تحت: أضفها إلى خدماتك بضغطة' : undefined, photos: 'في خطوة الصور، اختر منها ما تريد', about: 'في قصتك، عدّلها هناك' }))
  // A Google name written for search («مغسلة ملابس واشلي غسيل منفرد»), not the sign.
  const longName = gState === 'ok' && form.brand_name.trim().split(/\s+/).length >= 4
  const waNote = form.phone.trim() && !form.whatsapp.trim() && !mobileOf(form.phone)
    ? 'رقم الهاتف ليس جوالًا، فلا يصله واتساب. اكتب رقم جوالك بمفتاح الدولة.' : ''
  const looks = [
    ...(form.own_colors ? [{ id: 'own', name: 'ألوان نشاطك', description: OWN_FROM[form.own_from] ? `أخذناها ${OWN_FROM[form.own_from]}: صفحة بيضاء، ولونك على الأزرار.` : 'صفحة بيضاء، ولونك على الأزرار.', colors: form.own_colors }] : []),
    ...LOOKS_AR,
  ]

  const steps: WizardStep[] = [
    {
      id: 'links',
      title: 'روابطك أولًا',
      sub: 'الصق روابط نشاطك: خرائط جوجل، وحساباتك، وموقعك السابق إن كان لك موقع. نقرؤها ونملأ الأسئلة عنك: الاسم والهاتف والعنوان والأوقات والتقييمات والصور. ليس عندك روابط؟ اضغط «تخطَّ» واكتبها بنفسك.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <LinksBox
            template="الخدمات"
            slots={{
              google: { value: form.maps_url, set: (v) => { update('maps_url', v); setGState('idle'); update('checked', false) } },
              site: { value: form.website, set: (v) => { setForm((p) => ({ ...p, website: v, site: null })); setSiteRun('idle'); setSiteMsg(''); update('checked', false) } },
              instagram: { value: form.instagram, set: (v) => { update('instagram', v); setIgState('idle'); update('checked', false) } },
              tiktok: { value: form.tiktok, set: (v) => update('tiktok', v) },
              snapchat: { value: form.snapchat, set: (v) => update('snapchat', v) },
              facebook: { value: form.facebook, set: (v) => update('facebook', v) },
              x: { value: form.x, set: (v) => update('x', v) },
              youtube: { value: form.youtube, set: (v) => update('youtube', v) },
            }}
            status={{
              google: { state: gState, note: gState === 'ok' ? 'قرأناه.' : gMsg },
              instagram: { state: igState, note: igMsg },
              site: { state: form.site ? 'ok' : siteRun, note: form.site ? siteSummary(form.site, 'قائمة أسعار') : siteMsg },
            }}
          />
          {form.maps_url.trim().length > 8 || form.instagram.trim().length >= 2 || form.website.trim().length >= 4 ? <Notice tone="accent">اضغط «التالي». نقرأ روابطك ونعرض عليك ما وجدناه لتراجعه.</Notice> : null}
        </Grid>
      ),
    },
    {
      id: 'check',
      title: found ? 'راجع ما وجدناه' : 'بيانات النشاط',
      sub: found ? 'هذا ما قرأناه من روابطك، وبه ملأنا الأسئلة. راجعه، وصحّح ما يلزم، ثم أكّد.' : reading ? 'نقرأ روابطك الآن…' : 'اكتب بيانات نشاطك. نضعها في الموقع كما هي.',
      complete: ok.basics && ok.contact && (!found || form.checked),
      note: found && !form.checked ? 'أكّد أن ما جلبناه صحيح.' : 'الاسم، والفئة، والمدينة، والهاتف، والبريد مطلوبة.',
      body: (
        <Grid>
          {reading ? <Notice tone="accent">{gState === 'busy' ? 'نقرأ خرائط جوجل… ' : ''}{igState === 'busy' ? 'نقرأ إنستغرام… ' : ''}{siteRun === 'busy' ? 'نقرأ موقعك السابق، صفحة صفحة… قد يأخذ دقيقة.' : 'يأخذ هذا ثواني.'}</Notice> : null}
          {siteMsg && siteRun === 'fail' ? <Notice tone="bad" action={<button type="button" onClick={() => void fetchSite()}>أعد المحاولة</button>}>{siteMsg}</Notice> : null}
          {gMsg && gState === 'fail' ? <Notice tone="bad">{gMsg}</Notice> : null}
          {igMsg && igState === 'fail' ? <Notice tone="bad">{igMsg}</Notice> : null}
          {gState === 'fail' && form.maps_url.trim() ? <button type="button" className="zb-chip" onClick={fetchGoogle}>أعد قراءة رابط جوجل</button> : null}
          {found ? (
            <Block title="ما وجدناه">
              {gState === 'ok' && g ? (
                <div className="bw-found">
                  {g.photos?.[0] ? <img src={g.photos[0]} alt="" /> : <span className="bw-found-ph" aria-hidden>{(form.brand_name || g.name || 'ن').slice(0, 1)}</span>}
                  <div>
                    <b>{g.name || form.brand_name}</b>
                    {g.rating ? <span className="bw-stars">★ {Number(g.rating).toFixed(1)} <small>· {Number(g.count || 0).toLocaleString('ar')} تقييم</small></span> : null}
                    {g.contact?.address ? <small>{g.contact.address}</small> : null}
                  </div>
                </div>
              ) : null}
              <ul className="bw-src" style={{ marginTop: 12 }}>
                {readList.map((x) => <li key={x.what + x.from}><b>{x.what} <small className="bw-from">{x.from}</small></b><span>{x.where}</span></li>)}
              </ul>
              {form.site && itemsOf(form.site.menu) ? (
                <div style={{ marginTop: 12 }}>
                  <button type="button" className="zb-chip" onClick={addSiteServices}>أضف خدمات موقعك وأسعارها ({itemsOf(form.site.menu).toLocaleString('ar')})</button>
                  <p className="zb-hint">الخدمة الموجودة يتغيّر سعرها فقط، والجديدة تُضاف. تراجعها في خطوة الخدمات.</p>
                </div>
              ) : null}
              {[...form.google_photos, ...form.ig_photos, ...(form.site?.photos || [])].length ? (
                <div className="bw-strip" aria-label="صور وجدناها">
                  {[...form.google_photos, ...form.ig_photos, ...(form.site?.photos || [])].slice(0, 10).map((u) => <img key={u} src={u} alt="" loading="lazy" />)}
                </div>
              ) : null}
            </Block>
          ) : null}
          <Block title="بيانات النشاط" hint={gState === 'ok' ? 'جلبناها من جوجل. عدّل ما يلزم.' : undefined}>
            <Grid>
              <Field label="اسم النشاط" required hint={longName ? 'اسمك على جوجل طويل. اكتبه كما هو على اللافتة.' : undefined}>
                <Input value={form.brand_name} onChange={(e) => update('brand_name', e.target.value)} placeholder="إتقان لخدمات المنازل" />
              </Field>
              <Field label="الاسم بالإنجليزية" hint="إن كان على اللافتة.">
                <Input dir="ltr" value={form.brand_latin} onChange={(e) => update('brand_latin', e.target.value)} placeholder="Name on the sign" />
              </Field>
              <Field label="فئة الخدمة" required>
                <Input value={form.category} onChange={(e) => update('category', e.target.value)} placeholder="سباكة، تكييف، صالون، تنظيف، وكالة..." />
              </Field>
              <Field label="المدينة" required>
                <Input value={form.city} onChange={(e) => update('city', e.target.value)} placeholder="الرياض" />
              </Field>
              <Field label="الحي أو المنطقة">
                <Input value={form.region} onChange={(e) => update('region', e.target.value)} placeholder="العليا" />
              </Field>
              <Field label="العنوان" wide>
                <Input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="طريق الملك فهد، حي العليا، الرياض" />
              </Field>
              <Field label="الهاتف" required>
                <Input dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => update('phone', e.target.value)} placeholder="+966 11 555 0187" />
              </Field>
              <Field label="واتساب" hint={waNote || 'رقم جوال بمفتاح الدولة، مثل ‎+966. يصل إليه سؤال العميل وطلبه.'}>
                <Input dir="ltr" inputMode="tel" value={form.whatsapp} onChange={(e) => update('whatsapp', e.target.value)} placeholder="+966 55 555 0187" />
              </Field>
              <Field label="البريد الإلكتروني" required>
                <Input dir="ltr" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="hello@business.com" />
              </Field>
            </Grid>
          </Block>
          <Block title="الأوقات" optional>
            <Grid>
              <Field label="سطر التوفّر" hint={hoursFrom && form.availability === hoursFrom ? 'من أوقاتك على جوجل.' : 'اتركه فارغًا إن لم تكن متأكدًا. لا نكتب أوقاتًا من عندنا.'}>
                <Input value={form.availability} onChange={(e) => update('availability', e.target.value)} placeholder="السبت–الخميس، 8 ص – 6 م" />
              </Field>
              <Field label="سطر وقت الاستجابة">
                <Input value={form.response_time} onChange={(e) => update('response_time', e.target.value)} placeholder="استجابة في نفس اليوم لمعظم المناطق" />
              </Field>
              <Block>
                <Toggle on={form.emergency_service} onChange={(v) => update('emergency_service', v)}>
                  يقدّم هذا النشاط خدمة طارئة أو عاجلة
                </Toggle>
              </Block>
            </Grid>
          </Block>
          {found ? (
            <Block title="هل ما جلبناه صحيح؟">
              <Toggle on={form.checked} onChange={(v) => update('checked', v)}>راجعت ما جلبناه، وهو صحيح</Toggle>
              <div style={{ marginTop: 12 }}>
                <Field label="في شيء خطأ فيما قرأناه؟" hint="اكتبه لنا. نصلحه في موقعك، ونحسّن طريقة القراءة.">
                  <Textarea rows={3} value={form.scrape_issue} onChange={(e) => update('scrape_issue', e.target.value)} placeholder="مثال: الصور ليست لنشاطي، أو الأوقات قديمة." />
                </Field>
              </div>
            </Block>
          ) : null}
        </Grid>
      ),
    },
    {
      id: 'services',
      title: 'الخدمات',
      sub: 'حتى خدمة واحدة تكفي. أضف المزيد إن كنت تقدّمها — وسنحوّلها إلى قسم خدمات متكامل.',
      complete: ok.services,
      note: 'أضف خدمة واحدة على الأقل.',
      body: (
        <Grid>
          {kindOf(form.google?.type) && form.services[0]?.name === kindOf(form.google?.type) ? (
            <Notice tone="accent">كتبنا أول خدمة من وصف نشاطك في جوجل: «{kindOf(form.google?.type)}». سمّها كما تسمّيها لزبائنك، وأضف خدماتك الأخرى.</Notice>
          ) : null}
          <Block>
            <div className="zb-list">
              {form.services.map((s, i) => (
                <Card key={s.id} title={'الخدمة ' + (i + 1)} onRemove={form.services.length > 1 ? () => removeService(s.id) : undefined} removeLabel={'حذف الخدمة ' + (i + 1)}>
                  <Grid>
                    <Field label="اسم الخدمة">
                      <Input value={s.name} onChange={(e) => updateService(s.id, { name: e.target.value })} placeholder="تركيب سخّانات المياه" />
                    </Field>
                    <Field label="يبدأ من / صيغة عرض السعر">
                      <Input value={s.price_from} onChange={(e) => updateService(s.id, { price_from: e.target.value })} placeholder="يبدأ من 129 ﷼" />
                    </Field>
                    <Field label="وصف موجز" wide>
                      <Input value={s.description} onChange={(e) => updateService(s.id, { description: e.target.value })} placeholder="وصف موجز مبدئي" />
                    </Field>
                    <Field label="شارة">
                      <Input value={s.badge} onChange={(e) => updateService(s.id, { badge: e.target.value })} placeholder="الأكثر طلبًا، استجابة سريعة..." />
                    </Field>
                  </Grid>
                </Card>
              ))}
              <AddButton onClick={addService}>أضف خدمة أخرى</AddButton>
            </div>
          </Block>
        </Grid>
      ),
    },
    {
      id: 'photos',
      title: 'صور نشاطك',
      sub: 'هذه صورك من روابطك. المصوّر اختار منها صورة الواجهة. أخفِ ما لا تريده، واختر غيرها، وأضف صورًا من عندك.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          {picking ? <Notice tone="accent">المصوّر ينظر في صورك ويختار صورة الواجهة… يأخذ هذا ثواني.</Notice> : null}
          <Block title="صورة الواجهة" hint="الصورة الكبيرة أعلى صفحتك. اضغط أي صورة تحت لتجعلها مكانها، أو ارفع غيرها.">
            <ImageUploadField value={heroUrl} onChange={(url) => setForm((p) => ({ ...p, hero_image_url: url, photos_touched: true }))} aspect="wide" />
          </Block>
          {form.google_photos.length ? (
            <Block title="من جوجل" hint="اضغط صورة لتجعلها صورة الواجهة. «إخفاء» يبعدها عن الموقع.">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 10 }}>
                {form.google_photos.map((u) => {
                  const hid = form.hidden_photos.includes(u)
                  const hero = heroUrl === u
                  return (
                    <div key={u} style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
                      <button type="button" onClick={() => !hid && setForm((p) => ({ ...p, hero_image_url: u, photos_touched: true }))} aria-label={hero ? 'صورة الواجهة' : 'اجعلها صورة الواجهة'} style={{ position: 'relative', aspectRatio: '4/3', borderRadius: 10, overflow: 'hidden', outline: hero ? '3px solid var(--violet,#E2532A)' : 'none', outlineOffset: 2, opacity: hid ? 0.35 : 1 }}>
                        <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        {hero ? <span style={{ position: 'absolute', insetInlineStart: 6, top: 6, background: 'var(--violet,#E2532A)', color: '#fff', fontSize: 12, padding: '2px 8px', borderRadius: 99 }}>الواجهة</span> : null}
                      </button>
                      <Toggle on={hid} onChange={(v) => update('hidden_photos', v ? [...form.hidden_photos, u] : form.hidden_photos.filter((x) => x !== u))}>إخفاء</Toggle>
                      {hid && form.photo_why[u] ? <small className="bw-note" style={{ margin: 0 }}>أخفاها المصوّر: {form.photo_why[u]}</small> : null}
                    </div>
                  )
                })}
              </div>
            </Block>
          ) : (
            <Block><Notice>{gState === 'ok' ? 'لم نجد صورًا لنشاطك على جوجل. أضف صورك هنا.' : 'ضع رابط خرائط جوجل في الخطوة الأولى لنجلب صورك، أو أضفها هنا.'}</Notice></Block>
          )}
          {form.ig_photos.length ? (
            <Block title="من إنستغرام" hint="وجدناها في حسابك. اضغط الصورة التي تريدها في موقعك.">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 8 }}>
                {form.ig_photos.map((u) => {
                  const on = form.ig_used.includes(u)
                  return (
                    <div key={u} style={{ display: 'grid', gap: 4, alignContent: 'start' }}>
                      <button type="button" aria-pressed={on} onClick={() => update('ig_used', on ? form.ig_used.filter((x) => x !== u) : [...form.ig_used, u].slice(0, 12))}
                        style={{ position: 'relative', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', outline: on ? '3px solid var(--violet,#E2532A)' : 'none', outlineOffset: 2 }}>
                        <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: on ? 1 : 0.8 }} />
                        {on ? <span style={{ position: 'absolute', insetInlineStart: 6, top: 6, background: 'var(--violet,#E2532A)', color: '#fff', fontSize: 12, padding: '2px 8px', borderRadius: 99 }}>في موقعك</span> : null}
                      </button>
                      {form.photo_why[u] ? <small className="bw-note" style={{ margin: 0 }}>لا يختارها المصوّر: {form.photo_why[u]}</small> : null}
                    </div>
                  )
                })}
              </div>
            </Block>
          ) : null}
          {form.site?.photos.length ? (
            <Block title="من موقعك السابق" hint="وجدناها في موقعك. اضغط الصورة التي تريدها في موقعك الجديد.">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 8 }}>
                {form.site.photos.map((u) => {
                  const on = form.ig_used.includes(u)
                  return (
                    <div key={u} style={{ display: 'grid', gap: 4, alignContent: 'start' }}>
                      <button type="button" aria-pressed={on} onClick={() => update('ig_used', on ? form.ig_used.filter((x) => x !== u) : [...form.ig_used, u].slice(0, 12))}
                        style={{ position: 'relative', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', outline: on ? '3px solid var(--violet,#E2532A)' : 'none', outlineOffset: 2 }}>
                        <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: on ? 1 : 0.8 }} />
                        {on ? <span style={{ position: 'absolute', insetInlineStart: 6, top: 6, background: 'var(--violet,#E2532A)', color: '#fff', fontSize: 12, padding: '2px 8px', borderRadius: 99 }}>في موقعك</span> : null}
                      </button>
                      {form.photo_why[u] ? <small className="bw-note" style={{ margin: 0 }}>لا يختارها المصوّر: {form.photo_why[u]}</small> : null}
                    </div>
                  )
                })}
              </div>
            </Block>
          ) : null}
          <Block title="صور من عندك" optional hint="من شغلكم، ومكانكم، وفريقكم. صور حقيقية فقط.">
            <p className="zb-note">كل ما ترفعه هنا يُحفَظ في معرضك أيضًا، لتعيد استخدامه لاحقًا عند تعديل موقعك.</p>
            <Uploads cols={4}>
              {[...form.gallery_image_urls, ''].slice(0, 8).map((u, i) => (
                <ImageUploadField key={i + ':' + u} value={u} aspect="square" label={`صورة ${i + 1}`} onChange={(url) => setGalleryAt(u ? i : form.gallery_image_urls.length, url)} />
              ))}
            </Uploads>
          </Block>
          <Block title="صور تُعرض في أقسامها" optional>
            <Uploads cols={2}>
              <ImageUploadField label="«من نحن»" value={form.team_image_url} onChange={(url) => update('team_image_url', url)} aspect="square" helper="داخل مكانكم أو فريقكم يعمل. اختارها المصوّر إن وجدها." />
              <ImageUploadField label="قبل" value={form.before_image_url} onChange={(url) => update('before_image_url', url)} aspect="square" helper="تُستخدَم في مقارنة قبل/بعد." />
              <ImageUploadField label="بعد" value={form.after_image_url} onChange={(url) => update('after_image_url', url)} aspect="square" helper="تُستخدَم في مقارنة قبل/بعد." />
            </Uploads>
          </Block>
        </Grid>
      ),
    },
    {
      id: 'social',
      title: 'التقييمات',
      sub: 'تقييمات حقيقية من عملائك فقط. لا نكتب تقييمات من عندنا.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <OwnerReviewsFields form={form} patch={patchReviews} name={form.brand_name} city={form.city} detail={{ label: 'الخدمة (اختياري)', placeholder: 'إصلاح التسريبات' }} />
        </Grid>
      ),
    },
    {
      id: 'story',
      title: 'قصة النشاط',
      sub: 'بضع جمل تكفي. سنصقلها إلى نصوص موقع فاخرة.',
      complete: ok.story,
      note: 'أخبرنا المزيد عن قصة النشاط (20 حرفًا على الأقل).',
      body: (
        <Grid>
          <Field label="ملخّص القصة" required wide>
            <Textarea rows={5} value={form.story_brief} onChange={(e) => update('story_brief', e.target.value)} placeholder="كيف بدأ النشاط، وما الذي يقدّره العملاء أكثر، وما الذي يجعل التجربة مختلفة." />
          </Field>
          <Field label="اسم المالك / المسؤول">
            <Input value={form.owner_name} onChange={(e) => update('owner_name', e.target.value)} placeholder="خالد العتيبي" />
          </Field>
          <Field label="لقب المالك">
            <Input value={form.owner_title} onChange={(e) => update('owner_title', e.target.value)} placeholder="المؤسّس" />
          </Field>
          <Field label="سنوات الخبرة">
            <Input value={form.years_in_business} onChange={(e) => update('years_in_business', e.target.value)} placeholder="12 سنة" />
          </Field>
          <Field label="بذرة اقتباس">
            <Input value={form.quote_seed} onChange={(e) => update('quote_seed', e.target.value)} placeholder="اقتباس قصير يشبه كلام المالك" />
          </Field>
        </Grid>
      ),
    },
    {
      id: 'trust',
      title: 'منطقة الخدمة والثقة',
      sub: 'كلها اختيارية — كلما أضفت أكثر، بدا الموقع أغنى.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <Field label="المناطق المخدومة" wide hint="واحدة في كل سطر.">
            <Textarea rows={4} value={form.areas_served} onChange={(e) => update('areas_served', e.target.value)} placeholder={'العليا\nالملقا\nحطين'} />
          </Field>
          <Field label="عوامل التميّز / نقاط الثقة" wide hint="واحدة في كل سطر.">
            <Textarea rows={4} value={form.differentiators} onChange={(e) => update('differentiators', e.target.value)} placeholder={'أسعار معلنة مسبقًا\nمرخّص ومؤمّن\nعمل نظيف ومتابعة سريعة'} />
          </Field>
          <Field label="الرخص / الشهادات" hint="واحدة في كل سطر.">
            <Textarea value={form.licenses} onChange={(e) => update('licenses', e.target.value)} />
          </Field>
          <Field label="الضمانات / الطمأنة" hint="واحدة في كل سطر.">
            <Textarea value={form.guarantees} onChange={(e) => update('guarantees', e.target.value)} />
          </Field>
          <Field label="عرض ترويجي" wide>
            <Input value={form.promo_offer} onChange={(e) => update('promo_offer', e.target.value)} placeholder="فحص مجاني مع عرض سعر التركيب" />
          </Field>
        </Grid>
      ),
    },
    {
      id: 'style',
      title: 'الألوان',
      sub: form.own_colors ? 'أوّلها ألوان نشاطك. أو اختر شكلًا جاهزًا. تستطيع تغييرها لاحقًا من المحرر.' : 'اختر الشكل الجاهز الأنسب لنشاطك. تستطيع تغييره لاحقًا من المحرر.',
      complete: true,
      body: (
        <Presets presets={looks} value={ownColors ? 'own' : form.style_preset} onChange={(id) => {
          lookTouched.current = true
          if (id === 'own') update('own_look', 'own')
          else setForm((p) => ({ ...p, style_preset: id as Form['style_preset'], own_look: '' }))
        }} />
      ),
    },
    {
      id: 'review',
      title: 'المراجعة',
      sub: 'كل ما ستبني عليه. راجعه قبل التوليد.',
      complete: required.every(Boolean) && (!found || form.checked),
      note: 'ينقص شيء مطلوب في خطوة سابقة.',
      body: (
        <Grid>
          <Review
            facts={[
              { label: 'الحقول المطلوبة', value: `${required.filter(Boolean).length} من ${required.length}` },
              { label: 'الخدمات', value: validServices.length },
              { label: 'التقييمات', value: validReviews.length },
              { label: 'الصور', value: (heroSite ? 1 : 0) + galleryUrls.length },
              { label: 'الألوان', value: ownColors ? 'ألوان نشاطك' : LOOKS_AR.find((p) => p.id === form.style_preset)?.name ?? '—' },
            ]}
            recap={[
              { label: 'اسم النشاط', value: [form.brand_name, form.brand_latin].filter(Boolean).join(' · ') },
              { label: 'فئة الخدمة', value: form.category },
              { label: 'المدينة', value: [form.city, form.region].filter(Boolean).join('، ') },
              { label: 'الهاتف', value: form.phone },
              { label: 'البريد الإلكتروني', value: form.email },
              { label: 'الخدمات', value: validServices.map((s) => s.name).join('، ') },
              { label: 'ملخّص القصة', value: form.story_brief },
            ]}
          >
            <Handoff title="جاهز لتوليد موقعك." body="سنبني موقع نشاطك كاملًا وننقلك إلى المعاينة الحيّة. وكل شيء يبقى قابلًا للتعديل من المحرر." />
          </Review>
        </Grid>
      ),
    },
  ]

  if (!authReady) {
    return <div className="grid min-h-[60vh] place-items-center text-[14.5px] font-medium text-[#56565a]">جارٍ التحميل…</div>
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: BW_CSS }} />
      <DevFillButton onFill={() => setForm(buildSampleForm())} />
      <ExampleFillButton onFill={() => setForm(buildSampleForm())} />
      <WizardShell
        onExit={onBack}
        eyebrow="قالب الخدمات المحلية · حِرَف"
        title="ابنِ موقع خدمات محلية عصريًا."
        sub="أخبرنا بأساسيات النشاط والخدمات التي تقدّمها ولماذا يثق بك العملاء. ستولّد بينون بنية الموقع الكاملة والنصوص والأقسام."
        steps={steps}
        step={step}
        onStep={setStep}
        progress={{ pct }}
        scrollKey={errorKey || undefined}
        notice={error || restored ? (
          <>
            {restored ? (
              <Notice action={<button type="button" onClick={startFresh}>ابدأ من جديد</button>}>
                <strong>حفظنا مسوّدتك.</strong> نُكمل من حيث توقّفت.
              </Notice>
            ) : null}
            {error ? <Notice tone="bad">{error}</Notice> : null}
          </>
        ) : undefined}
        final={{ label: loading ? 'جارٍ توليد موقعك…' : 'ولّد قالب الحِرَف', slide: 'هيا بنا', onClick: startGenerate, busy: loading }}
      />
      <AiContentDisclaimer
        open={disclaimerOpen}
        onClose={() => setDisclaimerOpen(false)}
        onConfirm={() => { setAcked(true); setDisclaimerOpen(false); void handleGenerate() }}
        items={[
          ...(form.licenses.trim() || form.guarantees.trim() ? [] : ['certs' as const]),
          ...(validServices.some((s) => !s.price_from.trim()) ? ['prices' as const] : []),
          ...(validServices.some((s) => !s.description.trim()) || !form.years_in_business.trim() ? ['text' as const] : []),
        ]}
      />
      <GenerationOverlay open={loading} />
    </>
  )
}

function splitLines(value: string) {
  return value.split(/[\n,]/).map((item) => item.trim()).filter((item) => item.length > 0)
}
