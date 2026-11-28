// Fixed options for listings. The same lists drive the owner form and the renter filters.

export const FURNISHING = {
  unfurnished: "Unfurnished",
  semi: "Semi-furnished",
  full: "Fully furnished",
} as const;

export const PROPERTY_TYPES = {
  apartment: "Apartment",
  independent_house: "Independent house",
  builder_floor: "Builder floor",
  villa: "Villa",
} as const;

export const TENANT_PREFS = {
  family: "Family",
  bachelor_men: "Bachelors (men)",
  bachelor_women: "Bachelors (women)",
  company: "Company lease",
} as const;

export const AMENITIES = {
  parking_car: "Car parking",
  parking_bike: "Bike parking",
  lift: "Lift",
  power_backup: "Power backup",
  water_24x7: "24×7 water",
  borewell: "Borewell",
  cauvery_water: "Cauvery water",
  security: "Security guard",
  cctv: "CCTV",
  gym: "Gym",
  pool: "Swimming pool",
  gated: "Gated society",
  piped_gas: "Piped gas",
  balcony: "Balcony",
} as const;

// Which way the main door faces (Part 28): many Bengaluru renters ask, for Vastu. Optional.
export const FACING = {
  n: "North", ne: "North-east", e: "East", se: "South-east", s: "South", sw: "South-west", w: "West", nw: "North-west",
} as const;

// What the lister wants to do (Part 29). "stay" is short stays (Part 30).
export const DEALS = { rent: "Rent it out", sale: "Sell it", stay: "Host short stays" } as const;
export type Deal = keyof typeof DEALS;

// Stay tags (Part 30): what kind of guest a host welcomes and the house rules, shown as badges and used as filters.
export const STAY_TAGS = {
  veg_only: "Vegetarian only", no_alcohol: "No alcohol", quiet_house: "Quiet house", family_only: "Families only",
  women_only: "Women only", pilgrim_friendly: "Pilgrim-friendly (early check-in for darshan)", couples_welcome: "Couples welcome",
} as const;

export const LISTING_STATUS = {
  draft: "Draft",
  pending_review: "In review",
  live: "Live",
  paused: "Paused",
  rented: "Rented",
  expired: "Expired",
  rejected: "Needs changes",
} as const;

export type Furnishing = keyof typeof FURNISHING;
export type TenantPref = keyof typeof TENANT_PREFS;
export type Amenity = keyof typeof AMENITIES;
export type ListingStatus = keyof typeof LISTING_STATUS;

// 0 -> "1 RK", 2 -> "2 BHK"
export function bhkLabel(bhk: number): string {
  return bhk === 0 ? "1 RK" : `${bhk} BHK`;
}

// 3 of 12 -> "3rd of 12 floors", 0 -> "Ground floor"
export function floorLabel(floor: number | null, total: number | null): string {
  if (floor === null || floor === undefined) return "";
  const name = floor === 0 ? "Ground" : ordinal(floor);
  return total ? `${name} of ${total} floors` : `${name} floor`;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function parseJsonList(text: string | null | undefined): string[] {
  try {
    const v = JSON.parse(text || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// A row from the listings table joined with its locality.
export type ListingRow = {
  id: number;
  owner_id: number;
  title: string;
  description: string;
  property_type: keyof typeof PROPERTY_TYPES;
  bhk: number;
  bathrooms: number;
  rent: number;
  deposit: number;
  maintenance: number;
  area_sqft: number | null;
  floor: number | null;
  total_floors: number | null;
  furnishing: Furnishing;
  available_from: string | null;
  tenant_prefs: string;
  pets_allowed: number;
  amenities: string;
  facing?: string | null; // Part 28
  deal?: "rent" | "sale" | "stay"; // Part 29 (rent when missing)
  sale_price?: number | null; // Part 29, rupees
  stays?: number; price_hour?: number | null; price_night?: number | null; price_month?: number | null; // Part 30
  min_hours?: number; max_guests?: number; stay_tags?: string; checkin_time?: string; checkout_time?: string;
  blur_lat: number | null;
  blur_lng: number | null;
  status: ListingStatus;
  verified_tour: number;
  tour_captured_at: string | null;
  published_at: string | null;
  created_at: string;
  under_review: number; // hidden from renters while reports are checked
  last_confirmed_at: string | null; // owner last said "still available"
  locality_name: string | null;
  locality_slug: string | null;
  city: string | null;
  cover?: string | null; // small cover photo from the published tour, if any
};

// Columns that are safe to show to anyone. The exact address and exact point are left out on purpose.
export const PUBLIC_LISTING_COLUMNS = `
  l.id, l.owner_id, l.title, l.description, l.property_type, l.bhk, l.bathrooms, l.rent, l.deposit,
  l.maintenance, l.area_sqft, l.floor, l.total_floors, l.furnishing, l.available_from, l.tenant_prefs,
  l.pets_allowed, l.amenities, l.facing, l.deal, l.sale_price, l.stays, l.price_hour, l.price_night, l.price_month, l.min_hours, l.max_guests, l.stay_tags, l.checkin_time, l.checkout_time, l.blur_lat, l.blur_lng, l.status, l.verified_tour, l.tour_captured_at,
  l.published_at, l.created_at, l.under_review, l.last_confirmed_at,
  loc.name AS locality_name, loc.slug AS locality_slug, loc.city AS city`;
