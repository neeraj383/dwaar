import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { inbox } from "@/lib/chat";
import { bhkLabel } from "@/lib/listing";
import { dateTimeIN } from "@/lib/time";
import { ownerVisits, type VisitCardData } from "@/lib/visits";
import { VisitCard } from "@/components/VisitCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leads" };

// The owner's leads inbox: who asked what, visit requests to answer, visits coming up, and visits to mark.
export default async function LeadsPage() {
  const user = await requireUser("/owner/leads");
  const now = new Date().toISOString();
  const visits = JSON.parse(JSON.stringify(ownerVisits(user.id))) as VisitCardData[];
  const reply = visits.filter((v) => v.status === "requested" && v.awaiting === "owner" && v.slot_start > now);
  const toMark = visits.filter((v) => v.status === "confirmed" && v.slot_start <= now);
  const upcoming = visits.filter((v) => !reply.includes(v) && !toMark.includes(v) && (v.status === "confirmed" || v.status === "requested") && v.slot_start > now);
  const past = visits.filter((v) => !reply.includes(v) && !toMark.includes(v) && !upcoming.includes(v)).slice(0, 30);
  const chats = inbox(user.id, { role: "owner" });

  // Enquiries grouped by home, so an owner with several homes sees who asked about which.
  const byHome = new Map<number, typeof chats>();
  for (const c of chats) byHome.set(c.listing_id, [...(byHome.get(c.listing_id) ?? []), c]);

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <Link href="/owner" className="small">← My homes</Link>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Leads</h1>
        <p className="muted" style={{ margin: 0 }}>Renters who asked about your homes. Their phone numbers stay private until you confirm a visit.</p>

        <section className="stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Needs your reply {reply.length ? <span className="badge">{reply.length}</span> : null}</h2>
          {reply.length ? reply.map((v) => <VisitCard key={v.id} visit={v} showListing />) : <p className="muted small" style={{ margin: 0 }}>You&apos;re all caught up.</p>}
        </section>

        {toMark.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Did these visits happen?</h2>
            {toMark.map((v) => <VisitCard key={v.id} visit={v} showListing />)}
          </section>
        ) : null}

        {upcoming.length ? (
          <section className="stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Coming up</h2>
            {upcoming.map((v) => <VisitCard key={v.id} visit={v} showListing />)}
          </section>
        ) : null}

        <section className="stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>All enquiries</h2>
          {byHome.size ? (
            [...byHome].map(([listingId, list]) => (
              <div key={listingId} className="stack" style={{ gap: 6 }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <b className="small">{list[0].listing_title || bhkLabel(list[0].bhk)}{list[0].locality_name ? ` · ${list[0].locality_name}` : ""}</b>
                  <Link href={`/owner/listings/${listingId}`} className="small">Manage</Link>
                </div>
                <ul className="inbox-list card">
                  {list.map((c) => (
                    <li key={c.id}>
                      <Link href={`/inbox/${c.id}`} className={c.unread ? "unread" : ""}>
                        <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
                          <b>{c.other_name}</b>
                          <span className="tiny muted">{c.last_message_at ? dateTimeIN(c.last_message_at) : ""}</span>
                        </div>
                        <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", gap: 8 }}>
                          <span className="small inbox-last">{c.last_mine ? "You: " : ""}{c.last_body ?? ""}</span>
                          {c.unread ? <span className="badge">{c.unread}</span> : null}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="muted small" style={{ margin: 0 }}>No enquiries yet. Homes with a verified tour and visit times get more serious enquiries.</p>
          )}
        </section>

        {past.length ? (
          <details className="card card-pad">
            <summary style={{ fontWeight: 600, cursor: "pointer", minHeight: 32 }}>Earlier visits ({past.length})</summary>
            <div className="stack" style={{ marginTop: 10 }}>
              {past.map((v) => <VisitCard key={v.id} visit={v} showListing />)}
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}
