import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AMENITIES, FURNISHING, PROPERTY_TYPES, TENANT_PREFS, bhkLabel, floorLabel, parseJsonList } from "@/lib/listing";
import { depositMonths, rupees } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { availableLabel, dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";
import { RULE_LABEL, ruleFlags } from "@/lib/reports";
import { ReviewButtons } from "./ReviewButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review queue" };

type Row = {
  id: number; title: string; description: string; property_type: keyof typeof PROPERTY_TYPES; bhk: number; bathrooms: number;
  rent: number; deposit: number; maintenance: number; area_sqft: number | null; floor: number | null; total_floors: number | null;
  furnishing: keyof typeof FURNISHING; available_from: string | null; tenant_prefs: string; pets_allowed: number; amenities: string;
  address_line: string | null; lat: number; lng: number; source: string; updated_at: string;
  locality_name: string; owner_name: string | null; owner_phone: string; owner_listings: number;
};

// Admin review queue: homes waiting for approval, oldest first. Admins see the exact address to check it.
export default async function ReviewQueue() {
  const user = await requireAdmin("/admin/listings");

  const rows = db()
    .prepare(
      `SELECT l.*, loc.name AS locality_name, u.name AS owner_name, u.phone AS owner_phone,
         (SELECT COUNT(*) FROM listings x WHERE x.owner_id = l.owner_id) AS owner_listings
       FROM listings l JOIN users u ON u.id = l.owner_id LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE l.status = 'pending_review' ORDER BY l.updated_at ASC`,
    )
    .all() as Row[];
  const flags = ruleFlags(rows.map((r) => r.id));

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Review queue</h1>
      <AdminNav current="review" role={user.admin_role} />
      {!rows.length ? (
        <div className="card empty">
          <h3>All caught up</h3>
          <p className="muted">No homes are waiting for review.</p>
        </div>
      ) : (
        rows.map((l) => (
          <article key={l.id} className="card card-pad stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <h2 style={{ fontSize: "1.15rem", margin: 0 }}>{l.title}</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  #{l.id} · {l.locality_name} · waiting since {dateTimeIN(l.updated_at)}
                </p>
              </div>
              <div className="row">
                {l.source !== "owner" ? <span className="chip chip-brand">{l.source === "paste" ? "From pasted ad" : "Team import"}</span> : null}
                <span className="chip">{l.owner_name ?? "No name"} · {maskPhone(l.owner_phone)} · {l.owner_listings} listing{l.owner_listings === 1 ? "" : "s"}</span>
              </div>
            </div>
            <ul className="summary-list">
              <li><span>Home</span><span>{bhkLabel(l.bhk)} {PROPERTY_TYPES[l.property_type]?.toLowerCase()} · {FURNISHING[l.furnishing]} · {l.bathrooms} bath{l.area_sqft ? ` · ${l.area_sqft} sq ft` : ""}{l.floor !== null ? ` · ${floorLabel(l.floor, l.total_floors)}` : ""}</span></li>
              <li><span>Money</span><span>{rupees(l.rent)} rent + {rupees(l.maintenance)} maint. · deposit {rupees(l.deposit)} ({depositMonths(l.rent, l.deposit)})</span></li>
              <li><span>Move in</span><span>{availableLabel(l.available_from)}</span></li>
              <li><span>Who can rent</span><span>{parseJsonList(l.tenant_prefs).map((p) => TENANT_PREFS[p as keyof typeof TENANT_PREFS]).join(", ")}{l.pets_allowed ? " · pets OK" : ""}</span></li>
              <li><span>Amenities</span><span>{parseJsonList(l.amenities).map((a) => AMENITIES[a as keyof typeof AMENITIES]).join(", ") || "None"}</span></li>
              <li>
                <span>Exact location (private)</span>
                <span>
                  {l.address_line ?? "No address"} ·{" "}
                  <a href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=17/${l.lat}/${l.lng}`} target="_blank" rel="noopener noreferrer">
                    open map
                  </a>
                </span>
              </li>
            </ul>
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>{l.description}</p>
            {flags.get(l.id)?.length ? (
              <div className="banner banner-warn" style={{ display: "block" }}>
                <b>Automatic checks flagged this home:</b>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {flags.get(l.id)!.map((f) => <li key={f.rule}><b>{RULE_LABEL[f.rule] ?? f.rule}.</b> {f.details}</li>)}
                </ul>
              </div>
            ) : null}
            <ReviewButtons id={l.id} />
          </article>
        ))
      )}
    </div>
  );
}
