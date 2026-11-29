import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { shortlist } from "@/lib/shortlist";
import { dayLabel, todayIN } from "@/lib/time";
import { addDays } from "@/lib/visits/slots";
import { PlanDay } from "./PlanDay";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan a visit day", robots: { index: false } };

// Visit day planner (Part 28): pick 2–4 shortlisted homes and a day; we line up back-to-back visits.
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const user = await requireUser("/plan");
  const homes = shortlist(user.id)
    .filter((h) => h.status === "live" && !h.under_review)
    .map((h) => ({ id: h.id, title: h.title, locality: h.locality_name ?? "", monthly: h.rent + h.maintenance, cover: h.cover }));
  const want = new Set(((await searchParams).ids ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0));
  const today = todayIN();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).map((d) => ({ date: d, label: dayLabel(d) }));
  return (
    <div className="wrap page">
      <div className="narrow stack">
        <div>
          <Link href="/shortlist" className="small">← Shortlist</Link>
          <h1 style={{ fontSize: "1.6rem", margin: "8px 0 2px" }}>Plan a visit day</h1>
          <p className="muted" style={{ margin: 0 }}>Pick 2 to 4 homes and a day. We line up the visits back to back, in a sensible order, with time to travel between them.</p>
        </div>
        {homes.length >= 2 ? (
          <PlanDay homes={homes.map((h) => ({ ...h }))} days={days} initial={[...want].filter((id) => homes.some((h) => h.id === id)).slice(0, 4)} needsName={!user.name} />
        ) : (
          <div className="card empty">
            <h2 style={{ fontSize: "1.1rem" }}>Shortlist a few homes first</h2>
            <p className="muted">Tap the heart on at least two homes you'd like to see, then come back here.</p>
            <Link href="/rent" className="btn btn-primary">Find homes</Link>
          </div>
        )}
      </div>
    </div>
  );
}
