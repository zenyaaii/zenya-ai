"use client"

/**
 * «موقع علامة تجارية وقصة»: the links-first questions (Anas, 2026-11-20).
 * The old one-page form lived here until this rebuild; it is in git history.
 *
 * Admins only for now (Anas, 2026-12-01): the template is «قريبًا» for
 * customers, so anyone else who reaches this address is sent back to the
 * picker. Loading counts as not-admin, so the wizard never flashes.
 */
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import BrandWizard from '@/components/zenya/build/BrandWizard'
import { useIsAdmin } from '@/lib/use-is-admin'

export default function NewStudioPage() {
  const router = useRouter()
  const isAdmin = useIsAdmin()
  useEffect(() => { if (isAdmin === false) router.replace('/templates') }, [isAdmin, router])
  if (isAdmin !== true) return null
  return <BrandWizard onBack={() => router.push('/theme/new')} />
}
