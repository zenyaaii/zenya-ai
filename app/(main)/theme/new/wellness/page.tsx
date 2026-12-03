"use client"

import { ARABIC_TYPE_DEFAULT } from '@/utils/theme-editor-typography'
import KindPicker from '@/components/zenya/build/KindPicker'
import { isLiveKind } from '@/utils/services/kinds'
import { useEffect, useState } from 'react'
import { ratingOf } from '@/lib/rating'
import { generateErrorText } from '@/lib/generate-error'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import { WELLNESS_PRESETS } from '@/utils/wellness/presets'
import { WELLNESS_NICHES, getWellnessNiche } from '@/utils/wellness/niches'
import type { WellnessInput } from '@/utils/wellness/input'
import ImageUploadField from '@/components/ImageUploadField'
import DevFillButton from '@/components/DevFillButton'
import ExampleFillButton from '@/components/ExampleFillButton'
import GenerationOverlay from '@/components/GenerationOverlay'
import { useNotify } from '@/components/ui/Notify'
import AiContentDisclaimer from '@/components/AiContentDisclaimer'
import GoogleReviewsImport, { type GoogleFound, type GoogleResult } from '@/components/zenya/build/GoogleReviewsImport'
import { useWizardDraft, clearWizardDraft } from '@/lib/useWizardDraft'
import WizardShell, {
  AddButton, Block, Card, Chips, Field, Grid, Handoff, Hours, Input, Notice, Presets, Review, Select, Textarea, Uploads,
  type WizardStep,
} from '@/components/zenya/build/WizardShell'

type Treatment = { id: string; name: string; category: string; duration: string; price: string; description: string; badge: string }
type TeamMember = { id: string; name: string; title: string; specialty: string; bio: string; image_url: string }
type OwnerReview = { id: string; name: string; text: string; treatment: string; rating: string; origin?: 'google'; when?: string }
type ClassSlot = { id: string; day: string; time: string; name: string; teacher: string; level: string }
type StudioHour = { day: string; label: string; open: string; close: string; closed?: boolean }

function uid() { return Math.random().toString(36).slice(2, 9) }

const DEFAULT_STUDIO_HOURS: StudioHour[] = [
  { day: 'saturday', label: 'السبت', open: '9:00 ص', close: '8:00 م' },
  { day: 'sunday', label: 'الأحد', open: '9:00 ص', close: '8:00 م' },
  { day: 'monday', label: 'الإثنين', open: '9:00 ص', close: '8:00 م' },
  { day: 'tuesday', label: 'الثلاثاء', open: '9:00 ص', close: '8:00 م' },
  { day: 'wednesday', label: 'الأربعاء', open: '9:00 ص', close: '8:00 م' },
  { day: 'thursday', label: 'الخميس', open: '9:00 ص', close: '6:00 م' },
  { day: 'friday', label: 'الجمعة', open: '2:00 م', close: '9:00 م' },
]

function formatHours(hours: StudioHour[]): string {
  return hours
    .map((h) => {
      if (h.closed) return `${h.label} مغلق`
      if (!h.open && !h.close) return ''
      return `${h.label} ${h.open}–${h.close}`
    })
    .filter(Boolean)
    .join(' · ')
}

type Form = {
  niche: string
  brand_name: string
  brand_type: string
  city: string
  region: string
  founded_year: string
  phone: string
  email: string
  address: string
  hours: StudioHour[]
  cancellation_policy: string
  whatsapp: string
  map_url: string
  reviews: OwnerReview[]
  reviews_url: string
  timetable: ClassSlot[]
  philosophy_brief: string
  philosophy_approach: string
  amenities: string
  review_rating: string
  review_count: string
  certifications: string
  hero_image_url: string
  space_image_urls: string[]
  treatments: Treatment[]
  team: TeamMember[]
  style_preset: WellnessInput['style_preset']
}

function buildSampleForm(): Form {
  return {
    niche: 'center',
    brand_name: 'سَكينة للعافية',
    brand_type: 'سبا شامل ويوغا',
    city: 'جدة',
    region: 'منطقة مكة المكرمة',
    founded_year: '2018',
    phone: '+966 12 555 0182',
    email: 'hello@sakeena.sa',
    address: 'طريق الكورنيش، حي الشاطئ، جدة',
    hours: DEFAULT_STUDIO_HOURS.map((h) => ({ ...h })),
    cancellation_policy: 'يلزم إشعار قبل 24 ساعة، وإلا تُطبَّق رسوم 50٪.',
    whatsapp: '+966 55 555 0182',
    map_url: '',
    reviews: [
      { id: uid(), name: 'نورة س.', text: 'أول مرة أجرب الأنسجة العميقة. المعالج سألني عن ظهري قبل ما يبدأ، وطلعت أخف بكثير.', treatment: 'تدليك الأنسجة العميقة', rating: '5' },
    ],
    reviews_url: '',
    timetable: [],
    philosophy_brief: 'سَكينة ملاذ هادئ بُني حول فكرة واحدة: الراحة مهارة، لا ترف. نمزج ممارسات شرقية وغربية — علاجًا جسديًا وتنفّسًا وأعشابًا — بلا مبالغات. الجلسات على مهل، والموسيقى خافتة، وهناك دائمًا شاي.',
    philosophy_approach: 'تكاملي، مراعٍ للراحة النفسية، أقلّ تدخّلًا',
    amenities: 'ساونا بالأشعة تحت الحمراء\nغرف علاج خاصة\nصالة شاي\nكبسولة طفو\nحوض ماء بارد\nحديقة تأمّل',
    review_rating: '4.9',
    review_count: '+480',
    certifications: 'ABMP، AMTA، 500 ساعة RYT، IAYT',
    hero_image_url: '',
    space_image_urls: [],
    treatments: [
      { id: uid(), name: 'تدليك الأنسجة العميقة', category: 'تدليك', duration: '60 دقيقة', price: 'يبدأ من 145 ﷼', description: 'ضغط بطيء ومتواصل يحرّر ما خلّفه الأسبوع من توتّر.', badge: 'الأكثر طلبًا' },
      { id: uid(), name: 'عناية الوجه المميّزة', category: 'عناية بالوجه', duration: '75 دقيقة', price: 'يبدأ من 180 ﷼', description: 'تدليك ليمفاوي وغوا شا وأمصال نباتية مُصمّمة لبشرتك في يومها.', badge: 'مميّزة' },
      { id: uid(), name: 'يوغا استشفائية · خاصة', category: 'يوغا', duration: '60 دقيقة', price: 'يبدأ من 120 ﷼', description: 'وضعيات ثابتة وتمارين تنفّس ووسائد — لجهاز عصبي يحتاج راحة.', badge: '' },
      { id: uid(), name: 'علاج الطفو', category: 'طفو', duration: '60 دقيقة', price: '95 ﷼', description: 'أملاح إبسوم في ماء بحرارة الجسم. سكون بلا أي مؤثّرات.', badge: 'جديد' },
    ],
    team: [
      { id: uid(), name: 'يوسف الحربي', title: 'المؤسّس · كبير المعالجين', specialty: 'الأنسجة العميقة · الاسترخاء · ريكي', bio: 'اثنتا عشرة سنة من العلاج الجسدي بين عدّة مدن. يؤمن بأن الجسد يعرف.', image_url: '' },
      { id: uid(), name: 'خالد منصور', title: 'أخصائي عناية أول', specialty: 'غوا شا · البشرة الحساسة · حب الشباب', bio: 'تدرّب في عدّة دول. يتعامل مع البشرة كأنها حوار هادئ.', image_url: '' },
    ],
    style_preset: 'zen',
  }
}

const INITIAL_FORM: Form = {
  niche: '',
  brand_name: '',
  brand_type: '',
  city: '',
  region: '',
  founded_year: '',
  phone: '',
  email: '',
  address: '',
  hours: DEFAULT_STUDIO_HOURS,
  cancellation_policy: 'يلزم إشعار قبل 24 ساعة',
  whatsapp: '',
  map_url: '',
  reviews: [],
  reviews_url: '',
  timetable: [],
  philosophy_brief: '',
  philosophy_approach: '',
  amenities: '',
  review_rating: '',
  review_count: '',
  certifications: '',
  hero_image_url: '',
  space_image_urls: [],
  treatments: [{ id: uid(), name: '', category: 'تدليك', duration: '60 دقيقة', price: '', description: '', badge: '' }],
  team: [],
  style_preset: 'zen',
}

const TREATMENT_CATEGORIES = ['تدليك', 'عناية بالوجه', 'يوغا', 'يقظة ذهنية', 'علاج جسدي', 'للأزواج', 'الشعر والتجميل', 'العناية بالأظافر', 'ساونا وبخار', 'طفو', 'أخرى']

const EMAIL_RE = /^\S+@\S+\.\S+$/

/**
 * /theme/new/wellness opens with «مشروعك أيّ واحد؟». A gym or a beauty
 * centre is built by the services template's kind pages (people by name,
 * plans with terms, booking), so those picks go there; a spa stays here.
 */
export default function WellnessWizardPage() {
  const router = useRouter()
  const [kind, setKind] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('kind')
    const nk = k === 'spa' ? 'beauty' : k
    if (nk && isLiveKind(nk)) { router.replace('/theme/new/services?kind=' + nk); return }
    setKind(k)
  }, [router])
  const choose = (id: string | null) => {
    if (!id) {
      const u = new URL(window.location.href)
      u.searchParams.delete('kind')
      window.history.replaceState(null, '', u.toString())
      setKind(null)
      return
    }
    // A beauty centre or a spa is built by its own questions and theme (Anas, 2026-11-13).
    const nk = id === 'spa' ? 'beauty' : id
    if (isLiveKind(nk)) { router.push('/theme/new/services?kind=' + nk); return }
    const u = new URL(window.location.href)
    u.searchParams.set('kind', id)
    window.history.replaceState(null, '', u.toString())
    setKind(id)
    window.scrollTo({ top: 0 })
  }
  if (kind === undefined) return null
  return (
    <>
      <WellnessWizard key={kind || 'none'} niche={kind === 'spa' || kind === 'gym' ? kind : undefined} onBack={kind ? () => choose(null) : undefined} />
      {kind ? null : <KindPicker group="wellness" onPick={choose} />}
    </>
  )
}

function WellnessWizard({ niche: startNiche, onBack }: { niche?: string; onBack?: () => void }) {
  const router = useRouter()
  const { toast } = useNotify()
  const [authReady, setAuthReady] = useState(false)
  const [form, setForm] = useState<Form>(INITIAL_FORM)
  useWizardDraft('wellness', form, setForm)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorKey, setErrorKey] = useState(0)
  // Honesty gate: acknowledge that parts of the site are AI-written placeholders.
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  const [acked, setAcked] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    let cancelled = false
    // Guests can browse and fill the wizard; generation gates on auth (401 below).
    createClient().auth.getUser().then(() => { if (!cancelled) setAuthReady(true) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => { if (startNiche) pickNiche(startNiche) }, [startNiche]) // eslint-disable-line react-hooks/exhaustive-deps

  // Picking a niche fills what the owner has not touched yet: the type line,
  // the colour style and the starter sessions. Anything they typed stays.
  function pickNiche(id: string) {
    setForm((prev) => {
      const before = getWellnessNiche(prev.niche)
      const next = getWellnessNiche(id)
      if (!next) return { ...prev, niche: '' }
      const typeUntouched = !prev.brand_type.trim() || prev.brand_type === before?.type
      const styleUntouched = prev.style_preset === (before?.preset ?? INITIAL_FORM.style_preset)
      const sessionsUntouched = prev.treatments.every((t) => !t.name.trim())
      return {
        ...prev,
        niche: next.id,
        brand_type: typeUntouched ? next.type : prev.brand_type,
        style_preset: styleUntouched ? next.preset : prev.style_preset,
        treatments: sessionsUntouched
          ? next.starters.map((t) => ({ id: uid(), name: t.name, category: t.category, duration: t.duration, price: '', description: t.description, badge: '' }))
          : prev.treatments,
      }
    })
  }

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }
  function updateHour(idx: number, patch: Partial<StudioHour>) {
    setForm((prev) => ({ ...prev, hours: prev.hours.map((h, i) => (i === idx ? { ...h, ...patch } : h)) }))
  }
  function setSpaceAt(idx: number, url: string) {
    setForm((prev) => {
      const next = [...prev.space_image_urls]
      if (url) next[idx] = url
      else next.splice(idx, 1)
      return { ...prev, space_image_urls: next.filter(Boolean) }
    })
  }
  function updateTreatment(id: string, patch: Partial<Treatment>) {
    setForm((prev) => ({ ...prev, treatments: prev.treatments.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
  }
  function addTreatment() {
    setForm((prev) => ({ ...prev, treatments: [...prev.treatments, { id: uid(), name: '', category: getWellnessNiche(prev.niche)?.categories[0] ?? 'تدليك', duration: '60 دقيقة', price: '', description: '', badge: '' }] }))
  }
  function removeTreatment(id: string) {
    setForm((prev) => ({ ...prev, treatments: prev.treatments.filter((t) => t.id !== id) }))
  }
  function updateReview(id: string, patch: Partial<OwnerReview>) {
    setForm((prev) => ({ ...prev, reviews: (prev.reviews || []).map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
  }
  function addReview() {
    setForm((prev) => ({ ...prev, reviews: [...(prev.reviews || []), { id: uid(), name: '', text: '', treatment: '', rating: '5' }] }))
  }
  function placeGoogle(r: GoogleResult) {
    setForm((prev) => ({
      ...prev,
      reviews_url: prev.reviews_url?.trim() ? prev.reviews_url : r.place.url,
      review_rating: r.place.rating != null ? r.place.rating.toFixed(1) : prev.review_rating,
      review_count: r.place.count != null ? String(r.place.count) : prev.review_count,
    }))
  }
  function importGoogle(r: GoogleResult, chosen: GoogleFound[]) {
    setForm((prev) => {
      const have = new Set((prev.reviews || []).map((x) => x.name.trim() + '|' + x.text.trim()))
      const fresh = chosen
        .filter((c) => !have.has(c.name + '|' + c.text))
        .map((c) => ({ id: uid(), name: c.name, text: c.text, treatment: '', rating: String(c.rating), origin: 'google' as const, when: c.when || undefined }))
      return {
        ...prev,
        reviews: [...(prev.reviews || []), ...fresh],
        reviews_url: prev.reviews_url?.trim() ? prev.reviews_url : r.place.url,
        review_rating: r.place.rating != null ? r.place.rating.toFixed(1) : prev.review_rating,
        review_count: r.place.count != null ? String(r.place.count) : prev.review_count,
      }
    })
  }
  function removeReview(id: string) {
    setForm((prev) => ({ ...prev, reviews: (prev.reviews || []).filter((r) => r.id !== id) }))
  }
  function updateSlot(id: string, patch: Partial<ClassSlot>) {
    setForm((prev) => ({ ...prev, timetable: (prev.timetable || []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
  }
  function addSlot() {
    setForm((prev) => {
      const list = prev.timetable || []
      const last = list[list.length - 1]
      return { ...prev, timetable: [...(prev.timetable || []), { id: uid(), day: last?.day || 'السبت', time: '', name: '', teacher: last?.teacher || '', level: '' }] }
    })
  }
  function removeSlot(id: string) {
    setForm((prev) => ({ ...prev, timetable: (prev.timetable || []).filter((c) => c.id !== id) }))
  }
  function updateTeam(id: string, patch: Partial<TeamMember>) {
    setForm((prev) => ({ ...prev, team: prev.team.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))
  }
  function addTeamMember() {
    setForm((prev) => ({ ...prev, team: [...prev.team, { id: uid(), name: '', title: '', specialty: '', bio: '', image_url: '' }] }))
  }
  function removeTeamMember(id: string) {
    setForm((prev) => ({ ...prev, team: prev.team.filter((m) => m.id !== id) }))
  }

  const niche = getWellnessNiche(form.niche)
  const categories = niche?.categories ?? TREATMENT_CATEGORIES
  const validReviews = (form.reviews || []).filter((r) => r.name.trim() && r.text.trim().length >= 2)
  const validSlots = (form.timetable || []).filter((c) => c.name.trim().length >= 2 && c.time.trim())
  const runsClasses = niche?.id === 'yoga'
  const validTreatments = form.treatments.filter((t) => t.name.trim().length >= 2)
  const ok = {
    basics: form.brand_name.trim().length >= 2 && form.brand_type.trim().length >= 2 && form.city.trim().length >= 2,
    contact: form.phone.trim().length >= 4 && EMAIL_RE.test(form.email.trim()),
    treatments: validTreatments.length >= 1,
    philosophy: form.philosophy_brief.trim().length >= 20,
  }
  const required = [
    form.brand_name.trim().length >= 2, form.brand_type.trim().length >= 2, form.city.trim().length >= 2,
    form.phone.trim().length >= 4, EMAIL_RE.test(form.email.trim()), ok.treatments, ok.philosophy,
  ]
  const pct = Math.round((required.filter(Boolean).length / required.length) * 100)

  function validate(): string | null {
    if (form.brand_name.trim().length < 2) return 'يرجى إدخال اسم الاستوديو.'
    if (form.brand_type.trim().length < 2) return 'يرجى إدخال نوع الاستوديو (مثلاً: سبا شامل، استوديو يوغا).'
    if (form.city.trim().length < 2) return 'يرجى إدخال المدينة.'
    if (form.phone.trim().length < 4) return 'يرجى إدخال رقم هاتف.'
    if (!EMAIL_RE.test(form.email.trim())) return 'يرجى إدخال بريد إلكتروني صحيح.'
    if (form.philosophy_brief.trim().length < 20) return 'أخبرنا المزيد عن فلسفة الاستوديو أو قصته (20 حرفًا على الأقل).'
    if (validTreatments.length < 1) return 'أضف جلسة واحدة على الأقل لتوليد الموقع.'
    return null
  }

  function buildPayload(): WellnessInput {
    return {
      niche: niche?.id,
      brand: {
        name: form.brand_name.trim(),
        type: form.brand_type.trim(),
        city: form.city.trim(),
        region: form.region.trim() || undefined,
        founded_year: form.founded_year.trim() || undefined,
      },
      contact: {
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim() || undefined,
        hours: formatHours(form.hours) || undefined,
        cancellation_policy: form.cancellation_policy.trim() || undefined,
        // Most owners here take bookings on their mobile, so the phone doubles as WhatsApp.
        whatsapp: (form.whatsapp || '').trim() || form.phone.trim() || undefined,
        map_url: /^https?:\/\//.test((form.map_url || '').trim()) ? form.map_url.trim() : undefined,
      },
      treatments: validTreatments.map((t) => ({
        name: t.name.trim(),
        category: t.category.trim() || undefined,
        duration: t.duration.trim() || undefined,
        price: t.price.trim() || undefined,
        description: t.description.trim() || undefined,
        badge: t.badge.trim() || undefined,
      })),
      team: form.team
        .filter((m) => m.name.trim().length >= 2)
        .map((m) => ({
          name: m.name.trim(),
          title: m.title.trim() || undefined,
          specialty: m.specialty.trim() || undefined,
          bio: m.bio.trim() || undefined,
          image_url: /^https?:\/\//.test(m.image_url) ? m.image_url.trim() : undefined,
        })),
      philosophy: { brief: form.philosophy_brief.trim(), approach: form.philosophy_approach.trim() || undefined },
      amenities: form.amenities.trim() || undefined,
      social_proof: {
        review_rating: ratingOf(form.review_rating),
        review_count: form.review_count.trim() || undefined,
        certifications: form.certifications.trim() || undefined,
        // Clamped to the schema's limits: a long Google review must not block the build.
        reviews: validReviews.slice(0, 12).map((r) => ({
          name: r.name.trim().slice(0, 80),
          text: r.text.trim().slice(0, 600),
          treatment: r.treatment.trim().slice(0, 120) || undefined,
          rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
          origin: r.origin,
          when: r.when?.slice(0, 60),
        })),
        reviews_url: /^https?:\/\//.test((form.reviews_url || '').trim()) ? form.reviews_url.trim() : undefined,
      },
      timetable: runsClasses && validSlots.length
        ? validSlots.map((c) => ({ day: c.day, time: c.time.trim(), name: c.name.trim(), teacher: c.teacher.trim() || undefined, level: c.level.trim() || undefined }))
        : undefined,
      visuals: {
        hero_image_url: /^https?:\/\//.test(form.hero_image_url) ? form.hero_image_url.trim() : undefined,
        space_image_urls: form.space_image_urls.filter(Boolean).join('\n') || undefined,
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
      const genRes = await fetch('/api/generate-wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const genJson = await genRes.json()
      if (!genRes.ok || !genJson?.content) throw new Error(generateErrorText(genJson))

      const preset = WELLNESS_PRESETS.find((p) => p.id === form.style_preset) || WELLNESS_PRESETS[0]
      const saveRes = await fetch('/api/themes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: form.brand_name.trim(),
          images: form.space_image_urls.filter(Boolean),
          primaryColor: preset.colors.primary,
          secondaryColor: preset.colors.accent,
          content: { business_type: 'wellness', style_preset: form.style_preset, typography_preset: ARABIC_TYPE_DEFAULT.wellness, wellness: genJson.content, input: payload },
        }),
      })
      const saveJson = await saveRes.json()
      if (saveRes.status === 401) { router.push('/login?mode=signup&next=/theme/new/wellness'); return }
      if (saveRes.status === 402) { toast({ type: 'warning', message: 'بلغت حدّ القوالب المجانية. يرجى الترقية للمتابعة.' }); router.push('/pricing'); return }
      if (!saveRes.ok || !saveJson?.id) throw new Error(saveJson?.error || 'فشل الحفظ')
      clearWizardDraft('wellness')
      router.push(`/preview/wellness/${saveJson.id}?created=1`)
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ ما. يرجى المحاولة مجددًا.')
      setErrorKey((k) => k + 1)
      setLoading(false)
    }
  }

  const steps: WizardStep[] = [
    {
      id: 'basics',
      title: 'أساسيات الاستوديو',
      sub: 'أساس هوية علامتك وحضورك المحلي.',
      complete: ok.basics,
      note: 'أدخل اسم الاستوديو ونوعه والمدينة.',
      body: (
        <Grid>
          <Block title="ما نوع نشاطك؟" hint={niche ? `${niche.label}: ${niche.hint}. سنختار الصور والأيقونات وطريقة الكتابة والألوان لهذا النشاط.` : 'اختر الأقرب لنشاطك. سنختار الصور والأيقونات وطريقة الكتابة والألوان لهذا النشاط.'}>
            <Chips options={WELLNESS_NICHES.map((n) => ({ id: n.id, label: n.label }))} value={form.niche || ''} onChange={pickNiche} allowNone={false} />
          </Block>
          <Field label="اسم الاستوديو" required>
            <Input value={form.brand_name} onChange={(e) => update('brand_name', e.target.value)} placeholder="سَكينة للعافية" />
          </Field>
          <Field label="نوع الاستوديو" required>
            <Input value={form.brand_type} onChange={(e) => update('brand_type', e.target.value)} placeholder="سبا شامل، استوديو يوغا، مركز عافية..." />
          </Field>
          <Field label="المدينة" required>
            <Input value={form.city} onChange={(e) => update('city', e.target.value)} placeholder="جدة" />
          </Field>
          <Field label="المنطقة">
            <Input value={form.region} onChange={(e) => update('region', e.target.value)} placeholder="منطقة مكة المكرمة" />
          </Field>
          <Field label="سنة التأسيس">
            <Input value={form.founded_year} onChange={(e) => update('founded_year', e.target.value)} placeholder="2018" />
          </Field>
        </Grid>
      ),
    },
    {
      id: 'contact',
      title: 'التواصل والحجز',
      sub: 'كيف يصل إليك العملاء ويحجزون جلساتهم؟',
      complete: ok.contact,
      note: 'أدخل رقم هاتف وبريدًا إلكترونيًا صحيحًا.',
      body: (
        <Grid>
          <Field label="الهاتف" required>
            <Input dir="ltr" value={form.phone} onChange={(e) => update('phone', e.target.value)} placeholder="+966 12 555 0182" />
          </Field>
          <Field label="البريد الإلكتروني" required>
            <Input dir="ltr" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="hello@yourstudio.com" />
          </Field>
          <Field label="العنوان">
            <Input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="طريق الكورنيش، حي الشاطئ، جدة" />
          </Field>
          <Field label="رقم واتساب للحجز" hint="اتركه فارغًا وسنستخدم رقم الهاتف. يظهر زر «احجز على واتساب» بجانب الحجز.">
            <Input dir="ltr" value={form.whatsapp || ''} onChange={(e) => update('whatsapp', e.target.value)} placeholder="+966 55 555 0182" />
          </Field>
          <Field label="رابط الموقع على خرائط Google (اختياري)" hint="إن تركته فارغًا نضع الخريطة من العنوان.">
            <Input dir="ltr" value={form.map_url || ''} onChange={(e) => update('map_url', e.target.value)} placeholder="https://maps.app.goo.gl/..." />
          </Field>
          <Field label="سياسة الإلغاء" wide>
            <Input value={form.cancellation_policy} onChange={(e) => update('cancellation_policy', e.target.value)} placeholder="يلزم إشعار قبل 24 ساعة" />
          </Field>
          <Block title="ساعات العمل" hint="أشِّر على «مغلق» للأيام التي تكون فيها مغلقًا.">
            <Hours hours={form.hours} onChange={updateHour} openPh="9:00 ص" closePh="8:00 م" />
          </Block>
        </Grid>
      ),
    },
    {
      id: 'treatments',
      title: 'الجلسات والخدمات',
      sub: 'حتى جلسة واحدة تكفي. أضف المدّة والسعر حيثما أمكن.',
      complete: ok.treatments,
      note: 'أضف جلسة واحدة على الأقل.',
      body: (
        <Grid>
          <Block>
            <div className="zb-list">
              {form.treatments.map((t, i) => (
                <Card key={t.id} title={'الجلسة ' + (i + 1)} onRemove={form.treatments.length > 1 ? () => removeTreatment(t.id) : undefined} removeLabel={'حذف الجلسة ' + (i + 1)}>
                  <Grid>
                    <Field label="اسم الجلسة">
                      <Input value={t.name} onChange={(e) => updateTreatment(t.id, { name: e.target.value })} placeholder="تدليك الأنسجة العميقة" />
                    </Field>
                    <Field label="الفئة">
                      <Select value={t.category} onChange={(e) => updateTreatment(t.id, { category: e.target.value })}>
                        {(categories.includes(t.category) ? categories : [t.category, ...categories]).map((c) => <option key={c} value={c}>{c}</option>)}
                      </Select>
                    </Field>
                    <Field label="المدّة">
                      <Input value={t.duration} onChange={(e) => updateTreatment(t.id, { duration: e.target.value })} placeholder="60 دقيقة" />
                    </Field>
                    <Field label="السعر">
                      <Input value={t.price} onChange={(e) => updateTreatment(t.id, { price: e.target.value })} placeholder="يبدأ من 120 ﷼" />
                    </Field>
                    <Field label="وصف موجز (اختياري)" wide>
                      <Input value={t.description} onChange={(e) => updateTreatment(t.id, { description: e.target.value })} placeholder="ستكتبه بينون إن تُرك فارغًا" />
                    </Field>
                    <Field label="شارة">
                      <Input value={t.badge} onChange={(e) => updateTreatment(t.id, { badge: e.target.value })} placeholder="الأكثر طلبًا، جديد، مميّزة..." />
                    </Field>
                  </Grid>
                </Card>
              ))}
              <AddButton onClick={addTreatment}>أضف جلسة أخرى</AddButton>
            </div>
          </Block>
        </Grid>
      ),
    },
    ...(runsClasses ? [{
      id: 'timetable',
      title: 'جدول الحصص',
      sub: 'حصص الأسبوع كما تُقام. يظهر في موقعك يومًا بيوم.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <Block hint={(form.timetable || []).length === 0 ? 'أضف الحصص الأسبوعية، أو تخطَّ الخطوة وأضفها لاحقًا من لوحة التحكم.' : undefined}>
            <div className="zb-list">
              {(form.timetable || []).map((c, i) => (
                <Card key={c.id} title={'الحصة ' + (i + 1)} onRemove={() => removeSlot(c.id)} removeLabel={'حذف الحصة ' + (i + 1)}>
                  <Grid>
                    <Field label="اليوم">
                      <Select value={c.day} onChange={(e) => updateSlot(c.id, { day: e.target.value })}>
                        {DEFAULT_STUDIO_HOURS.map((h) => <option key={h.day} value={h.label}>{h.label}</option>)}
                      </Select>
                    </Field>
                    <Field label="الوقت">
                      <Input value={c.time} onChange={(e) => updateSlot(c.id, { time: e.target.value })} placeholder="6:30 ص" />
                    </Field>
                    <Field label="اسم الحصة">
                      <Input value={c.name} onChange={(e) => updateSlot(c.id, { name: e.target.value })} placeholder="يوغا للمبتدئين" />
                    </Field>
                    <Field label="المدرّب (اختياري)">
                      <Input value={c.teacher} onChange={(e) => updateSlot(c.id, { teacher: e.target.value })} placeholder="نورة" />
                    </Field>
                    <Field label="المستوى (اختياري)">
                      <Input value={c.level} onChange={(e) => updateSlot(c.id, { level: e.target.value })} placeholder="مبتدئ، كل المستويات..." />
                    </Field>
                  </Grid>
                </Card>
              ))}
              <AddButton onClick={addSlot}>أضف حصة</AddButton>
            </div>
          </Block>
        </Grid>
      ),
    } satisfies WizardStep] : []),
    {
      id: 'philosophy',
      title: 'قصة الاستوديو وفلسفته',
      sub: 'روح الاستوديو في بضع جمل — ستصقلها بينون.',
      complete: ok.philosophy,
      note: 'أخبرنا المزيد عن فلسفة الاستوديو (20 حرفًا على الأقل).',
      body: (
        <Grid>
          <Field label="ملخّص الفلسفة / القصة" required wide>
            <Textarea rows={5} value={form.philosophy_brief} onChange={(e) => update('philosophy_brief', e.target.value)} placeholder="ما الذي ألهمك لافتتاح هذا الاستوديو؟ بماذا يشعر العملاء عند دخولهم؟" />
          </Field>
          <Field label="النهج الأساسي (اختياري)" wide>
            <Input value={form.philosophy_approach} onChange={(e) => update('philosophy_approach', e.target.value)} placeholder="مثلاً: قائم على الأدلّة، مراعٍ للراحة النفسية، تكاملي..." />
          </Field>
          <Field label="المرافق" wide hint="واحدة في كل سطر أو مفصولة بفواصل.">
            <Textarea rows={4} value={form.amenities} onChange={(e) => update('amenities', e.target.value)} placeholder={'ساونا بالأشعة تحت الحمراء\nغرف علاج خاصة\nصالة شاي'} />
          </Field>
        </Grid>
      ),
    },
    {
      id: 'team',
      title: 'أعضاء الفريق',
      sub: 'أضف أبرز مختصّيك — ستكتب بينون سيرهم إن أعطيتنا تفاصيلهم.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <Block hint={form.team.length === 0 ? 'لم تُضف أعضاء فريق بعد. تخطَّ هذه الخطوة، أو أضف فريقك الحقيقي.' : undefined}>
            <div className="zb-list">
              {form.team.map((m, i) => (
                <Card key={m.id} title={'المختصّ ' + (i + 1)} onRemove={() => removeTeamMember(m.id)} removeLabel={'حذف المختصّ ' + (i + 1)}>
                  <Grid>
                    <Field label="الاسم الكامل">
                      <Input value={m.name} onChange={(e) => updateTeam(m.id, { name: e.target.value })} />
                    </Field>
                    <Field label="اللقب">
                      <Input value={m.title} onChange={(e) => updateTeam(m.id, { title: e.target.value })} placeholder="كبير المعالجين، المؤسّس" />
                    </Field>
                    <Field label="التخصّصات" wide>
                      <Input value={m.specialty} onChange={(e) => updateTeam(m.id, { specialty: e.target.value })} placeholder="الأنسجة العميقة · الاسترخاء · ريكي" />
                    </Field>
                    <Field label="سيرة موجزة" wide>
                      <Textarea value={m.bio} onChange={(e) => updateTeam(m.id, { bio: e.target.value })} placeholder="ستصقلها بينون" />
                    </Field>
                    <Field label="رابط الصورة (اختياري)" wide>
                      <Input dir="ltr" value={m.image_url} onChange={(e) => updateTeam(m.id, { image_url: e.target.value })} placeholder="https://..." />
                    </Field>
                  </Grid>
                </Card>
              ))}
              <AddButton onClick={addTeamMember}>أضف عضو فريق</AddButton>
            </div>
          </Block>
        </Grid>
      ),
    },
    {
      id: 'social',
      title: 'التقييمات',
      sub: 'تقييمات حقيقية من زبائنك فقط. لا نكتب تقييمات من عندنا.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <Field label="رابط نشاطك على خرائط Google (أو Trustpilot أو Facebook)" wide hint="الصق رابط Google واضغط «اجلب تقييماتي». الرابط يظهر أيضًا كزر «اقرأ كل التقييمات» في موقعك.">
            <Input dir="ltr" value={form.reviews_url || ''} onChange={(e) => update('reviews_url', e.target.value)} placeholder="https://maps.app.goo.gl/..." />
          </Field>
          <Block>
            <GoogleReviewsImport url={form.reviews_url || ''} name={form.brand_name} city={form.city} onPlace={placeGoogle} onImport={importGoogle} />
          </Block>
          <Field label="متوسط التقييم" hint="كما يظهر على Google، مثلًا 4.8">
            <Input value={form.review_rating} onChange={(e) => update('review_rating', e.target.value)} placeholder="4.8" />
          </Field>
          <Field label="عدد التقييمات">
            <Input value={form.review_count} onChange={(e) => update('review_count', e.target.value)} placeholder="120" />
          </Field>
          <Block title="تقييمات تريد عرضها" hint={(form.reviews || []).length === 0 ? 'انسخ تقييمات من Google والصقها هنا. تقدر تعدّلها لاحقًا من لوحة التحكم.' : undefined}>
            <div className="zb-list">
              {(form.reviews || []).map((r, i) => (
                <Card key={r.id} title={'التقييم ' + (i + 1)} onRemove={() => removeReview(r.id)} removeLabel={'حذف التقييم ' + (i + 1)}>
                  <Grid>
                    <Field label="اسم الزبون">
                      <Input value={r.name} onChange={(e) => updateReview(r.id, { name: e.target.value })} placeholder="نورة س." />
                    </Field>
                    <Field label="النجوم">
                      <Select value={r.rating} onChange={(e) => updateReview(r.id, { rating: e.target.value })}>
                        {['5', '4', '3', '2', '1'].map((n) => <option key={n} value={n}>{n} من 5</option>)}
                      </Select>
                    </Field>
                    <Field label="نص التقييم" wide>
                      <Textarea rows={3} value={r.text} onChange={(e) => updateReview(r.id, { text: e.target.value })} placeholder="الصق التقييم كما كتبه الزبون" />
                    </Field>
                    <Field label="الجلسة (اختياري)" wide>
                      <Input value={r.treatment} onChange={(e) => updateReview(r.id, { treatment: e.target.value })} placeholder="تدليك الأنسجة العميقة" />
                    </Field>
                  </Grid>
                </Card>
              ))}
              <AddButton onClick={addReview}>أضف تقييمًا</AddButton>
            </div>
          </Block>
          <Field label="الشهادات / العضويات" wide>
            <Input value={form.certifications} onChange={(e) => update('certifications', e.target.value)} placeholder="ABMP، AMTA، 200 ساعة RYT..." />
          </Field>
        </Grid>
      ),
    },
    {
      id: 'visuals',
      title: 'الأصول البصرية',
      sub: 'ارفع صورك الخاصة. تخطَّ خانة وسنملؤها بصور بديلة جميلة.',
      optional: true,
      complete: true,
      body: (
        <Grid>
          <Block>
            <p className="zb-note">كل ما ترفعه هنا يُحفَظ في معرضك لإعادة استخدامه لاحقًا.</p>
            <ImageUploadField label="الصورة الرئيسية" value={form.hero_image_url} onChange={(url) => update('hero_image_url', url)} aspect="wide" helper="الصورة الكبيرة أعلى صفحتك." />
          </Block>
          <Block title="صور الاستوديو / المكان (حتى 8)">
            <Uploads>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <ImageUploadField key={'sp-' + i} value={form.space_image_urls[i] || ''} onChange={(url) => setSpaceAt(i, url)} aspect="square" />
              ))}
            </Uploads>
          </Block>
        </Grid>
      ),
    },
    {
      id: 'style',
      title: 'النمط البصري',
      sub: 'اختر الأسلوب الذي يناسب طاقة استوديوك.',
      complete: true,
      body: <Presets presets={WELLNESS_PRESETS} value={form.style_preset} onChange={(id) => update('style_preset', id as Form['style_preset'])} />,
    },
    {
      id: 'review',
      title: 'المراجعة',
      sub: 'كل ما ستبني عليه. راجعه قبل التوليد.',
      complete: required.every(Boolean),
      note: 'ينقص شيء مطلوب في خطوة سابقة.',
      body: (
        <Grid>
          <Review
            facts={[
              { label: 'الحقول المطلوبة', value: `${required.filter(Boolean).length} من ${required.length}` },
              { label: 'الجلسات', value: validTreatments.length },
              { label: 'الفريق', value: form.team.filter((m) => m.name.trim().length >= 2).length },
              { label: 'التقييمات', value: validReviews.length },
              { label: 'أيام مفتوحة', value: `${form.hours.filter((h) => !h.closed).length} من 7` },
              { label: 'النمط', value: WELLNESS_PRESETS.find((p) => p.id === form.style_preset)?.name ?? '—' },
            ]}
            recap={[
              { label: 'اسم الاستوديو', value: form.brand_name },
              { label: 'النشاط', value: niche?.label ?? 'لم يُحدَّد' },
              { label: 'النوع', value: form.brand_type },
              { label: 'المدينة', value: [form.city, form.region].filter(Boolean).join('، ') },
              { label: 'الهاتف', value: form.phone },
              { label: 'البريد الإلكتروني', value: form.email },
              { label: 'الجلسات', value: validTreatments.map((t) => t.name).join('، ') },
              { label: 'الفلسفة', value: form.philosophy_brief },
            ]}
          >
            <Handoff title="جاهز لتوليد موقع العافية الخاص بك." body="سنبني الموقع كاملًا وننقلك إلى المعاينة الحيّة." />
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
      <DevFillButton onFill={() => setForm(buildSampleForm())} />
      <ExampleFillButton onFill={() => setForm(buildSampleForm())} />
      <WizardShell
        onExit={onBack}
        eyebrow="قالب استوديو العافية"
        title="ابنِ موقعًا لمركزك أو صالونك أو عيادتك."
        sub="اختر نوع نشاطك، وأخبرنا عن جلساتك وفريقك. تولّد بينون موقعًا كاملًا بصور وكلام يناسب نشاطك: واجهة رئيسية وقائمة جلسات والفريق والحجز."
        steps={steps}
        step={step}
        onStep={setStep}
        progress={{ pct }}
        scrollKey={errorKey || undefined}
        notice={error ? <Notice tone="bad">{error}</Notice> : undefined}
        final={{ label: loading ? 'جارٍ توليد موقعك…' : 'ولّد قالب العافية', slide: 'هيا بنا', onClick: startGenerate, busy: loading }}
      />
      <AiContentDisclaimer
        open={disclaimerOpen}
        onClose={() => setDisclaimerOpen(false)}
        onConfirm={() => { setAcked(true); setDisclaimerOpen(false); void handleGenerate() }}
        items={[
          ...(form.review_rating.trim() ? [] : ['rating' as const]),
          ...(form.team.some((m) => m.name.trim().length >= 2 && !m.bio.trim()) ? ['people' as const] : []),
          ...(form.certifications.trim() ? [] : ['certs' as const]),
          ...(validTreatments.some((t) => !t.price.trim()) ? ['prices' as const] : []),
          ...(validTreatments.some((t) => !t.description.trim()) || !form.amenities.trim() ? ['text' as const] : []),
        ]}
      />
      <GenerationOverlay open={loading} />
    </>
  )
}
