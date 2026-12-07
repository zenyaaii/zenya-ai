import crypto from 'crypto'
import { emailShell } from './email'

/**
 * Supabase's own login emails (confirm sign-up, reset password, magic link,
 * invite, change email, re-authentication code), built in the same frame as
 * every other Beynoun email so they can go out through sendEmail().
 *
 * Why not Supabase's SMTP templates? Those cannot carry inline attachments, so
 * their two brand pictures are fetched from the web and Outlook asks the reader
 * to download them (Anas, 2026-12-07). Supabase hands these emails to
 * /api/auth/send-email when its "Send Email" hook is on; the HTML files in
 * supabase/email-templates stay as the fallback while it is off.
 */

const NAME = 'بَـيْنون'
const P = (t: string) => `<p style="margin:0 0 22px;font-size:16px;line-height:1.85;color:#CFC6B8;">${t}</p>`
const NOTE = (t: string) => `<p style="margin:0 0 8px;font-size:13px;line-height:1.8;color:#A39A8D;">${t}</p>`
const B = (t: string) => `<strong style="color:#F4EFE6;">${t}</strong>`
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export type AuthEmailKind = 'signup' | 'recovery' | 'magiclink' | 'invite' | 'email_change' | 'reauthentication'
export type AuthEmail = { subject: string; text: string; html: string }

export function authEmail(kind: AuthEmailKind, o: {
  siteUrl: string
  tokenHash?: string
  token?: string
  email: string
  newEmail?: string
}): AuthEmail {
  const site = (o.siteUrl || 'https://beynoun.com').replace(/\/+$/, '')
  const link = (type: string, next: string) =>
    `${site}/auth/callback?token_hash=${encodeURIComponent(o.tokenHash || '')}&type=${type}&next=${next}`
  const email = esc(o.email)

  switch (kind) {
    case 'signup': {
      const href = link('signup', '/dashboard')
      return {
        subject: `أكِّد حسابك في ${NAME}`,
        text: `مرحبًا بك في ${NAME}. نحن نبني موقع نشاطك، وننشره، وندير معك كل ما يأتي بعده.\nأكِّد بريدك لتفعيل حسابك، ثم أرسل لنا رابط نشاطك لنبدأ:\n${href}\n\nلم تنشئ حسابًا؟ تجاهل هذه الرسالة بأمان. ينتهي الرابط خلال 24 ساعة.`,
        html: emailShell({
          title: `أكِّد حسابك في ${NAME}`, eyebrow: 'تأكيد البريد', heading: 'أكِّد بريدك الإلكتروني',
          bodyHtml: P(`مرحبًا بك في ${B(NAME)}. نحن نبني موقع نشاطك، وننشره، وندير معك كل ما يأتي بعده. أكِّد بريدك لتفعيل حسابك، ثم أرسل لنا رابط نشاطك لنبدأ.`),
          ctaHref: href, ctaLabel: 'تأكيد بريدي',
          footnoteHtml: NOTE(`${B('لم تنشئ حسابًا؟')} تجاهل هذه الرسالة بأمان، فلن يُنشأ أي حساب.`) + NOTE('ينتهي هذا الرابط خلال 24 ساعة.'),
        }),
      }
    }
    case 'recovery': {
      const href = link('recovery', '/auth/reset-password')
      return {
        subject: `إعادة تعيين كلمة المرور في ${NAME}`,
        text: `تلقّينا طلبًا لإعادة تعيين كلمة المرور لحساب ${o.email}.\nاختر كلمة مرور جديدة من هنا:\n${href}\n\nلم تطلب هذا؟ تجاهل الرسالة، فلن تتغيّر كلمة مرورك. ينتهي الرابط خلال ساعة.`,
        html: emailShell({
          title: `إعادة تعيين كلمة المرور في ${NAME}`, eyebrow: 'إعادة التعيين', heading: 'إعادة تعيين كلمة المرور',
          bodyHtml: P(`تلقّينا طلبًا لإعادة تعيين كلمة المرور لحساب ${B(email)}. اضغط الزر أدناه لاختيار كلمة مرور جديدة.`),
          ctaHref: href, ctaLabel: 'إعادة تعيين كلمة المرور',
          footnoteHtml: NOTE(`${B('لم تطلب هذا؟')} تجاهل هذه الرسالة بأمان، فلن تتغيّر كلمة مرورك.`) + NOTE('ينتهي هذا الرابط خلال ساعة واحدة لأمانك.'),
        }),
      }
    }
    case 'magiclink': {
      const href = link('magiclink', '/dashboard')
      return {
        subject: `رابط الدخول إلى ${NAME}`,
        text: `ادخل إلى حسابك في ${NAME} (${o.email}) بلا كلمة مرور:\n${href}\n\nلم تحاول الدخول؟ تجاهل الرسالة. ينتهي الرابط خلال ساعة ويُستخدم مرة واحدة.`,
        html: emailShell({
          title: `رابط الدخول إلى ${NAME}`, eyebrow: 'دخول سريع', heading: `تسجيل الدخول إلى ${NAME}`,
          bodyHtml: P(`اضغط الزر أدناه لتسجيل الدخول إلى ${B(email)} بلا كلمة مرور.`),
          ctaHref: href, ctaLabel: 'تسجيل الدخول',
          footnoteHtml: NOTE(`${B('لم تحاول تسجيل الدخول؟')} تجاهل هذه الرسالة، فسينتهي الرابط من تلقاء نفسه.`) + NOTE('ينتهي هذا الرابط خلال ساعة واحدة، ويُستخدم مرة واحدة فقط.'),
        }),
      }
    }
    case 'invite': {
      const href = link('invite', '/dashboard')
      return {
        subject: `دعوة للانضمام إلى ${NAME}`,
        text: `تمت دعوتك إلى ${NAME}. نحن نبني موقع نشاطك، وننشره، وندير معك كل ما يأتي بعده.\nاقبل الدعوة لإنشاء حسابك:\n${href}`,
        html: emailShell({
          title: `دعوة للانضمام إلى ${NAME}`, eyebrow: 'دعوة', heading: `أنت مدعوّ إلى ${NAME}`,
          bodyHtml: P(`تمت دعوتك للانضمام إلى ${B(NAME)}. نحن نبني موقع نشاطك، وننشره، وندير معك كل ما يأتي بعده. اقبل الدعوة لإنشاء حسابك.`),
          ctaHref: href, ctaLabel: 'قبول الدعوة',
          footnoteHtml: NOTE(`أُرسلت هذه الدعوة إلى ${B(email)}. إن لم تكن تتوقّعها، تجاهل هذه الرسالة بأمان.`),
        }),
      }
    }
    case 'email_change': {
      const href = link('email_change', '/settings')
      const to = o.newEmail ? esc(o.newEmail) : ''
      return {
        subject: `أكِّد بريدك الجديد في ${NAME}`,
        text: `تلقّينا طلبًا لتغيير بريد حسابك في ${NAME}${o.newEmail ? ` إلى ${o.newEmail}` : ''}.\nأكِّد التغيير من هنا:\n${href}\n\nلم تطلب هذا؟ تجاهل الرسالة، ويُستحسن تغيير كلمة المرور.`,
        html: emailShell({
          title: `تأكيد تغيير البريد في ${NAME}`, eyebrow: 'تغيير البريد', heading: 'تأكيد تغيير البريد الإلكتروني',
          bodyHtml: P(`تلقّينا طلبًا لتغيير البريد الإلكتروني لحسابك في ${NAME}${to ? ` إلى ${B(to)}` : ''}. اضغط أدناه لتأكيد التغيير.`),
          ctaHref: href, ctaLabel: 'تأكيد التغيير',
          footnoteHtml: NOTE(`${B('لم تطلب هذا التغيير؟')} تجاهل هذه الرسالة، فلن يتغيّر بريدك. ويُستحسن إعادة تعيين كلمة المرور احتياطًا.`) + NOTE('ينتهي هذا الرابط خلال 24 ساعة.'),
        }),
      }
    }
    case 'reauthentication': {
      const code = esc(o.token || '')
      return {
        subject: `رمز التحقق من ${NAME}`,
        text: `رمز التحقق الخاص بك: ${o.token}\nينتهي خلال ساعة ويُستخدم مرة واحدة.`,
        html: emailShell({
          title: `رمز التحقق من ${NAME}`, eyebrow: 'رمز التحقق', heading: 'تأكّد أنه أنت',
          bodyHtml: P(`أنت بصدد إجراء عملية حسّاسة على حسابك في ${NAME}. أدخل الرمز المكوّن من 6 أرقام لتأكيد هويتك.`)
            + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;"><tr><td align="center" bgcolor="#221E19" style="background-color:#221E19;background-image:linear-gradient(#221E19,#221E19);border:1px solid #2E2922;border-radius:12px;padding:18px;"><span style="font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;font-size:32px;font-weight:700;letter-spacing:8px;color:#F4EFE6;direction:ltr;">${code}</span></td></tr></table>`,
          ctaHref: `${site}/dashboard`, ctaLabel: `افتح ${NAME}`,
          footnoteHtml: NOTE(`${B('لم تطلب هذا؟')} قد تكون كلمة مرورك مكشوفة، فغيّرها فورًا وتواصل معنا.`) + NOTE('ينتهي هذا الرمز خلال ساعة واحدة، ويُستخدم مرة واحدة فقط.'),
        }),
      }
    }
  }
}

/** Standard Webhooks signature check, as Supabase signs its auth hooks.
 *  secret: "v1,whsec_<base64>" (as Supabase shows it) or "whsec_<base64>". */
export function verifyHookSignature(raw: string, headers: Headers, secret: string, now = Date.now()): boolean {
  const id = headers.get('webhook-id')
  const ts = headers.get('webhook-timestamp')
  const sig = headers.get('webhook-signature')
  if (!id || !ts || !sig || !secret) return false
  const t = Number(ts)
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 5 * 60) return false
  const key = Buffer.from(secret.replace(/^v1,/, '').replace(/^whsec_/, ''), 'base64')
  const want = crypto.createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest('base64')
  return sig.split(' ').some((part) => {
    const [v, s] = part.split(',')
    return v === 'v1' && !!s && s.length === want.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want))
  })
}
