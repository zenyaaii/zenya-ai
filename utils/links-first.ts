/**
 * What every links-first wizard shares when it fills its questions from the
 * owner's Google listing: the six niche wizards, the restaurant, and «خدمة
 * أخرى». Which number can take WhatsApp, a number shown inside Arabic text,
 * and Google's week as one line. Pure: safe in client components.
 */
import { DAYS_AR, hoursFromGoogle, timeAr, type BarberGoogle } from '@/utils/services/barber'

/**
 * Mobile numbers, by country. Only a mobile can take WhatsApp: a unified
 * 9200 line or a landline cannot, and a WhatsApp button on one is a dead
 * button on the owner's site (the paid run, 2026-11-29: «واشلي» on 9200).
 * A country missing here is left for the owner to type.
 */
const MOBILE: RegExp[] = [
  /^\+9665\d{8}$/, // Saudi Arabia
  /^\+9715\d{8}$/, // UAE
  /^\+965[569]\d{7}$/, // Kuwait
  /^\+973[36]\d{7}$/, // Bahrain
  /^\+974[3567]\d{7}$/, // Qatar
  /^\+968[79]\d{7}$/, // Oman
  /^\+9627[789]\d{7}$/, // Jordan
  /^\+201[0125]\d{8}$/, // Egypt
  /^\+212[67]\d{8}$/, // Morocco
  /^\+9647\d{9}$/, // Iraq
  /^\+961(3\d{6}|7[01689]\d{6}|81\d{6})$/, // Lebanon
  /^\+9639\d{8}$/, // Syria
  /^\+9705[69]\d{7}$/, // Palestine
  /^\+213[567]\d{8}$/, // Algeria
  /^\+216[2459]\d{7}$/, // Tunisia
  /^\+2189[1-6]\d{7}$/, // Libya
  /^\+9677\d{8}$/, // Yemen
  /^\+2499\d{8}$/, // Sudan
  /^\+905\d{9}$/, // Turkey
  /^\+316\d{8}$/, // Netherlands
  /^\+447\d{9}$/, // United Kingdom
  /^\+491[5-7]\d{8,9}$/, // Germany
]

/** The number as it was written when it is a mobile with its country code; '' otherwise. */
export function mobileOf(p?: string | null): string {
  const s = String(p || '').replace(/[\s().-]/g, '').replace(/^00/, '+')
  return MOBILE.some((r) => r.test(s)) ? String(p).trim() : ''
}

/**
 * What Google calls the place, as the line a wizard asks the owner for: the
 * restaurant's «المطبخ» («مطعم لبناني», «مقهى»), the first service of «خدمة
 * أخرى» («مغسلة ملابس»). The paid re-run of 2026-12-01 left both empty though
 * Google had said it. Arabic only, and never a bare «مطعم» or «متجر», which
 * says nothing: then the owner writes his own.
 */
export function kindOf(type?: string | null): string {
  const t = String(type || '').replace(/\s+/g, ' ').trim()
  if (!/[؀-ۿ]/.test(t) || /[A-Za-z]/.test(t)) return ''
  if (/^(?:مطعم|متجر|محل|مكان|شركة|مؤسسة|خدمة|خدمات|نشاط تجاري)$/.test(t)) return ''
  return t.slice(0, 60)
}

/**
 * A number inside an Arabic line, isolated left to right. Without it the
 * line shows «+966 9200 10141» as «10141 9200 966+».
 */
export const ltr = (s: string): string => '⁦' + s + '⁩'

/** Google's week as the one line a template shows: «يوميًا، 11 ص – 12 ليلًا», or day groups. */
export function hoursLine(periods: BarberGoogle['periods'] | undefined): string {
  const days = hoursFromGoogle(periods || [])
  if (!days.length) return ''
  const keys = days.map((d) => (d.closed || !d.periods.length ? '' : d.periods.map((p) => timeAr(p.open) + ' – ' + timeAr(p.close)).join('، ')))
  if (keys[0] && keys.every((k) => k === keys[0])) return 'يوميًا، ' + keys[0]
  const groups: { k: string; from: number; to: number }[] = []
  keys.forEach((k, i) => {
    const last = groups[groups.length - 1]
    if (last && last.k === k) last.to = i
    else groups.push({ k, from: i, to: i })
  })
  return groups.filter((g) => g.k).map((g) => (g.from === g.to ? DAYS_AR[g.from] : DAYS_AR[g.from] + '–' + DAYS_AR[g.to]) + '، ' + g.k).join(' · ')
}
