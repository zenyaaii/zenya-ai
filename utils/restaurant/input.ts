import { z } from 'zod'
import { ownerReviewsFields } from '@/lib/owner-reviews'

/** What kind of place is it? Drives AI copy tone + (later) image picks. */
export const RESTAURANT_TYPE_VALUES = [
  'fine_dining',
  'bistro',
  'cafe',
  'coffee_takeaway',
  'bakery',
  'pizzeria',
  'bar',
  'brunch',
  'cafeteria',
  'food_truck',
  'dessert',
  'other',
] as const
export type RestaurantTypeId = typeof RESTAURANT_TYPE_VALUES[number]

export const restaurantInputSchema = z.object({
  brand: z.object({
    name: z.string().min(2).max(80),
    latin: z.string().trim().max(60).optional(),
    cuisine: z.string().min(2).max(60),
    city: z.string().min(2).max(60),
    neighborhood: z.string().max(60).optional(),
    restaurant_type: z.enum(RESTAURANT_TYPE_VALUES).optional(),
  }),
  location: z.object({
    address: z.string().min(4).max(200),
    phone: z.string().min(4).max(40),
    /** A mobile with its country code: the call bar's «واتساب» and the footer's. */
    whatsapp: z.string().max(40).optional(),
    email: z.string().email().max(120),
    map_link: z.string().url().max(500).optional(),
    hours: z
      .array(
        z.object({
          day: z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']),
          label: z.string().min(2).max(20),
          open: z.string().max(20),
          close: z.string().max(20),
          closed: z.boolean().optional()
        })
      )
      .length(7)
  }),
  menu: z.object({
    categories: z
      .array(
        z.object({
          name: z.string().min(2).max(40),
          description: z.string().max(160).optional(),
          items: z
            .array(
              z.object({
                name: z.string().min(2).max(80),
                description: z.string().max(220).optional(),
                price: z.string().min(1).max(30),
                badge: z.string().max(20).optional(),
                image_url: z.string().url().max(800).optional()
              })
            )
            .min(1)
            .max(40)
        })
      )
      .min(1)
      .max(12)
  }),
  story: z.object({
    brief: z.string().min(10).max(800),
    chef_name: z.string().max(80).optional(),
    chef_title: z.string().max(80).optional(),
    chef_bio_brief: z.string().max(500).optional()
  }),
  reservations: z.object({
    // Reservations run through Beynoun's own booking system: `form` (the default,
    // captured into the owner's dashboard inbox) or `phone` (a call-to-reserve
    // fallback). External platforms are intentionally not accepted.
    provider_type: z.enum(['phone', 'form']),
    provider_value: z.string().max(300).optional(),
    note: z.string().max(300).optional()
  }),
  visuals: z.object({
    hero_image_url: z.string().url().max(800).optional(),
    chef_photo_url: z.string().url().max(800).optional(),
    accent_image_url: z.string().url().max(800).optional(),
    gallery_image_urls: z.array(z.string().url().max(800)).max(12).optional(),
    signature_dish_image_urls: z.array(z.string().url().max(800)).max(8).optional()
  }),
  press_outlets: z.array(z.string().min(2).max(60)).max(8).optional(),
  /** The owner's own accounts, as he gave them in «روابطك أولًا». */
  links: z.object({ instagram: z.string().max(200).optional() }).optional(),
  // The owner's own rating and reviews. The generator never writes reviews itself.
  social_proof: z.object({
    review_rating: z.number().min(1).max(5).optional(),
    review_count: z.string().max(40).optional(),
    ...ownerReviewsFields
  }).optional().default({}),
  style_preset: z.enum(['onyx', 'trattoria', 'coastal', 'forest']).default('onyx')
})

export type RestaurantInput = z.infer<typeof restaurantInputSchema>
