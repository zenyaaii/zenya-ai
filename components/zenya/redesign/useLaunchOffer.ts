'use client'

import { useEffect, useState } from 'react'

/** Whether the launch offer is open, asked once per page load and shared by
 *  the launch bar and the Starter pricing card. */
let ask: Promise<boolean> | null = null

export function useLaunchOffer(): boolean {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    ask ??= fetch('/api/launch-offer')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !!d?.open)
      .catch(() => false)
    ask.then((o) => { if (live && o) setOpen(true) })
    return () => { live = false }
  }, [])
  return open
}
