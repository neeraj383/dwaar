import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { ROLE_LABEL, type AdminRole } from "@/lib/adminRoles";
import { auditLog } from "@/lib/audit";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit trail" };

const ACTION_LABEL: Record<string, string> = {
  approve_listing: "Approved a home", send_back_listing: "Sent a home back", take_down: "Took a home down",
  clear_listing: "Cleared a home", dismiss_report: "Dismissed a report", block_account: "Blocked an account",
  unblock_account: "Unblocked an account", set_admin_role: "Changed an admin role", retry_job: "Retried a tour job",
  import: "Imported homes", auto_hide: "Hid a home (3 reports)", rule_flag: "Flagged a home (automatic check)",
  expire_listing: "Expired a home (no answer)", deletion_requested: "Account deletion requested",
  deletion_cancelled: "Account deletion cancelled", erase_account: "Erased an account",
};

// Every action by our team, and automatic ones, newest first. Super-admins only.
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  const user = await requireAdmin("/admin/audit", "audit");
  const { action } = await searchParams;
  const rows = auditLog({ action: action && action in ACTION_LABEL ? action : undefined });
  const target = (t: string, id: number | null) =>
    id === null ? "" : t === "listing" ? <Link href={`/listing/${id}`}>home #{id}</Link> : `${t} #${id}`;

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Audit trail</h1>
      <AdminNav current="audit" role={user.admin_role} />
      <form className="row">
        <select className="select" name="action" defaultValue={action ?? ""} aria-label="Action" style={{ width: "auto" }}>
          <option value="">All actions</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn btn-ghost">Show</button>
      </form>
      <ul className="account-list card">
        {rows.map((r) => (
          <li key={r.id}>
            <div style={{ minWidth: 0 }}>
              <b>{ACTION_LABEL[r.action] ?? r.action}</b> {target(r.target_type, r.target_id)}
              {r.note ? <div className="small">{r.note}</div> : null}
              <div className="tiny muted">
                {r.admin_name ? `${r.admin_name}${r.admin_role ? ` (${ROLE_LABEL[r.admin_role as AdminRole]})` : ""}` : "Automatic"} · {dateTimeIN(r.at)}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!rows.length ? <p className="muted">Nothing recorded yet.</p> : null}
    </div>
  );
}
