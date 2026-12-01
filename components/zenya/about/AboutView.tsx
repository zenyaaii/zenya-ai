"use client"

/**
 * The candidate about page. See page.tsx for why this route exists and which
 * live surface it restyles.
 *
 * THE COPY IS THE LIVE COPY. Every Arabic sentence here is the sentence
 * app/(main)/about/page.tsx already shipped, moved without a word changed,
 * with two exceptions Anas agreed to on 2026-12-01: the template count reads
 * as the templates page does (three ready, the rest «قريبًا»), and the
 * English copy of the page that closed it is gone. The em-dashes in it are
 * inherited and left alone; nothing this file authors introduces one.
 *
 * WHAT MOVED, AND WHY. The live page ends with its call to action: measured
 * at 390 the first one sits 2362px down, which is nearly three viewports and
 * well below the 229px consent banner. It is the first thing under the lede
 * here, which is the same answer /demo/contact reached for its channels.
 *
 * THE KvK NUMBER IS READ, NOT RETYPED. The live paragraph hardcodes
 * "KvK رقم 42070030" while lib/company.ts already carries KVK_NUMBER. Same
 * visible sentence, one source, so the about page cannot drift from the five
 * legal pages.
 *
 * ONE ACCENT. #5e6ad2 for marks and #4f5ab8 for runs of text, and nothing
 * else is tinted. The live page's four pillar tiles use three hues, two of
 * which (#d97706 amber, #27a644 green) are the status triad spent on a list
 * of product claims that reports no state at all.
 */

import { useEffect, useRef } from "react"
import Link from "next/link"
import SlideButton from "@/components/ui/SlideButton"
import { COMPANY } from "@/lib/company"
import { LaylFrame, laylify } from "@/components/zenya/redesign/layl"
import { MARKETING_CSS } from "@/components/zenya/chrome/marketing"
import { CSS } from "./styles"

/* The «ليل» frame sets the faces (redesign/layl.tsx); Plex is no longer loaded here. */
const plex = { className: "" }

/** The live page's four differentiators, titles and descriptions unchanged.
 *  What is gone is the per-item `color`, which painted three hues across a
 *  list that reports no state. */
const PILLARS = [
  {
    // The count as the templates page gives it (Anas, 2026-12-01): three ready, the rest «قريبًا».
    title: "قالب لكل نشاط",
    desc: "ثلاثة قوالب جاهزة اليوم: مطعم، وخدمات، ومركز عافية. والباقي قريبًا: لوك بوك أزياء، وصفحة هبوط لتطبيق، وقصة علامة تجارية، ومتجر بمنتجات متعددة، ومتجر بمنتج واحد. قالب لكل نوع نشاط — لا قالب واحد يحاول أن يناسب الجميع.",
  },
  {
    title: "من الفكرة إلى موقع خلال دقائق",
    desc: "اكتب نبذة قصيرة عن نشاطك، وتتكفّل بينون بكتابة المحتوى واختيار التصميم وترتيب الأقسام. لا حاجة لبرمجة، ولا لمصمّم، ولا لأسابيع من الانتظار.",
  },
  {
    title: "عربية أولًا، حقيقية",
    desc: "بينون مبنية للسوق العربي — محتوى بلغة عربية سليمة، وتخطيط من اليمين إلى اليسار، وخطوط مصمّمة للعربية. ليست ترجمة لاحقة، بل تصميم عربيّ من الأساس.",
  },
  {
    title: "استضافة أوروبية متوافقة مع GDPR",
    desc: "تُستضاف مواقعك وبياناتك داخل الاتحاد الأوروبي، مع شهادة SSL تلقائية وحماية للخصوصية. أساس موثوق لعلامتك التجارية.",
  },
] as const

/** The live page's four principles, verbatim. */
const VALUES = [
  "الصدق قبل كل شيء — لا أرقام وهمية ولا تقييمات مُختلَقة. ما نعرضه حقيقي أو لا نعرضه.",
  "الجودة ليست رفاهية — كل قالب مبنيّ ليبدو احترافيًا ويبيع، لا مجرّد صفحة جميلة.",
  "في متناول الجميع — أدوات بمستوى الوكالات، بسعر يقدر عليه أي نشاط تجاري ناشئ.",
  "خصوصيتك ملكك — استضافة وبيانات داخل الاتحاد الأوروبي، وامتثال كامل للـ GDPR.",
] as const


export default function AboutView() {
  const rootRef = useRef<HTMLElement | null>(null)

  /* Arrival. The hidden half lives under .zy-js so a browser that never runs
     the script reads a finished page rather than an invisible one. */
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    /* Less motion still arrives: the stylesheet turns the rise into a plain
       fade under prefers-reduced-motion, so the observer runs for everyone. */
    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"))
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.setAttribute("data-in", "true")
          io.unobserve(e.target)
        })
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 },
    )
    targets.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <LaylFrame css={laylify(MARKETING_CSS + CSS)} word="قصتنا">
    <main className="zx-root ly-main" dir="rtl" ref={rootRef}>

      <div className="zx-wrap">
        {/* 1. THE OPENING. Four text elements, which is the cap: eyebrow,
            headline, lede, actions. Left-aligned, and the actions are here
            rather than three viewports down. */}
        <section className="zx-open" data-reveal>
          <p className={"zx-eyebrow " + plex.className}>
            <span className="zx-eyebrow-dot" aria-hidden />
            من نحن
          </p>
          <h1 className="zx-h1">
            نُحوّل فكرتك إلى <span className="zx-h1-mark">موقع احترافي.</span>
          </h1>
          {/* THE FULL LEDE, NOT A TRIMMED ONE. It runs to about 35 words,
              where the skill caps hero subtext at 20, and an earlier draft of
              this page quietly cut the second sentence to meet that. Cutting
              the product's own copy is not a restyle. So the sentence is back
              and the design absorbs the length instead: the lede is set a
              step smaller than the other candidates' and the actions still
              measure inside the first viewport at 360, 390 and 430. That the
              copy is over the cap is a finding for the owner, not an edit to
              make on his behalf. */}
          <p className="zx-lede">
            بينون <strong>أوّل شركة إسلامية</strong> لإنشاء المواقع — منصّة عربية
            لكل نشاط تجاري. نؤمن أن كل نشاط — مهما كان صغيرًا — يستحقّ موقعًا يبدو احترافيًا ويكسب
            ثقة العملاء، دون أن يدفع آلاف الدولارات لوكالة أو ينتظر أسابيع.
          </p>
          <div className="zx-acts">
            <SlideButton href="/login?mode=signup">ابدأ الإنشاء مجانًا</SlideButton>
            <Link href="/templates" className="zx-act-2">شاهد القوالب</Link>
          </div>
        </section>

        {/* 2. THE STORY. An editorial column, used once on this page. */}
        <section className="zx-story" data-reveal>
          <h2 className="zx-h2">قصتنا</h2>
          <p className="zx-p zx-p-lead">
            بدأت بينون من ملاحظة بسيطة: أصحاب الأنشطة التجارية الصغيرة في العالم العربي أمام
            خيارَين سيّئَين — إمّا موقع يبدو مبنيًا بالهواة يُبعد العملاء، أو فاتورة وكالة باهظة
            وأسابيع من التعديلات. أردنا خيارًا ثالثًا: مواقع بجودة الوكالات، بسرعة الذكاء
            الاصطناعي، وبسعر في متناول أي نشاط.
          </p>
          <p className="zx-p">
            اليوم، لم نعد نصنع قالبًا واحدًا. صرنا نصنع <strong>قالبًا لكل نوع نشاط تجاري</strong>:
            ثلاثة جاهزة اليوم، والباقي قريبًا. كلٌّ منها مبنيّ حول ما يحتاجه ذلك النشاط فعلًا
            لتحويل الزائر إلى عميل. تكتب نبذة، وتكتب بينون الباقي.
          </p>
        </section>

        {/* 3. WHAT DISTINGUISHES US. An indexed list, not the live page's
            two-by-two grid of four equal cards in three hues. */}
        <section className="zx-pillars zx-wide" data-reveal>
          <h2 className="zx-h2">ما الذي يميّزنا</h2>
          <ol className="zx-plist">
            {PILLARS.map((p, i) => (
              <li className="zx-pitem" key={p.title}>
                <span className="zx-pnum" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                <h3 className="zx-ptitle">{p.title}</h3>
                <p className="zx-pdesc">{p.desc}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* 4. PRINCIPLES. A hanging-mark rhythm, no card and no green discs. */}
        <section className="zx-values" data-reveal>
          <h2 className="zx-h2">مبادئنا</h2>
          <ul className="zx-vlist">
            {VALUES.map((v) => (
              <li className="zx-vitem" key={v}>
                <span className="zx-vmark" aria-hidden />
                <span className="zx-vtext">{v}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 5. WHO IS BEHIND IT. A record card: the live paragraph, unchanged,
            with the KvK number read from lib/company.ts rather than retyped
            into the sentence. */}
        <section className="zx-who" data-reveal>
          <h2 className="zx-h2">من يقف خلف بينون</h2>
          <div className="zx-record">
            <p className="zx-p">
              بينون هي <strong>أوّل شركة إسلامية</strong> متخصّصة في بناء المواقع.
              تُشغّلها <strong>{COMPANY.LEGAL_NAME}</strong>، مؤسسة فردية مسجّلة في هولندا لدى الغرفة
              التجارية الهولندية (KvK رقم <bdi dir="ltr">{COMPANY.KVK_NUMBER}</bdi>). هذا يعني بنية
              أوروبية موثوقة لاستضافة مواقعك وحماية بياناتك، مع التزام كامل بلوائح حماية البيانات
              الأوروبية.
            </p>
          </div>
        </section>

        {/* 6. THE CLOSE. The English copy of this page stood here; English is
            off across the site and every sentence of it is already above in
            Arabic, so it went (Anas, 2026-12-01). Its two buttons stay, in
            Arabic, so the page still ends on a way forward. */}
        <section className="zx-mirror" data-reveal>
          <div className="zx-acts">
            <SlideButton href="/login?mode=signup">ابدأ الإنشاء مجانًا</SlideButton>
            <Link href="/pricing" className="zx-act-2">شاهد الأسعار</Link>
          </div>
        </section>

      </div>

    </main>
    </LaylFrame>
  )
}
