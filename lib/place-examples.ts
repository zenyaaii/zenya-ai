import { countryOfPhone } from '@/utils/services/wizard-help'

/**
 * The examples a wizard shows in its empty fields, from the owner's own
 * country. The paid run of 29 November found a Jordanian phone (+962) as the
 * example for a salon in Doha, and Beirut for a restaurant in Riyadh: an
 * example from somewhere else reads as a form made for someone else.
 *
 * The country comes from Google (addressComponents' country code), else from
 * the phone's calling code, else Saudi Arabia, where most owners are.
 */
export type PlaceExample = {
  city: string
  area: string
  address: string
  phone: string
  /** The currency sign written after a price. */
  currency: string
  /** A menu or service price, as it is written there. */
  price: string
}

const EX: Record<string, PlaceExample> = {
  SA: { city: 'الرياض', area: 'العليا', address: 'طريق الملك فهد، العليا', phone: '+966 5x xxx xxxx', currency: 'ر.س', price: '45 ر.س' },
  AE: { city: 'دبي', area: 'الكرامة', address: 'شارع الكرامة، الكرامة', phone: '+971 5x xxx xxxx', currency: 'د.إ', price: '45 د.إ' },
  KW: { city: 'الكويت', area: 'السالمية', address: 'شارع سالم المبارك، السالمية', phone: '+965 xxxx xxxx', currency: 'د.ك', price: '3 د.ك' },
  QA: { city: 'الدوحة', area: 'الدفنة', address: 'شارع الكورنيش، الدفنة', phone: '+974 xxxx xxxx', currency: 'ر.ق', price: '45 ر.ق' },
  BH: { city: 'المنامة', area: 'الجفير', address: 'شارع الجفير، الجفير', phone: '+973 xxxx xxxx', currency: 'د.ب', price: '4 د.ب' },
  OM: { city: 'مسقط', area: 'القرم', address: 'شارع القرم، القرم', phone: '+968 xxxx xxxx', currency: 'ر.ع', price: '4 ر.ع' },
  JO: { city: 'عمّان', area: 'تلاع العلي', address: 'شارع عبدالله العزب، تلاع العلي', phone: '+962 7x xxx xxxx', currency: 'د.أ', price: '8 د.أ' },
  EG: { city: 'القاهرة', area: 'الزمالك', address: 'شارع 26 يوليو، الزمالك', phone: '+20 1x xxxx xxxx', currency: 'ج.م', price: '250 ج.م' },
  LB: { city: 'بيروت', area: 'الجميزة', address: 'شارع غورو، الجميزة', phone: '+961 xx xxx xxx', currency: '$', price: '15 $' },
  IQ: { city: 'بغداد', area: 'الكرادة', address: 'شارع الكرادة داخل، الكرادة', phone: '+964 7xx xxx xxxx', currency: 'د.ع', price: '15000 د.ع' },
  MA: { city: 'الدار البيضاء', area: 'المعاريف', address: 'شارع المسيرة، المعاريف', phone: '+212 6xx xxx xxx', currency: 'د.م', price: '80 د.م' },
}

export function placeExample(country?: string | null, phone?: string): PlaceExample {
  return EX[String(country || '').toUpperCase()] || EX[countryOfPhone(phone || '') || ''] || EX.SA
}
