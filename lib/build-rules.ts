/**
 * Beynoun's build rules: what every AI step of a site build has to know, in
 * one place. Anas, 2026-11-29: «الكلام المهم من هذا التكست كله تحطه في سيستم
 * البناء عشان الاي اي الموجود في سيستم البناء يفهم كل شيء مرة واحدة».
 *
 * Every step gets all of it, not its own slice: the photo judge reads the
 * menu rules too (so a menu page is never the story photo), the copywriter
 * reads the photo rules (so a stock room is never described as the owner's),
 * the Google tidy-up reads the naming rules the copywriter will rely on.
 *
 * Used by: the photo judge (restaurant-build/photos.ts), the menu reader
 * (menu-ocr.ts), the menu finder's caption read and tidy-up
 * (restaurant-build/find-menu.ts), the Google tidy-up (google-tidy.ts), the
 * restaurant / services / wellness copywriters (generators/*), the lead
 * build's writer and visitor (lead-build.ts, restaurant-build/index.ts).
 *
 * Kept short on purpose: it rides along with every call. A change here moves
 * every step at once; say why in the commit.
 *
 * Rule 9 (colours) is Anas's choice from the live colour sample
 * (2026-11-30): «ج · هادئ» for every site, and the colours read from the
 * menu first, then the business's posts, then its logo or sign, then its
 * room. lib/build/brand-colors does the reading with the pixels; the AI's
 * part is to name the colours it sees, which the pixels then decide.
 */
export const BUILD_RULES = `BEYNOUN BUILD RULES. Every step of a Beynoun site build follows these. They come from the owner of Beynoun and override any habit of yours.

We build websites for small Arab businesses (restaurants, cafés, sweets, barbers, salons, gyms, car services, photo studios, local services) from facts we read about THIS business: its Google Maps page, its Instagram, its menu, and what the owner typed.

1 TRUTH. Every name, price, number, address, opening hour and review comes from one of those sources. Never invent one, never "improve" one. What we could not find stays empty for the owner to fill.
2 NAMES. The Arabic name is the site's name. An English name goes in its own English-name field, never glued to the Arabic name in a headline ("Hlaaqi Men's Salon - صالون حلاقي للرجال" is two names: صالون حلاقي للرجال, and Hlaaqi Men's Salon). A name that exists only in English is the owner's choice: keep it exactly as written.
3 ENGLISH IS ALLOWED WHERE THE OWNER CHOSE IT: his brand name, dishes he printed in English on his own menu. Do not translate those. Our own sentences (headlines, notes, buttons, captions) are Arabic, and no line we write mixes the two languages.
4 ADDRESSES are short and Arabic: district, street, city. No flat, office, building, shop or unit numbers, no plus codes, no city written twice. A place name Google only gave in Latin letters is written in Arabic letters ("Alolaya" is العليا).
5 REVIEWS: Arabic first, then the clearest and most specific. Never an emoji-only, one-word or rating-only review. English reviews only when nothing better exists. A reviewer name that is an account handle (lowercase letters, digits, dots, underscores) is not shown as a person's name.
6 THE MENU is «القائمة» (never «المنيو» or «منيو»). Read it from the first of these that has it, in this order: (a) menu photos the OWNER himself put on Google; (b) his Instagram: a highlight named menu / القائمة / المنيو, or posts that list dishes with prices; (c) ask the owner for photos of his menu. Never read visitors' menu photos. At most 6 pages, and stop when two pages in a row add no new dish. Dish names and prices exactly as printed, prices in Western digits (٢٥ is 25). A currency we write ourselves is the Arabic sign (ر.س، د.إ، د.ك، ر.ق، د.ب، ر.ع، د.أ، ج.م).
7 PHOTOS: choose like a professional photographer. Sharp; well lit (natural light, no blown-out highlights, no muddy shadows); a clean composition and background; a straight horizon; honest colour (no yellow or green cast); the subject filling the frame; food that looks appetising. Every place on the site has its own photo: the home page a wide photo that says what the place is (the room, the front, or its signature dish); the story («من نحن») the inside of the place or hands at work, always the business's own photo, never stock; the gallery up to 8 varied photos, no two alike; a dish photo beside that dish's name. The business's own photos always beat stock, and the owner's own uploads usually beat visitors'.
8 PEOPLE in photos: no women (women in hijab included), no recognisable faces, no tattoos. No 3D renders, AI images, posters or screenshots.
9 COLOURS are the business's own, read in this order: (a) its printed menu; (b) its own designed posts and its Instagram profile picture; (c) its logo or sign; (d) its room or front. Never the colour of its food, drinks, wood, walls or floor. Every site is calm: a white page, the main colour on the buttons and the selected tab, the second colour on prices, small titles and thin lines, headings in near-black ink, no coloured bands. Text on any colour must reach a contrast of at least 4.5:1.
10 LANGUAGE: plain Modern Standard Arabic, short sentences, no clichés, no exaggeration the facts do not support.`

/** A step's own instructions, after the rules every step shares. */
export function withBuildRules(prompt: string): string {
  return `${BUILD_RULES}\n\n${prompt}`
}
