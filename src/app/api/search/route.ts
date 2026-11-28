import { NextResponse } from "next/server";
import { clientIp, route } from "@/lib/http";
import { LIMITS, hit } from "@/lib/rateLimit";
import { PAGE_SIZE, searchListings } from "@/lib/search";
import { parseFilters } from "@/lib/searchFilters";

// GET /api/search?q=&min=&max=&bhk=&furnishing=&moveBy=&tenant=&pets=&parking=&tour=&verified=&radius=&sort=&page=
// Anyone. Live homes matching the filters, a page at a time, plus map pins for all matches.
// Only public fields: never the exact address or exact point. Limited to 120 searches a minute per IP.
export const GET = route(async (req) => {
  hit(LIMITS.search, clientIp(req) ?? "local");
  const f = parseFilters(new URL(req.url).searchParams);
  const r = searchListings(f);
  return NextResponse.json({
    filters: f,
    place: r.place,
    total: r.total,
    page: f.page,
    pageSize: PAGE_SIZE,
    results: r.rows.map((l) => ({
      id: l.id, title: l.title, locality: l.locality_name, bhk: l.bhk, furnishing: l.furnishing,
      rent: l.rent, maintenance: l.maintenance, monthly: l.monthly, deposit: l.deposit, area_sqft: l.area_sqft,
      available_from: l.available_from, verified_tour: !!l.verified_tour, has_tour: !!l.has_tour,
      distance_km: l.distance_km, cover: l.cover, url: `/listing/${l.id}`,
      facing: l.facing ?? null, commute: l.commute ?? null, // Part 28
      deal: l.deal ?? "rent", stays: !!l.stays, price_hour: l.price_hour ?? null, price_night: l.price_night ?? null, price_month: l.price_month ?? null, shrine: l.shrine ?? null, // Part 30
    })),
    pins: r.pins,
  });
});
