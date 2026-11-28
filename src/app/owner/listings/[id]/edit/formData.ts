import type { OwnListing } from "@/lib/ownerListings";
import { parseJsonList } from "@/lib/listing";
import type { FormListing } from "./ListingForm";

// The listing form's starting values from a listing row (owner edit page and, Part 33, the admin edit page).
// node:sqlite rows have no prototype, so this also makes a plain object React can send to the browser.
export function toFormListing(l: OwnListing): FormListing {
  return {
    id: l.id,
    status: l.status,
    title: l.title ?? "",
    description: l.description,
    property_type: l.property_type ?? "apartment",
    bhk: l.bhk ?? 1,
    bathrooms: l.bathrooms ?? 1,
    rent: l.rent ?? 0,
    deposit: l.deposit ?? 0,
    maintenance: l.maintenance ?? 0,
    area_sqft: l.area_sqft,
    floor: l.floor,
    total_floors: l.total_floors,
    furnishing: l.furnishing ?? "unfurnished",
    facing: (l as { facing?: string | null }).facing ?? null,
    deal: l.deal === "sale" || l.deal === "stay" ? l.deal : "rent",
    sale_price: l.sale_price ?? null,
    stays: !!l.stays,
    price_hour: l.price_hour ?? null,
    price_night: l.price_night ?? null,
    price_month: l.price_month ?? null,
    min_hours: l.min_hours ?? 3,
    max_guests: l.max_guests ?? 2,
    stay_tags: parseJsonList(l.stay_tags ?? "[]"),
    checkin_time: l.checkin_time ?? "12:00",
    checkout_time: l.checkout_time ?? "11:00",
    available_from: l.available_from,
    tenant_prefs: parseJsonList(l.tenant_prefs),
    pets_allowed: !!l.pets_allowed,
    amenities: parseJsonList(l.amenities),
    locality_id: l.locality_id,
    address_line: l.address_line,
    lat: l.lat,
    lng: l.lng,
    blur_lat: l.blur_lat,
    blur_lng: l.blur_lng,
    draft_step: l.draft_step,
    needs_owner_check: !!l.needs_owner_check,
  };
}
