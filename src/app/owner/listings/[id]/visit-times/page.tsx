import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { getAvailability } from "@/lib/availability";
import { todayIN } from "@/lib/time";
import { slotsFor } from "@/lib/visits";
import { addDays } from "@/lib/visits/slots";
import { VisitTimesEditor } from "./VisitTimesEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Visit times" };

// The owner sets when renters can come and see the home.
export default async function VisitTimesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/owner/listings/${id}/visit-times`);
  const listingId = Number(id);
  let initial;
  try {
    initial = getAvailability(listingId, user.id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const today = todayIN();
  return (
    <div className="wrap page">
      <div className="form-shell stack">
        <Link href={`/owner/listings/${listingId}`} className="small">← Back to your home</Link>
        <div>
          <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Visit times</h1>
          <p className="muted" style={{ margin: 0 }}>When can renters come and see the home? They pick a 30-minute slot and you confirm each visit.</p>
        </div>
        <VisitTimesEditor listingId={listingId} initial={initial} initialDays={slotsFor(listingId)} today={today} lastDate={addDays(today, 60)} />
      </div>
    </div>
  );
}
