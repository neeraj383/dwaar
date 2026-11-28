import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { starterPlan, type FloorPlan } from "@/lib/floorPlan";
import { getOwnListing } from "@/lib/ownerListings";
import { latestTourForOwner } from "@/lib/tours";
import { PlanEditorClient } from "./PlanEditorClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Floor plan" };

// The owner sketches the home's layout. Starts from the tour's rooms when there's no sketch yet.
export default async function FloorPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/owner/listings/${id}/floor-plan`);
  let listingId: number, title: string;
  try {
    const l = getOwnListing(Number(id), user.id);
    listingId = l.id;
    title = l.title || "Your home";
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const tour = latestTourForOwner(user, listingId);
  const tourRooms = (tour?.scenes ?? []).map((s) => ({ sceneId: s.id, name: s.name, type: s.type }));
  const row = db().prepare("SELECT data_json FROM floor_plans WHERE listing_id = ?").get(listingId) as { data_json: string } | undefined;
  const plan: FloorPlan = row ? JSON.parse(row.data_json) : starterPlan(tourRooms);

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 24 }}>
        <Link href={`/owner/listings/${listingId}`} className="small">← {title}</Link>
        <div>
          <h1 style={{ fontSize: "1.5rem" }}>Floor plan</h1>
          <p className="muted" style={{ margin: 0 }}>
            A rough sketch is enough. Place the rooms roughly where they are and size them by eye. Renters can tap a room to jump to it in the tour.
          </p>
        </div>
        <PlanEditorClient listingId={listingId} initial={plan} tourRooms={tourRooms} />
      </div>
    </div>
  );
}
