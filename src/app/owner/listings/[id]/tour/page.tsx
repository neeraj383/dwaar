import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { getOwnListing } from "@/lib/ownerListings";
import { latestTourForOwner } from "@/lib/tours";
import { TourReview } from "./TourReview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review your tour" };

// The owner checks the built tour before renters see it: rooms, arrows between rooms, cover, then publish.
export default async function TourPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/owner/listings/${id}/tour`);
  let title: string, tour;
  try {
    const l = getOwnListing(Number(id), user.id);
    title = l.title || "Your home";
    tour = latestTourForOwner(user, l.id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  return (
    <div className="wrap page">
      <TourReview listingId={Number(id)} title={title} initial={tour ? JSON.parse(JSON.stringify(tour)) : null} />
    </div>
  );
}
