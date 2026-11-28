import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { can } from "@/lib/adminRoles";
import { db } from "@/lib/db";
import { HOME_REASONS, PERSON_REASONS, RULE_LABEL, moderationQueue } from "@/lib/reports";
import { LISTING_STATUS, type ListingStatus } from "@/lib/listing";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";
import { AdminAction } from "@/components/AdminAction";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

const TAKE_DOWN_NOTES = [
  "Renters say the home doesn't match the photos. Please shoot a new tour.",
  "Please remove any request for a token or advance payment.",
  "The rent shown looks wrong. Please correct it.",
  "We couldn't confirm this home exists. Please contact us.",
];

const reasonLabel = (r: { source: string; reason: string; rule: string | null; user_id: number | null }) =>
  r.source === "rule" ? RULE_LABEL[r.rule ?? ""] ?? r.reason
    : r.user_id ? PERSON_REASONS[r.reason as keyof typeof PERSON_REASONS] ?? r.reason
      : HOME_REASONS[r.reason as keyof typeof HOME_REASONS] ?? r.reason;

// The moderation queue: hidden homes first, then homes and people with open reports, then failed tour jobs.
export default async function ReportsPage() {
  const user = await requireAdmin("/admin/reports", "moderate");
  const queue = moderationQueue();
  const canBlock = can(user.admin_role, "block_users");
  const canJobs = can(user.admin_role, "jobs");
  const failed = canJobs
    ? (db().prepare(`SELECT j.id, j.error, j.updated_at, t.listing_id, l.title FROM jobs j LEFT JOIN tours t ON t.id = j.tour_id LEFT JOIN listings l ON l.id = t.listing_id WHERE j.status = 'failed' ORDER BY j.id DESC LIMIT 20`)
        .all() as { id: number; error: string | null; updated_at: string; listing_id: number | null; title: string | null }[])
    : [];

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Reports</h1>
      <AdminNav current="reports" role={user.admin_role} />
      <p className="muted small" style={{ margin: 0 }}>
        A home is hidden automatically when 3 different renters report it within 30 days. Automatic checks only flag homes; they never hide them.
      </p>

      {queue.length === 0 ? (
        <div className="card empty"><h3>Nothing to check</h3><p className="muted">No open reports.</p></div>
      ) : null}

      {queue.map((item) => (
        <article key={item.listing_id} className="card card-pad stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <h2 style={{ fontSize: "1.1rem", margin: 0 }}>
                <Link href={`/listing/${item.listing_id}`}>{item.title}</Link> <span className="muted small">#{item.listing_id}</span>
              </h2>
              <p className="small muted" style={{ margin: 0 }}>
                Owner: {item.owner_name ?? "No name"}{item.owner_blocked ? " (blocked)" : ""} · {LISTING_STATUS[item.status as ListingStatus] ?? item.status}
                {item.reporters ? ` · reported by ${item.reporters} ${item.reporters === 1 ? "person" : "people"}` : ""}
              </p>
            </div>
            {item.under_review ? <span className="chip chip-danger">Hidden from renters</span> : null}
          </div>

          <ul className="report-list">
            {item.reports.map((r) => (
              <li key={r.id}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <span className={`chip ${r.source === "rule" ? "chip-warn" : r.user_id ? "chip-brand" : ""}`}>
                      {r.source === "rule" ? "Automatic check" : r.user_id ? `About ${r.user_name ?? "a person"}` : "About the home"}
                    </span>{" "}
                    <b>{reasonLabel(r)}</b>
                    {r.details ? <div className="small">{r.details}</div> : null}
                    <div className="tiny muted">{r.source === "user" ? `From ${r.reporter_name ?? "a renter"} · ` : ""}{dateTimeIN(r.created_at)}</div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <AdminAction url={`/api/admin/reports/${r.id}`} body={{ action: "dismiss" }} label="Dismiss" note={{ required: false, placeholder: "Why it's not a problem (optional)" }} confirmLabel="Dismiss report" />
                    {r.user_id && canBlock && !r.user_blocked ? (
                      <AdminAction url={`/api/admin/users/${r.user_id}`} body={{ action: "block" }} label={`Block ${r.user_name?.split(" ")[0] ?? "account"}`} danger note={{ required: false, placeholder: "Reason (kept in the audit trail)" }} confirmLabel="Block account" />
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {item.status === "live" || item.status === "paused" ? (
            <div className="row">
              <AdminAction url={`/api/admin/listings/${item.listing_id}/moderate`} body={{ action: "clear" }} label={item.under_review ? "It's fine: show it again" : "It's fine: close reports"} primary note={{ required: false, placeholder: "What you checked (optional)" }} confirmLabel="Clear" />
              <AdminAction url={`/api/admin/listings/${item.listing_id}/moderate`} body={{ action: "take_down" }} label="Take down" danger note={{ required: true, placeholder: "Tell the owner what to fix", quick: TAKE_DOWN_NOTES }} confirmLabel="Take down and tell the owner" />
              {canBlock && !item.owner_blocked ? (
                <AdminAction url={`/api/admin/users/${item.owner_id}`} body={{ action: "block" }} label="Block owner" danger note={{ required: false, placeholder: "Reason (kept in the audit trail)" }} confirmLabel="Block owner's account" />
              ) : null}
            </div>
          ) : null}
        </article>
      ))}

      {canJobs ? (
        <section className="card card-pad stack">
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Failed tour jobs</h2>
          {failed.length ? (
            <ul className="report-list">
              {failed.map((j) => (
                <li key={j.id} className="row" style={{ justifyContent: "space-between" }}>
                  <div style={{ minWidth: 0 }}>
                    <b>Job #{j.id}</b>{j.listing_id ? <> for <Link href={`/listing/${j.listing_id}`}>{j.title}</Link></> : null}
                    <div className="tiny muted">{j.error ?? "Unknown error"} · {dateTimeIN(j.updated_at)}</div>
                  </div>
                  <AdminAction url={`/api/admin/jobs/${j.id}/retry`} body={{}} label="Retry" />
                </li>
              ))}
            </ul>
          ) : <p className="small muted" style={{ margin: 0 }}>None.</p>}
        </section>
      ) : null}
    </div>
  );
}
