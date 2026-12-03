import { NextResponse } from 'next/server'
import { getLaunchOffer } from '@/lib/launch-offer'

// The launch bar asks this whether to show. Cached a minute at the edge so
// every page view does not reach Stripe.
export const revalidate = 60

export async function GET() {
  const { open, left } = await getLaunchOffer()
  return NextResponse.json(
    { open, left },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } }
  )
}
