import { notFound, redirect } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { missingForSubmit } from "@/lib/listingInput";
import { getOwnListing, type OwnListing } from "@/lib/ownerListings";
import { todayIN } from "@/lib/time";
import { ListingForm } from "./ListingForm";
import { toFormListing } from "./formData";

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

  const initial = toFormListing(l);

  return (
    <div className="wrap page">
      <ListingForm initial={initial} localities={localities} initialMissing={missingForSubmit(l)} today={todayIN()} />
    </div>
  );
}
