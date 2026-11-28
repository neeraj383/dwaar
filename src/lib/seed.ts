import type { DatabaseSync } from "node:sqlite";
import { blurPoint, seededRandom } from "./geo";

// Sample data for Bengaluru, loaded once when the database has no localities.
// Phone numbers 90000000xx are fake and only for testing.

const LOCALITIES: [name: string, lat: number, lng: number, landmarks: string][] = [
  ["Koramangala", 12.9352, 77.6245, "Forum Mall, Sony Signal, Jyoti Nivas College"],
  ["HSR Layout", 12.9116, 77.6474, "Agara Lake, 27th Main, Silk Board"],
  ["Indiranagar", 12.9784, 77.6408, "100 Feet Road, Indiranagar Metro, CMH Road"],
  ["Whitefield", 12.9698, 77.75, "ITPL, Phoenix Marketcity, Whitefield Metro"],
  ["Hebbal", 13.0358, 77.597, "Manyata Tech Park, Hebbal Flyover, Esteem Mall"],
  ["Thanisandra", 13.055, 77.634, "Manyata Tech Park, Elements Mall, RK Hegde Nagar"],
  ["Bellandur", 12.9304, 77.6784, "Outer Ring Road, Ecospace, RMZ Ecoworld"],
  ["Marathahalli", 12.9569, 77.7011, "Outer Ring Road, Kundalahalli, Innovative Multiplex"],
  ["Sarjapur Road", 12.901, 77.687, "Wipro Corporate Office, Kaikondrahalli, Total Mall"],
  ["Electronic City", 12.8452, 77.6602, "Infosys Campus, Electronic City Phase 1, Neeladri Nagar"],
  ["BTM Layout", 12.9166, 77.6101, "Udupi Garden, BTM Lake, Madiwala"],
  ["JP Nagar", 12.9063, 77.5857, "Mini Forest, Dalmia Circle, JP Nagar Metro"],
  ["Jayanagar", 12.925, 77.5938, "4th Block Complex, Lalbagh West Gate, Jayanagar Metro"],
  ["Malleshwaram", 13.0035, 77.571, "Sampige Road, Mantri Square, 18th Cross"],
  ["Yelahanka", 13.1007, 77.5963, "Yelahanka New Town, Airport Road, Puttenahalli Lake"],
];

const OWNERS: [phone: string, name: string, language: string][] = [
  ["+919000000011", "Lakshmi Narayan", "kn"],
  ["+919000000012", "Rohan Mehta", "en"],
  ["+919000000013", "Fatima Sheikh", "hi"],
  ["+919000000014", "Venkatesh Rao", "te"],
  ["+919000000015", "Priya Nair", "en"],
  ["+919000000016", "Gurpreet Singh", "hi"],
];

type SeedListing = {
  owner: number; // index in OWNERS
  locality: string;
  title: string;
  description: string;
  type: "apartment" | "independent_house" | "builder_floor" | "villa";
  bhk: number;
  baths: number;
  rent: number;
  deposit: number;
  maintenance: number;
  area: number;
  floor: number;
  floors: number;
  furnishing: "unfurnished" | "semi" | "full";
  availableInDays: number;
  prefs: string[];
  pets: boolean;
  amenities: string[];
  publishedDaysAgo: number;
  tourDaysAgo: number | null; // null = no verified tour yet
};

const LISTINGS: SeedListing[] = [
  { owner: 0, locality: "Koramangala", title: "Sunny 2 BHK near Forum Mall", description: "A bright corner flat with cross ventilation, a quiet lane and a kirana shop downstairs.", type: "apartment", bhk: 2, baths: 2, rent: 42000, deposit: 200000, maintenance: 3500, area: 1150, floor: 3, floors: 5, furnishing: "semi", availableInDays: 10, prefs: ["family", "company"], pets: true, amenities: ["parking_car", "lift", "power_backup", "cauvery_water", "security", "balcony"], publishedDaysAgo: 2, tourDaysAgo: 3 },
  { owner: 1, locality: "HSR Layout", title: "1 BHK for working professionals, Sector 2", description: "Compact and well kept, ten minutes to Agara Lake, with fibre internet already wired.", type: "builder_floor", bhk: 1, baths: 1, rent: 24000, deposit: 100000, maintenance: 1500, area: 600, floor: 2, floors: 4, furnishing: "full", availableInDays: 0, prefs: ["bachelor_men", "bachelor_women", "company"], pets: false, amenities: ["parking_bike", "power_backup", "borewell", "cctv"], publishedDaysAgo: 1, tourDaysAgo: 1 },
  { owner: 2, locality: "Indiranagar", title: "Garden-facing 3 BHK off 100 Feet Road", description: "Large rooms, a private garden patch and a covered car park, five minutes from the metro.", type: "independent_house", bhk: 3, baths: 3, rent: 85000, deposit: 500000, maintenance: 0, area: 1800, floor: 0, floors: 2, furnishing: "semi", availableInDays: 20, prefs: ["family", "company"], pets: true, amenities: ["parking_car", "power_backup", "borewell", "cauvery_water", "balcony"], publishedDaysAgo: 5, tourDaysAgo: 6 },
  { owner: 3, locality: "Whitefield", title: "2 BHK in gated society near ITPL", description: "Walk to ITPL, with a clubhouse, pool and a children's play area inside the society.", type: "apartment", bhk: 2, baths: 2, rent: 32000, deposit: 150000, maintenance: 4000, area: 1200, floor: 7, floors: 14, furnishing: "semi", availableInDays: 5, prefs: ["family", "bachelor_men", "bachelor_women"], pets: false, amenities: ["parking_car", "lift", "power_backup", "water_24x7", "security", "cctv", "gym", "pool", "gated", "piped_gas"], publishedDaysAgo: 3, tourDaysAgo: 4 },
  { owner: 4, locality: "Thanisandra", title: "3 BHK ten minutes from Manyata Tech Park", description: "Spacious family flat with a utility area, east-facing balcony and a temple nearby.", type: "apartment", bhk: 3, baths: 2, rent: 38000, deposit: 200000, maintenance: 3000, area: 1450, floor: 4, floors: 8, furnishing: "unfurnished", availableInDays: 15, prefs: ["family"], pets: false, amenities: ["parking_car", "lift", "power_backup", "water_24x7", "security", "gated"], publishedDaysAgo: 4, tourDaysAgo: 4 },
  { owner: 5, locality: "Hebbal", title: "Furnished 1 BHK with lake view", description: "Ready to move in, with a fridge, washing machine and a view over Hebbal lake.", type: "apartment", bhk: 1, baths: 1, rent: 28000, deposit: 120000, maintenance: 2500, area: 700, floor: 9, floors: 12, furnishing: "full", availableInDays: 0, prefs: ["bachelor_men", "bachelor_women", "company"], pets: false, amenities: ["parking_bike", "lift", "power_backup", "water_24x7", "gym", "gated"], publishedDaysAgo: 8, tourDaysAgo: null },
  { owner: 0, locality: "Bellandur", title: "2 BHK on Outer Ring Road, near Ecospace", description: "Skip the traffic: walk to Ecospace, with a supermarket inside the complex.", type: "apartment", bhk: 2, baths: 2, rent: 36000, deposit: 180000, maintenance: 3800, area: 1180, floor: 5, floors: 10, furnishing: "semi", availableInDays: 7, prefs: ["family", "bachelor_men", "bachelor_women", "company"], pets: true, amenities: ["parking_car", "lift", "power_backup", "water_24x7", "security", "gym", "gated"], publishedDaysAgo: 6, tourDaysAgo: 7 },
  { owner: 1, locality: "Marathahalli", title: "Budget 1 RK near Kundalahalli", description: "Simple, clean single room with a kitchenette, perfect for a first job.", type: "builder_floor", bhk: 0, baths: 1, rent: 12000, deposit: 40000, maintenance: 500, area: 320, floor: 3, floors: 4, furnishing: "semi", availableInDays: 0, prefs: ["bachelor_men", "bachelor_women"], pets: false, amenities: ["parking_bike", "borewell"], publishedDaysAgo: 2, tourDaysAgo: null },
  { owner: 2, locality: "Sarjapur Road", title: "3 BHK villa in a gated community", description: "Independent villa with a terrace, a small lawn and a clubhouse for the kids.", type: "villa", bhk: 3, baths: 3, rent: 72000, deposit: 400000, maintenance: 5000, area: 2200, floor: 0, floors: 2, furnishing: "semi", availableInDays: 30, prefs: ["family", "company"], pets: true, amenities: ["parking_car", "power_backup", "water_24x7", "security", "cctv", "pool", "gym", "gated", "balcony"], publishedDaysAgo: 9, tourDaysAgo: 10 },
  { owner: 3, locality: "Electronic City", title: "2 BHK near Infosys, Phase 1", description: "Quiet society with a company shuttle stop at the gate and good water supply.", type: "apartment", bhk: 2, baths: 2, rent: 22000, deposit: 100000, maintenance: 2500, area: 1050, floor: 2, floors: 6, furnishing: "unfurnished", availableInDays: 3, prefs: ["family", "bachelor_men", "bachelor_women"], pets: false, amenities: ["parking_car", "lift", "power_backup", "water_24x7", "security", "gated"], publishedDaysAgo: 3, tourDaysAgo: 3 },
  { owner: 4, locality: "BTM Layout", title: "1 BHK for women, near BTM Lake", description: "Safe, well-lit street with a women-only building and a caretaker on site.", type: "builder_floor", bhk: 1, baths: 1, rent: 18000, deposit: 60000, maintenance: 1000, area: 550, floor: 1, floors: 3, furnishing: "full", availableInDays: 0, prefs: ["bachelor_women"], pets: false, amenities: ["parking_bike", "power_backup", "cctv", "borewell"], publishedDaysAgo: 1, tourDaysAgo: 2 },
  { owner: 5, locality: "JP Nagar", title: "Independent 2 BHK house, 6th Phase", description: "Ground floor house with a sit-out, near the Mini Forest walking track.", type: "independent_house", bhk: 2, baths: 2, rent: 26000, deposit: 150000, maintenance: 0, area: 1000, floor: 0, floors: 1, furnishing: "unfurnished", availableInDays: 12, prefs: ["family"], pets: true, amenities: ["parking_car", "borewell", "cauvery_water"], publishedDaysAgo: 11, tourDaysAgo: null },
  { owner: 0, locality: "Jayanagar", title: "Traditional 3 BHK, 4th Block", description: "A well-loved family home with a pooja room, near the 4th Block shopping complex.", type: "independent_house", bhk: 3, baths: 2, rent: 48000, deposit: 300000, maintenance: 0, area: 1600, floor: 1, floors: 2, furnishing: "semi", availableInDays: 25, prefs: ["family"], pets: false, amenities: ["parking_car", "cauvery_water", "borewell", "balcony"], publishedDaysAgo: 4, tourDaysAgo: 5 },
  { owner: 1, locality: "Malleshwaram", title: "Heritage-lane 2 BHK near Sampige Road", description: "Tree-lined street with old Bengaluru charm, a short walk from the metro.", type: "apartment", bhk: 2, baths: 2, rent: 34000, deposit: 200000, maintenance: 2000, area: 1100, floor: 2, floors: 4, furnishing: "semi", availableInDays: 0, prefs: ["family", "company"], pets: false, amenities: ["parking_car", "lift", "power_backup", "cauvery_water", "security"], publishedDaysAgo: 7, tourDaysAgo: 8 },
  { owner: 2, locality: "Yelahanka", title: "4 BHK duplex near the airport road", description: "Large duplex for a big family, with two balconies and room for a home office.", type: "apartment", bhk: 4, baths: 4, rent: 55000, deposit: 300000, maintenance: 6000, area: 2600, floor: 11, floors: 12, furnishing: "unfurnished", availableInDays: 18, prefs: ["family", "company"], pets: true, amenities: ["parking_car", "lift", "power_backup", "water_24x7", "security", "cctv", "gym", "pool", "gated", "piped_gas", "balcony"], publishedDaysAgo: 12, tourDaysAgo: 12 },
];

export function seedIfEmpty(conn: DatabaseSync) {
  // Part 30: migration 15 adds cities across India, so "empty" means no Bengaluru areas yet (not an empty table).
  const row = conn.prepare("SELECT COUNT(*) AS n FROM localities WHERE city = 'Bengaluru'").get() as { n: number };
  if (row.n > 0) return;

  const random = seededRandom(506);
  const now = Date.now();
  const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
  const date = (inDays: number) =>
    new Date(now + inDays * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  conn.exec("BEGIN IMMEDIATE");
  try {
    const addLocality = conn.prepare(
      "INSERT INTO localities (city, name, slug, lat, lng, landmarks) VALUES ('Bengaluru', ?, ?, ?, ?, ?)",
    );
    const localityIds = new Map<string, { id: number; lat: number; lng: number }>();
    for (const [name, lat, lng, landmarks] of LOCALITIES) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const r = addLocality.run(name, slug, lat, lng, landmarks);
      localityIds.set(name, { id: Number(r.lastInsertRowid), lat, lng });
    }

    // A real site (SEED_SAMPLE_DATA=0, the production default) gets only the areas and landmarks:
    // no sample owners, homes or admin, so nothing fake is ever shown to renters.
    if (process.env.SEED_SAMPLE_DATA === "0" || (process.env.NODE_ENV === "production" && process.env.SEED_SAMPLE_DATA !== "1")) {
      conn.exec("COMMIT");
      return;
    }

    const addUser = conn.prepare(
      `INSERT INTO users (phone, name, language, role, consent_at, created_at)
       VALUES (?, ?, ?, 'owner', ?, ?)`,
    );
    const ownerIds = OWNERS.map(([phone, name, lang]) =>
      Number(addUser.run(phone, name, lang, iso(30), iso(30)).lastInsertRowid),
    );

    // A sample super-admin so the admin pages can be tried straight away.
    conn
      .prepare(
        `INSERT INTO users (phone, name, language, role, admin_role, consent_at, created_at)
         VALUES ('+919000000001', 'Admin (sample)', 'en', 'renter', 'super_admin', ?, ?)`,
      )
      .run(iso(30), iso(30));

    const addListing = conn.prepare(`
      INSERT INTO listings (owner_id, locality_id, title, description, property_type, bhk, bathrooms,
        rent, deposit, maintenance, area_sqft, floor, total_floors, furnishing, available_from,
        tenant_prefs, pets_allowed, amenities, address_line, lat, lng, blur_lat, blur_lng, status,
        verified_tour, tour_captured_at, last_confirmed_at, created_at, updated_at, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', ?, ?, ?, ?, ?, ?)`);
    const addHistory = conn.prepare(
      "INSERT INTO listing_status_history (listing_id, from_status, to_status, by_user_id, note, at) VALUES (?, ?, ?, ?, ?, ?)",
    );

    for (const s of LISTINGS) {
      const loc = localityIds.get(s.locality)!;
      // Exact point: within about 1 km of the locality centre.
      const lat = loc.lat + (random() - 0.5) * 0.018;
      const lng = loc.lng + (random() - 0.5) * 0.018;
      const blur = blurPoint(lat, lng, random);
      const published = iso(s.publishedDaysAgo);
      const r = addListing.run(
        ownerIds[s.owner], loc.id, s.title, s.description, s.type, s.bhk, s.baths,
        s.rent, s.deposit, s.maintenance, s.area, s.floor, s.floors, s.furnishing, date(s.availableInDays),
        JSON.stringify(s.prefs), s.pets ? 1 : 0, JSON.stringify(s.amenities),
        `Sample address, ${s.locality}, Bengaluru`, lat, lng, blur.lat, blur.lng,
        // No badge: sample homes have no tour. The badge only ever comes from a checked tour.
        0, null,
        published, iso(s.publishedDaysAgo + 1), published, published,
      );
      addHistory.run(Number(r.lastInsertRowid), null, "live", null, "Sample data", published);
    }
    conn.exec("COMMIT");
    console.log(`[db] loaded sample data: ${LOCALITIES.length} localities, ${LISTINGS.length} listings`);
  } catch (err) {
    conn.exec("ROLLBACK");
    throw err;
  }
}
