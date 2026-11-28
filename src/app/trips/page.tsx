import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { guestStays, type StayCard } from "@/lib/stays";
import { StayTripCard } from "@/components/StayTripCard";
import { ScamBanner } from "@/components/ScamBanner";
import { Calendar } from "@/components/Icons";

export const dynamic = "force-dynamic";
export const metadata = { title: "My trips" };

// A guest's short stays (Part 30): requests waiting for the host, confirmed stays (with the address), and past ones.
export default async function TripsPage() {
  const user = await requireUser("/trips");
  const stays = JSON.parse(JSON.stringify(guestStays(user.id))) as StayCard[];
  const coming = stays.filter((s) => s.status === "requested" || s.status === "confirmed");
  const past = stays.filter((s) => !coming.includes(s));

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>My trips</h1>
        {stays.length === 0 ? (
          <div className="card empty">
            <span className="icon-badge" style={{ margin: "0 auto 8px" }}><Calendar size={22} /></span>
            <h3>No stays booked yet</h3>
            <p className="muted">Stay by the hour, night or month, in a city or near a temple, gurudwara, church or dargah. The host confirms and you pay at the home.</p>
            <Link href="/rent?deal=stay" className="btn btn-primary">Find a stay</Link>
          </div>
        ) : null}
        {coming.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Coming up</h2>
            {coming.map((s) => <StayTripCard key={s.id} stay={s} role="guest" />)}
            <ScamBanner />
          </section>
        ) : null}
        {past.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Earlier</h2>
            {past.map((s) => <StayTripCard key={s.id} stay={s} role="guest" />)}
          </section>
        ) : null}
      </div>
    </div>
  );
}
