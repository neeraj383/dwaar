import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { renterVisits } from "@/lib/visits";
import { Calendar } from "@/components/Icons";
import { VisitCard } from "@/components/VisitCard";
import { ScamBanner } from "@/components/ScamBanner";

export const dynamic = "force-dynamic";
export const metadata = { title: "My visits" };

// A renter's visits: upcoming ones (with the address once confirmed) and past ones.
export default async function VisitsPage() {
  const user = await requireUser("/visits");
  const now = new Date().toISOString();
  const visits = JSON.parse(JSON.stringify(renterVisits(user.id))) as ReturnType<typeof renterVisits>;
  const upcoming = visits.filter((v) => (v.status === "requested" || v.status === "confirmed") && (v.slot_start >= now || v.status === "confirmed"));
  const past = visits.filter((v) => !upcoming.includes(v));

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>My visits</h1>
        {visits.length === 0 ? (
          <div className="card empty">
            <span className="icon-badge" style={{ margin: "0 auto 8px" }}><Calendar size={22} /></span>
            <h3>No visits booked yet</h3>
            <p className="muted">Take the tour first, then book a visit to the homes you like. The owner confirms, and you get the exact address.</p>
            <Link href="/shortlist" className="btn btn-primary">Open my shortlist</Link>
          </div>
        ) : null}
        {upcoming.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Coming up</h2>
            {upcoming.map((v) => <VisitCard key={v.id} visit={v} showListing />)}
            <ScamBanner />
          </section>
        ) : null}
        {past.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Earlier</h2>
            {past.map((v) => <VisitCard key={v.id} visit={v} showListing />)}
          </section>
        ) : null}
      </div>
    </div>
  );
}
