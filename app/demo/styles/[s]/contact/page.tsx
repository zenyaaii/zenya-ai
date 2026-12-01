import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { dashFont } from '@/components/app/dash-font'
import { STYLES } from '@/components/zenya/redesign'

export const metadata: Metadata = { title: 'تواصل، نمط مقترح', robots: { index: false, follow: false } }

export default async function Page(props: { params: Promise<{ s: string }> }) {
  const params = await props.params;
  const C = STYLES[params.s]?.Contact
  if (!C) notFound()
  return <div className={dashFont.variable}><C /></div>
}
