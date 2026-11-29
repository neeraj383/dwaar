import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthError, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEALS, LISTING_STATUS } from "@/lib/listing";
import { missingForSubmit } from "@/lib/listingInput";
import { getAnyListing, type OwnListing } from "@/lib/ownerListings";
import { maskPhone } from "@/lib/phone";
import { dateTimeIN, todayIN } from "@/lib/time";
import { RULE_LABEL, ruleFlags } from "@/lib/reports";
import { AdminNav } from "@/components/AdminNav";
import { ListingForm } from "@/app/owner/listings/[id]/edit/ListingForm";
import { toFormListing } from "@/app/owner/listings/[id]/edit/formData";
import { ReviewButtons } from "../ReviewButtons";
import { ShowcaseToggle } from "./ShowcaseToggle";
import { ApprovePlan } from "./ApprovePlan";
import { ShowcaseRoom } from "@/app/3d/ShowcaseRoom";
import { FloorPlanView } from "@/components/FloorPlan";
import { listing3dRooms } from "@/lib/tours";
import { starterPlan, type FloorPlan } from "@/lib/floorPlan";
import { roomChecklist } from "@/lib/capture/rooms";
import "@/app/3d/showcase.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review a home" };

// One home for our team (Part 33): its status and review, the owner, automatic flags, history, its 3D rooms (with the
// showcase switch), and the same form owners use, saving through the admin route (audited; the owner is told).
export default async function AdminListing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireAdmin(`/admin/listings/${id}`);
  let l: OwnListing;
  try {
    l = getAnyListing(Number(id));
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const conn = db();
  const owner = conn.prepare("SELECT name, phone, created_at, blocked FROM users WHERE id = ?").get(l.owner_id) as { name: string | null; phone: string; created_at: string; blocked: number };
  const ownerHomes = (conn.prepare("SELECT COUNT(*) n FROM listings WHERE owner_id = ?").get(l.owner_id) as { n: number }).n;
  const extra = conn.prepare("SELECT reviewed_at, under_review, review_note, published_at FROM listings WHERE id = ?").get(l.id) as { reviewed_at: string | null; under_review: number; review_note: string | null; published_at: string | null };
  const history = (conn.prepare(`SELECT h.from_status, h.to_status, h.note, h.at, u.name FROM listing_status_history h LEFT JOIN users u ON u.id = h.by_user_id
    WHERE h.listing_id = ? ORDER BY h.id DESC LIMIT 12`).all(l.id) as { from_status: string | null; to_status: string; note: string | null; at: string; name: string | null }[]).map((r) => ({ ...r }));
  const rooms = (conn.prepare(`SELECT d.scene_id, d.status, d.showcase, d.showcase_title, s.room_name FROM scene_3d d JOIN scenes s ON s.id = d.scene_id
    JOIN tours t ON t.id = s.tour_id WHERE t.listing_id = ? ORDER BY d.scene_id`).all(l.id) as { scene_id: number; status: string; showcase: number; showcase_title: string | null; room_name: string }[]).map((r) => ({ ...r }));
  const flags = ruleFlags([l.id]).get(l.id) ?? [];
  const reports = (conn.prepare("SELECT reason, details, created_at FROM reports WHERE listing_id = ? AND status = 'open' AND rule IS NULL ORDER BY id DESC LIMIT 10").all(l.id) as { reason: string; details: string | null; created_at: string }[]).map((r) => ({ ...r }));
  // Part 35: the team's look at the home: its finished 3D rooms, and its floor plan. A plan the owner sketched is shown
  // as it is; otherwise one is drawn from the tour's rooms (or the rooms a home of this size should have), marked approximate.
  const rooms3d = listing3dRooms(l.id);
  const planRow = conn.prepare("SELECT data_json, updated_at, reviewed_at FROM floor_plans WHERE listing_id = ?").get(l.id) as { data_json: string; updated_at: string; reviewed_at: string | null } | undefined;
  const tourRooms = (conn.prepare(`SELECT s.id, s.room_name, s.room_type FROM scenes s JOIN tours t ON t.id = s.tour_id
    WHERE t.listing_id = ? AND s.hidden = 0 AND t.id = (SELECT MAX(id) FROM tours WHERE listing_id = ?) ORDER BY s.sort_order`).all(l.id, l.id) as { id: number; room_name: string; room_type: string | null }[]);
  const plan: FloorPlan = planRow ? JSON.parse(planRow.data_json) as FloorPlan
    : starterPlan(tourRooms.length ? tourRooms.map((r) => ({ sceneId: r.id, name: r.room_name, type: r.room_type ?? "room" }))
      : roomChecklist(l.bhk ?? 1, l.bathrooms ?? 1).map((r, i) => ({ sceneId: -(i + 1), name: r.name, type: r.type })));
  const localities = (conn.prepare("SELECT id, name, lat, lng FROM localities ORDER BY name").all() as { id: number; name: string; lat: number; lng: number }[]).map((r) => ({ ...r }));

  return (
    <div className="wrap page stack">
      <p className="small" style={{ margin: 0 }}><Link href="/admin/listings">← Listings</Link></p>
      <AdminNav current="review" role={user.admin_role} />
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", margin: 0 }}>{l.title || "Untitled home"}</h1>
          <p className="muted small" style={{ margin: 0 }}>#{l.id} · {DEALS[(l.deal ?? "rent") as keyof typeof DEALS]} · {l.locality_name ?? "No area"} · {extra.published_at ? `live since ${dateTimeIN(extra.published_at)}` : "never published"}</p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="chip chip-brand">{LISTING_STATUS[l.status]}</span>
          {extra.under_review ? <span className="chip chip-danger">Hidden: reports</span> : null}
          {extra.reviewed_at ? <span className="chip chip-verified">Reviewed {dateTimeIN(extra.reviewed_at)}</span> : (l.status === "live" || l.status === "paused") ? <span className="chip chip-warn">Not reviewed yet</span> : null}
        </div>
      </div>

      <div className="admin-review-grid">
        <section className="card card-pad stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Review</h2>
          <ReviewButtons id={l.id} status={l.status} reviewed={!!extra.reviewed_at} />
          {l.status === "live" && !extra.under_review ? <Link href={`/listing/${l.id}`} className="small">Open the public page</Link> : null}
          {extra.review_note ? <p className="small" style={{ margin: 0 }}><b>Last note to the owner:</b> {extra.review_note}</p> : null}
          <p className="small" style={{ margin: 0 }}><b>Owner:</b> {owner.name ?? "No name"} · {maskPhone(owner.phone)} · {ownerHomes} home{ownerHomes === 1 ? "" : "s"} · joined {dateTimeIN(owner.created_at)}{owner.blocked ? " · blocked" : ""}</p>
          {flags.length ? (
            <div className="banner banner-warn" style={{ display: "block" }}>
              <b>Automatic checks flagged:</b>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{flags.map((f) => <li key={f.rule}><b>{RULE_LABEL[f.rule] ?? f.rule}.</b> {f.details}</li>)}</ul>
            </div>
          ) : <p className="small muted" style={{ margin: 0 }}>No automatic flags.</p>}
          {reports.length ? (
            <div className="banner banner-warn" style={{ display: "block" }}>
              <b>Reports from people ({reports.length}):</b>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{reports.map((r, i) => <li key={i}>{r.reason}{r.details ? `: ${r.details}` : ""} · {dateTimeIN(r.created_at)}</li>)}</ul>
              <Link href="/admin/reports" className="small">Handle in Reports</Link>
            </div>
          ) : null}
        </section>

        <section className="card card-pad stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>3D rooms</h2>
          {rooms.length ? rooms.map((r) => (
            <div key={r.scene_id} className="stack" style={{ gap: 6 }}>
              <span className="small"><b>{r.room_name}</b> · {r.status === "ready" ? "ready" : r.status}{r.showcase ? " · in the showcase" : ""}</span>
              <ShowcaseToggle sceneId={r.scene_id} on={!!r.showcase} title={r.showcase_title ?? r.room_name} ready={r.status === "ready"} />
            </div>
          )) : <p className="small muted" style={{ margin: 0 }}>No 3D rooms. Rooms shot as 3D walkthroughs show up here once built.</p>}
          <p className="tiny muted" style={{ margin: 0 }}>A room in the showcase is public on <Link href="/3d">/3d</Link>. Only add a room with the owner&apos;s agreement.</p>
        </section>

        <section className="card card-pad stack" id="look" style={{ gridColumn: "1 / -1" }}>
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>See it in 3D and on the floor plan</h2>
          {rooms3d.length ? (
            <div className="s3-grid">{rooms3d.map((r) => <ShowcaseRoom key={r.sceneId} room={r} badge="3D" />)}</div>
          ) : <p className="small muted" style={{ margin: 0 }}>No finished 3D rooms yet. Rooms filmed as 3D walkthroughs appear here once they're built.</p>}
          <h3 style={{ margin: "8px 0 0" }}>Floor plan</h3>
          <p className="small muted" style={{ margin: 0 }}>{planRow ? `Sketched by the owner, saved ${dateTimeIN(planRow.updated_at)}.` : "Not sketched yet: drawn automatically from the room list, so sizes and positions are approximate."}</p>
          {planRow ? <ApprovePlan listingId={l.id} approvedAt={planRow.reviewed_at ? dateTimeIN(planRow.reviewed_at) : null} /> : null}
          <div style={{ maxWidth: 640 }}><FloorPlanView plan={plan} /></div>
        </section>

        <section className="card card-pad stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>History</h2>
          <ul className="timeline">
            {history.map((h, i) => <li key={i}><b>{h.from_status ? `${LISTING_STATUS[h.from_status as keyof typeof LISTING_STATUS] ?? h.from_status} → ` : ""}{LISTING_STATUS[h.to_status as keyof typeof LISTING_STATUS] ?? h.to_status}</b> <span className="small muted">{dateTimeIN(h.at)}{h.name ? ` · ${h.name}` : ""}</span>{h.note ? <div className="small">{h.note}</div> : null}</li>)}
          </ul>
        </section>
      </div>

      <section className="stack">
        <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Edit the listing</h2>
        <p className="small muted" style={{ margin: 0 }}>The same steps owners use. Changes save as you go, are written to the audit trail, and the owner gets an update saying what changed.</p>
        <ListingForm initial={toFormListing(l)} localities={localities} initialMissing={missingForSubmit(l)} today={todayIN()} admin />
      </section>
    </div>
  );
}
