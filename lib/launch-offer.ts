/**
 * Launch offer (2026-12-04): the first 50 Starter subscribers keep Starter
 * free for life.
 *
 * The offer is a Stripe coupon: 100% off, duration "forever",
 * max_redemptions 50, limited to the Starter product. It was created in live
 * mode on 2026-12-03 as LAUNCH50FREE. A coupon id is not a secret, so it is
 * the default here; STRIPE_LAUNCH_COUPON_ID overrides it, and setting that
 * variable to "off" turns the offer off. Once Stripe reports the coupon used
 * up or invalid, the offer closes by itself: checkout charges the normal
 * Starter price and the launch bar stays hidden.
 */
import { stripe } from './stripe'

export const LAUNCH_SEATS = 50
export const LAUNCH_COUPON = 'LAUNCH50FREE'

export type LaunchOffer = { open: boolean; coupon: string | null; left: number }

const CLOSED: LaunchOffer = { open: false, coupon: null, left: 0 }

export async function getLaunchOffer(): Promise<LaunchOffer> {
  const id = process.env.STRIPE_LAUNCH_COUPON_ID || LAUNCH_COUPON
  if (id === 'off' || !process.env.STRIPE_SECRET_KEY) return CLOSED
  try {
    const c = await stripe.coupons.retrieve(id)
    const cap = c.max_redemptions ?? LAUNCH_SEATS
    const left = Math.max(0, cap - (c.times_redeemed ?? 0))
    if (!c.valid || left <= 0) return CLOSED
    return { open: true, coupon: c.id, left }
  } catch (e) {
    console.error('launch offer: coupon lookup failed', e)
    return CLOSED
  }
}
