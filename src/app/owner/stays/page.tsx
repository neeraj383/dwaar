import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { hostStays, type StayCard } from "@/lib/stays";
import { StayTripCard } from "@/components/StayTripCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stay requests" };

type HostStay = StayCard & { guest_name: string | null };

// The host's short stays (Part 30): requests to answer, confirmed stays coming up, stays to mark, and past ones.
export default async function OwnerStaysPage() {
  const user = await requireUser("/owner/stays");
  const now = new Date().toISOString();
  const stays = JSON.parse(JSON.stringify(hostStays(user.id))) as HostStay[];
  const reply = stays.filter((s) => s.status === "requested");
  const toMark = stays.filter((s) => s.status === "confirmed" && s.start_at <= now);
  const coming = stays.filter((s) => s.status === "confirmed" && s.start_at > now);
  const past = stays.filter((s) => !reply.includes(s) && !toMark.includes(s) && !coming.includes(s)).slice(0, 30);
  const earned = stays.filter((s) => s.status === "completed").reduce((t, s) => t + s.total, 0);

  const section = (title: string, list: HostStay[], hint?: string) => list.length ? (
    <section className="stack">
      <h2 style={{ fontSize: "1.1rem", margin: 0 }}>{title} <span className="muted">({list.length})</span></h2>
      {hint ? <p className="small muted" style={{ margin: 0 }}>{hint}</p> : null}
      {list.map((s) => <StayTripCard key={s.id} stay={s} role="host" />)}
    </section>
  ) : null;

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <p className="small" style={{ margin: 0 }}><Link href="/owner">← My homes</Link></p>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Stay requests</h1>
        {earned ? <p className="small muted" style={{ margin: 0 }}>Guests have paid you ₹{earned.toLocaleString("en-IN")} at the home for finished stays.</p> : null}
        {stays.length === 0 ? (
          <div className="card empty">
            <h3>No stay requests yet</h3>
            <p className="muted">Host guests by the hour, night or month: open a home&apos;s details and switch on “Also host short stays”, or list a home for short stays only.</p>
            <Link href="/owner" className="btn btn-primary">Open my homes</Link>
          </div>
        ) : null}
        {section("Waiting for your answer", reply, "Confirm or decline before the stay starts; unanswered requests close by themselves.")}
        {section("To mark", toMark, "Did the guest come? Mark the stay done once it ends.")}
        {section("Coming up", coming)}
        {section("Earlier", past)}
      </div>
    </div>
  );
}
