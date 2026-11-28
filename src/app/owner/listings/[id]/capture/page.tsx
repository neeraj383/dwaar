import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { captureStatus } from "@/lib/capture";
import { getOwnListing } from "@/lib/ownerListings";
import { CaptureApp, type Status } from "./CaptureApp";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shoot your tour" };

// Guided tour capture for the listing's owner. ?simulate=1 opens a fake camera (development only).
export default async function CapturePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ simulate?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/owner/listings/${id}/capture`);
  let status: Status;
  let listing;
  try {
    listing = getOwnListing(Number(id), user.id);
    status = captureStatus(user, listing.id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const simulatorAllowed = process.env.NODE_ENV !== "production";
  // Plain objects only: React can't send database rows (null prototype) to the browser.
  const initial = JSON.parse(JSON.stringify(status)) as Status;
  return (
    <div className="wrap page">
      <CaptureApp
        listingId={listing.id}
        title={listing.title || "Your home"}
        initial={initial}
        simulate={simulatorAllowed && sp.simulate === "1"}
        simulatorAllowed={simulatorAllowed}
        hasPin={listing.lat !== null && listing.lng !== null}
      />
    </div>
  );
}
