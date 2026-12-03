'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import ReviewOffer from '@/components/ReviewOffer'
import { MARK_VB_FATHA, MARK_BODY, MARK_DOTS, MARK_FATHA } from '@/components/zenya/redesign/mark'

/**
 * GenerationOverlay — the full-screen "building" screen shown while a theme is
 * generated: the بينون wordmark, still, over the title and a rotating status
 * line, with the feedback-for-discount offer underneath.
 *
 * It used to run a liquid loop: a Square-Kufic wordmark of the old name melted
 * into droplets and re-formed. Anas removed it on 2026-12-02 and picked the
 * current wordmark, held still, in its place. The dots and fatha take the
 * site's accent (--acc), so they follow the season's colour.
 */

const DEFAULT_MESSAGES = [
  'نمزج أقسام موقعك معًا…',
  'نصوغ النصوص…',
  'ننسّق الألوان والخطوط…',
  'نرتّب الصفحات والمعرض…',
  'نضيف اللمسات الأخيرة…',
]

export default function GenerationOverlay({
  open,
  title = 'جارٍ بناء موقعك',
  messages = DEFAULT_MESSAGES,
}: {
  open: boolean
  title?: string
  messages?: string[]
}) {
  const reduce = useReducedMotion()
  const [msgIndex, setMsgIndex] = useState(0)

  // Cycle the status line.
  useEffect(() => {
    if (!open) { setMsgIndex(0); return }
    const id = setInterval(() => setMsgIndex((i) => (i + 1) % messages.length), 2200)
    return () => clearInterval(id)
  }, [open, messages.length])

  // Lock body scroll while the overlay is up.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
          className="zbuild fixed inset-0 z-[100] overflow-y-auto"
          style={{ background: 'var(--background)', color: 'var(--foreground)' }}
          role="status"
          aria-live="polite"
          aria-label={title}
        >
          <style>{ZBUILD_CSS}</style>
          {/* min-h-full ensures justify-center works correctly even when content
              overflows on small phones — without this the top is unreachable. */}
          <div className="flex min-h-full flex-col items-center justify-center gap-5 px-4 py-8 sm:gap-8">

          <svg viewBox={MARK_VB_FATHA} className="zbuild-mark" role="img" aria-label="بينون" preserveAspectRatio="xMidYMid meet">
            <path fillRule="evenodd" d={MARK_BODY} fill="currentColor" />
            <path d={MARK_DOTS} fill="var(--acc, #B8612E)" />
            <path d={MARK_FATHA} fill="var(--acc, #B8612E)" />
          </svg>

          <div className="flex flex-col items-center gap-2 text-center">
            <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
            <div className="relative h-6 w-full max-w-sm overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.p
                  key={msgIndex}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.4 }}
                  className="text-[14.5px] text-muted"
                >
                  {reduce ? 'جارٍ بناء موقعك، لحظات…' : messages[msgIndex]}
                </motion.p>
              </AnimatePresence>
            </div>
          </div>

          {/* Feedback-for-discount offer while they wait. */}
          <ReviewOffer />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* The wordmark sits still in the overlay's foreground; its dots and fatha take
   the accent (--acc). */
const ZBUILD_CSS = `
.zbuild-mark{display:block;width:min(220px,58vw);height:auto;color:currentColor}
`
