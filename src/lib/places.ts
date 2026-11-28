// All-India places (Part 30): cities and pilgrimage towns, and well-known places of worship of many faiths, for stays
// and religious / pilgrimage stays. Pure, so search, the home page and the tests agree. Points are approximate centres
// (good to a few hundred metres): distances are always shown as "about".
import { kmBetween } from "./commute.ts";

// lang: the main regional language, suggested when someone picks the city (Part 32). All pages also work in English.
export type City = { slug: string; name: string; state: string; lat: number; lng: number; lang: string; pilgrim?: boolean };

export const CITIES: City[] = [
  { slug: "bengaluru", name: "Bengaluru", state: "Karnataka", lat: 12.9716, lng: 77.5946, lang: "kn" },
  { slug: "mysuru", name: "Mysuru", state: "Karnataka", lat: 12.2958, lng: 76.6394, lang: "kn" },
  { slug: "udupi", name: "Udupi", state: "Karnataka", lat: 13.3409, lng: 74.7421, lang: "kn", pilgrim: true },
  { slug: "dharmasthala", name: "Dharmasthala", state: "Karnataka", lat: 12.9480, lng: 75.3813, lang: "kn", pilgrim: true },
  { slug: "shravanabelagola", name: "Shravanabelagola", state: "Karnataka", lat: 12.8590, lng: 76.4840, lang: "kn", pilgrim: true },
  { slug: "melkote", name: "Melkote", state: "Karnataka", lat: 12.6626, lng: 76.6450, lang: "kn", pilgrim: true },
  { slug: "mumbai", name: "Mumbai", state: "Maharashtra", lat: 19.0760, lng: 72.8777, lang: "mr" },
  { slug: "pune", name: "Pune", state: "Maharashtra", lat: 18.5204, lng: 73.8567, lang: "mr" },
  { slug: "shirdi", name: "Shirdi", state: "Maharashtra", lat: 19.7669, lng: 74.4774, lang: "mr", pilgrim: true },
  { slug: "delhi", name: "Delhi", state: "Delhi", lat: 28.6139, lng: 77.2090, lang: "hi" },
  { slug: "varanasi", name: "Varanasi", state: "Uttar Pradesh", lat: 25.3176, lng: 82.9739, lang: "hi", pilgrim: true },
  { slug: "vrindavan", name: "Vrindavan", state: "Uttar Pradesh", lat: 27.5650, lng: 77.6593, lang: "hi", pilgrim: true },
  { slug: "haridwar", name: "Haridwar", state: "Uttarakhand", lat: 29.9457, lng: 78.1642, lang: "hi", pilgrim: true },
  { slug: "rishikesh", name: "Rishikesh", state: "Uttarakhand", lat: 30.0869, lng: 78.2676, lang: "hi", pilgrim: true },
  { slug: "ujjain", name: "Ujjain", state: "Madhya Pradesh", lat: 23.1765, lng: 75.7885, lang: "hi", pilgrim: true },
  { slug: "ajmer", name: "Ajmer", state: "Rajasthan", lat: 26.4499, lng: 74.6399, lang: "hi", pilgrim: true },
  { slug: "jaipur", name: "Jaipur", state: "Rajasthan", lat: 26.9124, lng: 75.7873, lang: "hi" },
  { slug: "bodh-gaya", name: "Bodh Gaya", state: "Bihar", lat: 24.6961, lng: 84.9869, lang: "hi", pilgrim: true },
  { slug: "amritsar", name: "Amritsar", state: "Punjab", lat: 31.6340, lng: 74.8723, lang: "pa", pilgrim: true },
  { slug: "hyderabad", name: "Hyderabad", state: "Telangana", lat: 17.3850, lng: 78.4867, lang: "te" },
  { slug: "tirupati", name: "Tirupati", state: "Andhra Pradesh", lat: 13.6288, lng: 79.4192, lang: "te", pilgrim: true },
  { slug: "chennai", name: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2707, lang: "ta" },
  { slug: "madurai", name: "Madurai", state: "Tamil Nadu", lat: 9.9252, lng: 78.1198, lang: "ta", pilgrim: true },
  { slug: "velankanni", name: "Velankanni", state: "Tamil Nadu", lat: 10.6809, lng: 79.8496, lang: "ta", pilgrim: true },
  { slug: "rameswaram", name: "Rameswaram", state: "Tamil Nadu", lat: 9.2881, lng: 79.3129, lang: "ta", pilgrim: true },
  { slug: "kochi", name: "Kochi", state: "Kerala", lat: 9.9312, lng: 76.2673, lang: "ml" },
  { slug: "guruvayur", name: "Guruvayur", state: "Kerala", lat: 10.5946, lng: 76.0400, lang: "ml", pilgrim: true },
  { slug: "kolkata", name: "Kolkata", state: "West Bengal", lat: 22.5726, lng: 88.3639, lang: "bn" },
  { slug: "puri", name: "Puri", state: "Odisha", lat: 19.8135, lng: 85.8312, lang: "or", pilgrim: true },
  { slug: "ahmedabad", name: "Ahmedabad", state: "Gujarat", lat: 23.0225, lng: 72.5714, lang: "gu" },
  { slug: "dwarka", name: "Dwarka", state: "Gujarat", lat: 22.2394, lng: 68.9678, lang: "gu", pilgrim: true },
  { slug: "goa", name: "Goa (Panaji)", state: "Goa", lat: 15.4909, lng: 73.8278, lang: "kok" },
];

export type Shrine = { slug: string; name: string; faith: string; city: string; lat: number; lng: number };

// A wide, respectful mix of faiths. Add more as hosts list near them.
export const SHRINES: Shrine[] = [
  // Bengaluru
  { slug: "iskcon-bengaluru", name: "ISKCON Temple", faith: "Hindu", city: "bengaluru", lat: 13.0098, lng: 77.5511 },
  { slug: "bull-temple", name: "Bull Temple (Dodda Basavana Gudi)", faith: "Hindu", city: "bengaluru", lat: 12.9425, lng: 77.5684 },
  { slug: "banashankari", name: "Banashankari Amma Temple", faith: "Hindu", city: "bengaluru", lat: 12.9156, lng: 77.5737 },
  { slug: "gavi-gangadhareshwara", name: "Gavi Gangadhareshwara Temple", faith: "Hindu", city: "bengaluru", lat: 12.9483, lng: 77.5662 },
  { slug: "st-marys-basilica", name: "St. Mary's Basilica", faith: "Christian", city: "bengaluru", lat: 12.9866, lng: 77.6040 },
  { slug: "jamia-masjid-blr", name: "Jamia Masjid (City Market)", faith: "Muslim", city: "bengaluru", lat: 12.9643, lng: 77.5768 },
  { slug: "ulsoor-gurudwara", name: "Gurudwara Sri Guru Singh Sabha (Ulsoor)", faith: "Sikh", city: "bengaluru", lat: 12.9817, lng: 77.6194 },
  // Karnataka
  { slug: "chamundeshwari", name: "Chamundeshwari Temple", faith: "Hindu", city: "mysuru", lat: 12.2725, lng: 76.6704 },
  { slug: "udupi-krishna", name: "Sri Krishna Matha", faith: "Hindu", city: "udupi", lat: 13.3409, lng: 74.7466 },
  { slug: "dharmasthala-manjunatha", name: "Sri Manjunatha Temple", faith: "Hindu", city: "dharmasthala", lat: 12.9480, lng: 75.3813 },
  { slug: "gommateshwara", name: "Gommateshwara (Bahubali)", faith: "Jain", city: "shravanabelagola", lat: 12.8590, lng: 76.4840 },
  { slug: "cheluvanarayana", name: "Cheluvanarayana Swamy Temple", faith: "Hindu", city: "melkote", lat: 12.6626, lng: 76.6450 },
  // Across India
  { slug: "tirumala", name: "Sri Venkateswara Temple, Tirumala", faith: "Hindu", city: "tirupati", lat: 13.6833, lng: 79.3474 },
  { slug: "golden-temple", name: "Sri Harmandir Sahib (Golden Temple)", faith: "Sikh", city: "amritsar", lat: 31.6200, lng: 74.8765 },
  { slug: "kashi-vishwanath", name: "Kashi Vishwanath Temple", faith: "Hindu", city: "varanasi", lat: 25.3109, lng: 83.0107 },
  { slug: "ajmer-sharif", name: "Ajmer Sharif Dargah", faith: "Muslim (Sufi)", city: "ajmer", lat: 26.4560, lng: 74.6283 },
  { slug: "jagannath-puri", name: "Jagannath Temple", faith: "Hindu", city: "puri", lat: 19.8048, lng: 85.8179 },
  { slug: "meenakshi", name: "Meenakshi Amman Temple", faith: "Hindu", city: "madurai", lat: 9.9195, lng: 78.1193 },
  { slug: "shirdi-sai", name: "Sai Baba Samadhi Mandir", faith: "Hindu / Sai", city: "shirdi", lat: 19.7669, lng: 74.4774 },
  { slug: "velankanni-basilica", name: "Basilica of Our Lady of Good Health", faith: "Christian", city: "velankanni", lat: 10.6809, lng: 79.8496 },
  { slug: "mahabodhi", name: "Mahabodhi Temple", faith: "Buddhist", city: "bodh-gaya", lat: 24.6959, lng: 84.9913 },
  { slug: "banke-bihari", name: "Banke Bihari Temple", faith: "Hindu", city: "vrindavan", lat: 27.5807, lng: 77.6990 },
  { slug: "mahakaleshwar", name: "Mahakaleshwar Jyotirlinga", faith: "Hindu", city: "ujjain", lat: 23.1828, lng: 75.7682 },
  { slug: "guruvayur-temple", name: "Guruvayur Sri Krishna Temple", faith: "Hindu", city: "guruvayur", lat: 10.5946, lng: 76.0400 },
  { slug: "har-ki-pauri", name: "Har Ki Pauri", faith: "Hindu", city: "haridwar", lat: 29.9567, lng: 78.1714 },
  { slug: "ramanathaswamy", name: "Ramanathaswamy Temple", faith: "Hindu", city: "rameswaram", lat: 9.2881, lng: 79.3174 },
  { slug: "dwarkadhish", name: "Dwarkadhish Temple", faith: "Hindu", city: "dwarka", lat: 22.2376, lng: 68.9674 },
  { slug: "siddhivinayak", name: "Siddhivinayak Temple", faith: "Hindu", city: "mumbai", lat: 19.0169, lng: 72.8302 },
  { slug: "haji-ali", name: "Haji Ali Dargah", faith: "Muslim (Sufi)", city: "mumbai", lat: 18.9827, lng: 72.8089 },
  { slug: "jama-masjid-delhi", name: "Jama Masjid", faith: "Muslim", city: "delhi", lat: 28.6507, lng: 77.2334 },
  { slug: "bangla-sahib", name: "Gurudwara Bangla Sahib", faith: "Sikh", city: "delhi", lat: 28.6264, lng: 77.2090 },
  { slug: "bom-jesus", name: "Basilica of Bom Jesus", faith: "Christian", city: "goa", lat: 15.5009, lng: 73.9116 },
];

export const NEAR_SHRINE_KM = 15; // a stay counts as a pilgrimage stay within this distance of a place of worship

export function cityBySlug(slug: string | null | undefined): City | null {
  return CITIES.find((c) => c.slug === slug) ?? null;
}
export function shrineBySlug(slug: string | null | undefined): Shrine | null {
  return SHRINES.find((s) => s.slug === slug) ?? null;
}

// The nearest place of worship to a point, if one is within NEAR_SHRINE_KM.
export function nearestShrine(lat: number, lng: number): { shrine: Shrine; km: number } | null {
  let best: { shrine: Shrine; km: number } | null = null;
  for (const s of SHRINES) {
    const km = kmBetween(lat, lng, s.lat, s.lng);
    if (km <= NEAR_SHRINE_KM && (!best || km < best.km)) best = { shrine: s, km: Math.round(km * 10) / 10 };
  }
  return best;
}

// The city a point is in: the nearest city centre within 60 km.
export function cityOf(lat: number, lng: number): City | null {
  let best: { c: City; km: number } | null = null;
  for (const c of CITIES) {
    const km = kmBetween(lat, lng, c.lat, c.lng);
    if (km <= 60 && (!best || km < best.km)) best = { c, km };
  }
  return best?.c ?? null;
}
