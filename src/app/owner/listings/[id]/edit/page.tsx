import { notFound, redirect } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseJsonList } from "@/lib/listing";
import { missingForSubmit } from "@/lib/listingInput";
import { getOwnListing, type OwnListing } from "@/lib/ownerListings";
import { todayIN } from "@/lib/time";
import { ListingForm, type FormListing } from "./ListingForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit your home" };

// The 5-step listing form, for the owner of this listing.
export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/owner/listings/${id}/edit`);
  let l: OwnListing;
  try {
    l = getOwnListing(Number(id), user.id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  if (l.status === "rented" || l.status === "expired") redirect(`/owner/listings/${l.id}`);

  // node:sqlite rows have no prototype; React needs plain objects to send them to the browser.
  const localities = (db().prepare("SELECT id, name, lat, lng FROM localities ORDER BY name").all() as {
    id: number; name: string; lat: number; lng: number;
  }[]).map((r) => ({ id: r.id, name: r.name, lat: r.lat, lng: r.lng }));

  const initial: FormListing = {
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

  return (
    <div className="wrap page">
      <ListingForm initial={initial} localities={localities} initialMissing={missingForSubmit(l)} today={todayIN()} />
    </div>
  );
}
