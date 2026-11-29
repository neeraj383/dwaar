import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEALS, LISTING_STATUS, bhkLabel, type ListingStatus } from "@/lib/listing";
import { rupees, rupeesShort } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";
import { RULE_LABEL, ruleFlags } from "@/lib/reports";
import { ReviewButtons } from "./ReviewButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Listings" };

type Row = {
  id: number; title: string; status: ListingStatus; deal: keyof typeof DEALS; bhk: number; rent: number; maintenance: number;
  sale_price: number | null; price_night: number | null; under_review: number; reviewed_at: string | null; updated_at: string;
  published_at: string | null; source: string; locality_name: string | null; owner_name: string | null; owner_phone: string;
  rooms3d: number; has_plan: number; plan_waiting: number;
};
type Tab = "review" | "flagged" | "all";
const TABS: { key: Tab; label: string }[] = [{ key: "review", label: "To review" }, { key: "flagged", label: "Flagged" }, { key: "all", label: "All homes" }];

const SELECT = `SELECT l.id, l.title, l.status, l.deal, l.bhk, l.rent, l.maintenance, l.sale_price, l.price_night, l.under_review, l.reviewed_at,
  l.updated_at, l.published_at, l.source, loc.name AS locality_name, u.name AS owner_name, u.phone AS owner_phone,
  (SELECT COUNT(*) FROM scene_3d d JOIN scenes s ON s.id = d.scene_id JOIN tours t ON t.id = s.tour_id WHERE t.listing_id = l.id AND d.splat_key IS NOT NULL) AS rooms3d,
  EXISTS (SELECT 1 FROM floor_plans fp WHERE fp.listing_id = l.id) AS has_plan,
  EXISTS (SELECT 1 FROM floor_plans fp WHERE fp.listing_id = l.id AND fp.reviewed_at IS NULL) AS plan_waiting
  FROM listings l JOIN users u ON u.id = l.owner_id LEFT JOIN localities loc ON loc.id = l.locality_id`;

function price(l: Row): string {
  if (l.deal === "sale" && l.sale_price) return `${rupeesShort(l.sale_price)} for sale`;
  if (l.deal === "stay" && l.price_night) return `${rupees(l.price_night)} a night`;
  return `${rupees(l.rent + l.maintenance)} a month`;
}

// The team's listings dashboard (Part 33: homes go live at once and are reviewed afterwards).
// To review: live or paused homes nobody has checked yet, plus any still waiting from before. Flagged: open
// automatic-check or people's reports, or hidden while reports are checked. All: search and filter every home.
export default async function AdminListings({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; status?: string }> }) {
  const user = await requireAdmin("/admin/listings");
  const sp = await searchParams;
  const tab: Tab = sp.tab === "flagged" || sp.tab === "all" ? sp.tab : "review";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const status = sp.status && sp.status in LISTING_STATUS ? sp.status : "";
  const conn = db();
  const counts = {
    review: (conn.prepare("SELECT COUNT(*) n FROM listings l WHERE l.status = 'pending_review' OR (l.status IN ('live','paused') AND (l.reviewed_at IS NULL OR EXISTS (SELECT 1 FROM floor_plans fp WHERE fp.listing_id = l.id AND fp.reviewed_at IS NULL)))").get() as { n: number }).n,
    flagged: (conn.prepare("SELECT COUNT(*) n FROM listings l WHERE l.under_review = 1 OR EXISTS (SELECT 1 FROM reports r WHERE r.listing_id = l.id AND r.status = 'open')").get() as { n: number }).n,
    all: (conn.prepare("SELECT COUNT(*) n FROM listings WHERE status != 'draft'").get() as { n: number }).n,
  };
  let rows: Row[];
  if (tab === "review") {
    rows = conn.prepare(`${SELECT} WHERE l.status = 'pending_review' OR (l.status IN ('live','paused') AND (l.reviewed_at IS NULL OR EXISTS (SELECT 1 FROM floor_plans fp WHERE fp.listing_id = l.id AND fp.reviewed_at IS NULL))) ORDER BY COALESCE(l.published_at, l.updated_at) ASC LIMIT 200`).all() as Row[];
  } else if (tab === "flagged") {
    rows = conn.prepare(`${SELECT} WHERE l.under_review = 1 OR EXISTS (SELECT 1 FROM reports r WHERE r.listing_id = l.id AND r.status = 'open') ORDER BY l.under_review DESC, l.updated_at DESC LIMIT 200`).all() as Row[];
  } else {
    const where = ["1 = 1"]; const args: (string | number)[] = [];
    if (status) { where.push("l.status = ?"); args.push(status); } else where.push("l.status != 'draft'");
    if (q) {
      if (/^#?\d+$/.test(q)) { where.push("l.id = ?"); args.push(Number(q.replace("#", ""))); }
      else { where.push("(l.title LIKE ? OR loc.name LIKE ? OR u.name LIKE ?)"); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    }
    rows = conn.prepare(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY l.updated_at DESC LIMIT 200`).all(...args) as Row[];
  }
  const flags = ruleFlags(rows.map((r) => r.id));

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Listings</h1>
      <AdminNav current="review" role={user.admin_role} />
      <p className="small muted" style={{ margin: 0 }}>New homes go live as soon as their owner publishes them. Check each one here: mark it reviewed, edit it, or send it back with a note.</p>
      <nav className="deal-tabs" aria-label="Which homes">
        {TABS.map((t) => <Link key={t.key} href={`/admin/listings?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}>{t.label} ({counts[t.key]})</Link>)}
      </nav>
      {tab === "all" ? (
        <form className="row" action="/admin/listings" role="search">
          <input type="hidden" name="tab" value="all" />
          <label className="sr-only" htmlFor="aq">Search homes</label>
          <input id="aq" className="input" name="q" defaultValue={q} placeholder="Title, area, owner or #number" style={{ flex: 1, minWidth: 180 }} />
          <label className="sr-only" htmlFor="as">Status</label>
          <select id="as" className="select" name="status" defaultValue={status} style={{ width: "auto" }}>
            <option value="">Any status (not drafts)</option>
            {Object.entries(LISTING_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn btn-primary btn-sm" type="submit">Search</button>
        </form>
      ) : null}

      {!rows.length ? (
        <div className="card empty">
          <h3>{tab === "review" ? "All caught up" : tab === "flagged" ? "Nothing flagged" : "No homes found"}</h3>
          <p className="muted">{tab === "review" ? "Every live home has been looked over." : tab === "flagged" ? "No open reports or automatic flags." : "Try other words or another status."}</p>
        </div>
      ) : rows.map((l) => (
        <article key={l.id} className="card card-pad stack admin-home">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: "1.1rem", margin: 0 }}><Link href={`/admin/listings/${l.id}`}>{l.title || "Untitled home"}</Link></h2>
              <p className="muted small" style={{ margin: 0 }}>
                #{l.id} · {DEALS[l.deal] ?? "Rent"} · {bhkLabel(l.bhk)} · {l.locality_name ?? "No area"} · {price(l)} · {l.owner_name ?? "No name"} ({maskPhone(l.owner_phone)})
              </p>
              <p className="tiny muted" style={{ margin: 0 }}>{l.published_at ? `Live since ${dateTimeIN(l.published_at)}` : `Updated ${dateTimeIN(l.updated_at)}`}{l.reviewed_at ? ` · reviewed ${dateTimeIN(l.reviewed_at)}` : ""}</p>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={`chip ${l.status === "live" ? "chip-brand" : l.status === "rejected" ? "chip-danger" : ""}`}>{LISTING_STATUS[l.status]}</span>
              {l.under_review ? <span className="chip chip-danger">Hidden: reports</span> : null}
              {(l.status === "live" || l.status === "paused") && !l.reviewed_at ? <span className="chip chip-warn">Not reviewed</span> : null}
              {l.rooms3d ? <span className="chip chip-brand">3D · {l.rooms3d} room{l.rooms3d === 1 ? "" : "s"}</span> : null}
              {l.has_plan ? <span className={`chip ${l.plan_waiting ? "chip-warn" : ""}`}>{l.plan_waiting ? "Floor plan to approve" : "Floor plan approved"}</span> : null}
            </div>
          </div>
          {flags.get(l.id)?.length ? (
            <p className="small" style={{ margin: 0, color: "var(--warn-ink)" }}>Flagged: {flags.get(l.id)!.map((f) => RULE_LABEL[f.rule] ?? f.rule).join(" · ")}</p>
          ) : null}
          <div className="row" style={{ gap: 8 }}>
            <Link href={`/admin/listings/${l.id}`} className="btn btn-secondary btn-sm">Review and edit</Link>
            <Link href={`/admin/listings/${l.id}#look`} className="btn btn-ghost btn-sm">{l.rooms3d ? "Open in 3D" : "Floor plan"}</Link>
            {l.status === "live" && !l.under_review ? <Link href={`/listing/${l.id}`} className="btn btn-ghost btn-sm">Open public page</Link> : null}
          </div>
          {tab === "review" ? <ReviewButtons id={l.id} status={l.status} reviewed={!!l.reviewed_at} /> : null}
        </article>
      ))}
    </div>
  );
}
