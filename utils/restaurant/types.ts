export type RestaurantStylePresetId = 'onyx' | 'trattoria' | 'coastal' | 'forest'

export type RestaurantColors = {
  primary: string
  accent: string
  background: string
  surface: string
  text: string
  muted: string
  border: string
  /** The brand's second colour: prices, small titles, thin rules. Absent on presets and older sites (the accent draws them). */
  secondary?: string
}

export type RestaurantHours = {
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
  label: string
  open: string
  close: string
  closed?: boolean
}

export type RestaurantMenuItem = {
  name: string
  description: string
  price: string
  badge?: string
  image?: string
}

export type RestaurantMenuCategory = {
  id: string
  name: string
  description?: string
  items: RestaurantMenuItem[]
}

export type RestaurantSignatureDish = {
  name: string
  description: string
  price: string
  /** Absent when the owner uploaded none and no stock photo shows this dish. */
  image?: string
}

export type RestaurantTestimonial = {
  name: string
  text: string
  source?: string
  rating: number
}

export type RestaurantPressItem = {
  outlet: string
  quote?: string
}

export type RestaurantFaqItem = {
  q: string
  a: string
}

export type RestaurantGalleryImage = {
  url: string
  alt?: string
}

/**
 * Reservations always run through Beynoun's own booking system. Entitled
 * (Pro / free-trial) owners get the interactive form that captures into their
 * dashboard inbox; `phone` is only a graceful "call to reserve" fallback for
 * sites that aren't entitled. External platforms (Resy / OpenTable /
 * SevenRooms) are intentionally not supported — every reservation lands in the
 * owner's Beynoun inbox, never a competitor's. Older sites generated before this
 * change may still carry an external provider in stored content; the renderer
 * treats any non-`phone` provider as the Beynoun form, so they upgrade cleanly.
 */
export type RestaurantReservationProvider =
  | { type: 'form' }
  | { type: 'phone'; number: string }

export type RestaurantContent = {
  brand: {
    name: string
    /** The English name, when it is on the sign: shown under the name in the bar and the footer. */
    latin?: string
    cuisine: string
    tagline: string
    city: string
    neighborhood?: string
    /** The kind the owner picked when the site was built (RestaurantTypeId:
     *  'cafe', 'dessert'…). Names the place in the call bar («اتصل بالمقهى»).
     *  Sites built before 2026-12-03 have none and keep «اتصل بالمطعم». */
    type?: string
  }
  hero: {
    eyebrow: string
    headline: string
    subheadline: string
    primary_cta: string
    secondary_cta: string
    image: string
  }
  story: {
    eyebrow: string
    heading: string
    body: string
    chef_name?: string
    chef_title?: string
    chef_bio?: string
    chef_photo?: string
    accent_image?: string
  }
  signature_dishes: RestaurantSignatureDish[]
  /**
   * Heading for the signature-dishes section. Optional so older generated
   * sites (which stored only the array) keep working — the renderer falls
   * back to an Arabic default when absent. Editable from the editor.
   */
  signature_dishes_heading?: string
  menu: {
    heading: string
    subheading: string
    categories: RestaurantMenuCategory[]
  }
  gallery: {
    heading: string
    subheading: string
    images: RestaurantGalleryImage[]
    /**
     * Where the gallery images came from. Drives the small attribution
     * note under the gallery on the live site:
     *   from_venue   → "Photography by the venue."
     *   from_unsplash → "Photography sourced from Unsplash."
     * Set by the generator based on whether the user provided uploads.
     * Editable from the editor.
     */
    attribution?: 'from_venue' | 'from_unsplash'
  }
  hours_location: {
    heading: string
    subheading: string
    address: string
    phone: string
    email: string
    map_link?: string
    hours: RestaurantHours[]
  }
  reservations: {
    heading: string
    subheading: string
    cta_label: string
    provider: RestaurantReservationProvider
    note?: string
  }
  reviews: {
    heading: string
    subheading: string
    /** The owner's own, or absent: never generated. */
    overall_rating?: number
    review_count?: string
    testimonials: RestaurantTestimonial[]
  }
  press: {
    heading: string
    items: RestaurantPressItem[]
  }
  newsletter: {
    heading: string
    subheading: string
    button_label: string
  }
  faq: {
    heading: string
    items: RestaurantFaqItem[]
  }
  footer: {
    tagline: string
    legal: string
  }
  seo: {
    title: string
    description: string
  }

  /** The owner's public reviews page, from the wizard. The dashboard's Reviews page reads it. */
  links?: { reviews_url?: string }

  /**
   * Sections the owner has hidden in the editor. The renderer checks
   * this list at the start of each toggleable section and skips render
   * when present. Always-on sections (brand, footer) are never listed.
   */
  hidden_sections?: RestaurantSectionKey[]

  /**
   * Social media URLs the owner wants in the footer. Empty strings or
   * missing keys = don't render the icon. If every value is empty, the
   * whole social bar disappears.
   */
  social_links?: {
    instagram?: string
    facebook?: string
    tiktok?: string
    whatsapp?: string
    youtube?: string
    website?: string
  }

  /**
   * Typography preset id picked from utils/restaurant/typography.ts.
   * Independent from the colour preset (style_preset). When absent the
   * preview falls back to the color preset's heading/body fonts.
   */
  typography_preset?: string

  /**
   * Which revision of the template's look a site was built on. The generator
   * stamps every new build; a site saved before has none and keeps the look
   * it was built with (Anas 2026-12-02: sites already built are never
   * changed). 2 = no text under 13px: the small titles, the line under the
   * name, the reservation button, the review dates (sample option ب).
   */
  design_rev?: number

  /**
   * Per-token colour overrides layered on top of the colour preset.
   * Any missing key falls back to the preset's value.
   */
  color_overrides?: Partial<RestaurantColors>
  /**
   * Google photos + Google reviews, moving (the build system fills it from the
   * place's own Google data). Drawn as two drifting rows on the home page and
   * as falling columns on the reviews page. Absent → not drawn.
   */
  google_wall?: { photos: string[]; reviews: { name: string; rating: number; text: string; when?: string }[] }

  /**
   * Per-section text-size + alignment overrides. Keyed by section panel id
   * (e.g. "hero", "menu"). Empty/missing sections fall back to defaults.
   * Applied via [data-section] CSS scoping in the preview.
   */
  section_styles?: Record<string, { text_scale?: number; text_align?: 'left' | 'center' | 'right' }>
}

/**
 * Sections users can show/hide from the editor. Keep this list in sync
 * with the RestaurantContent fields above.
 */
export type RestaurantSectionKey =
  | 'hero'
  | 'story'
  | 'signature_dishes'
  | 'menu'
  | 'gallery'
  | 'hours_location'
  | 'reservations'
  | 'reviews'
  | 'press'
  | 'newsletter'
  | 'faq'

export const RESTAURANT_SECTION_LABELS: Record<RestaurantSectionKey, string> = {
  hero:             'Hero',
  story:            'Our story',
  signature_dishes: 'Signature dishes',
  menu:             'Menu',
  gallery:          'Gallery',
  hours_location:   'Hours & location',
  reservations:     'Reservations',
  reviews:          'Reviews',
  press:            'Press',
  newsletter:       'Newsletter',
  faq:              'FAQ',
}
