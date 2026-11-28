import { requireAdmin } from "@/lib/auth";
import { ROLE_LABEL, can, type AdminRole } from "@/lib/adminRoles";
import { db } from "@/lib/db";
import { maskPhone } from "@/lib/phone";
import { dateIN } from "@/lib/time";
import { AdminAction } from "@/components/AdminAction";
import { AdminNav } from "@/components/AdminNav";
import { RoleSelect } from "./RoleSelect";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accounts" };

type Row = {
  id: number; name: string | null; phone: string; role: string; admin_role: AdminRole | null; blocked: number;
  created_at: string; deletion_requested_at: string | null; deleted_at: string | null; homes: number; reported: number;
};

// Accounts: find someone by name or the last digits of their number; block or unblock (operations and up);
// change admin roles (super-admins). Phone numbers are always masked.
export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const user = await requireAdmin("/admin/users", ["block_users", "roles"]);
  const { q = "", filter = "" } = await searchParams;
  const term = q.trim().slice(0, 40);
  const where: string[] = [];
  const args: string[] = [];
  if (term) {
    where.push(/^\d{3,}$/.test(term) ? "u.phone LIKE ?" : "u.name LIKE ? ESCAPE '\\'");
    args.push(/^\d{3,}$/.test(term) ? `%${term}` : `%${term.replace(/[%_\\]/g, "\\$&")}%`);
  }
  if (filter === "blocked") where.push("u.blocked = 1");
  if (filter === "admins") where.push("u.admin_role IS NOT NULL");
  if (filter === "reported") where.push("EXISTS (SELECT 1 FROM reports r WHERE r.user_id = u.id AND r.status = 'open')");
  const rows = db()
    .prepare(
      `SELECT u.id, u.name, u.phone, u.role, u.admin_role, u.blocked, u.created_at, u.deletion_requested_at, u.deleted_at,
         (SELECT COUNT(*) FROM listings l WHERE l.owner_id = u.id) AS homes,
         (SELECT COUNT(*) FROM reports r WHERE r.user_id = u.id AND r.status = 'open') AS reported
       FROM users u ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY u.id DESC LIMIT 100`,
    )
    .all(...args) as Row[];
  const canBlock = can(user.admin_role, "block_users");
  const canRoles = can(user.admin_role, "roles");

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Accounts</h1>
      <AdminNav current="accounts" role={user.admin_role} />
      <form className="row" role="search">
        <input className="input" name="q" aria-label="Search accounts" defaultValue={term} placeholder="Name, or last digits of the number" style={{ flex: "1 1 220px", minWidth: 0 }} />
        <select className="select" name="filter" defaultValue={filter} aria-label="Show" style={{ width: "auto" }}>
          <option value="">Everyone</option>
          <option value="reported">Reported</option>
          <option value="blocked">Blocked</option>
          <option value="admins">Admins</option>
        </select>
        <button className="btn btn-primary">Search</button>
      </form>

      <ul className="account-list card">
        {rows.map((u) => (
          <li key={u.id}>
            <div style={{ minWidth: 0 }}>
              <b>{u.name ?? <span className="muted">No name yet</span>}</b> <span className="muted small">#{u.id}</span>
              <div className="small muted">
                {u.deleted_at ? "Erased" : maskPhone(u.phone)} · {u.role} · joined {dateIN(u.created_at)} · {u.homes} {u.homes === 1 ? "home" : "homes"}
              </div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}>
                {u.admin_role ? <span className="chip chip-brand">{ROLE_LABEL[u.admin_role]}</span> : null}
                {u.blocked ? <span className="chip chip-danger">Blocked</span> : null}
                {u.reported ? <span className="chip chip-warn">{u.reported} open {u.reported === 1 ? "report" : "reports"}</span> : null}
                {u.deletion_requested_at && !u.deleted_at ? <span className="chip">Deleting since {dateIN(u.deletion_requested_at)}</span> : null}
              </div>
            </div>
            {!u.deleted_at && u.id !== user.id ? (
              <div className="row" style={{ gap: 6 }}>
                {canRoles && !u.blocked ? <RoleSelect userId={u.id} role={u.admin_role} /> : null}
                {canBlock && !u.admin_role ? (
                  u.blocked
                    ? <AdminAction url={`/api/admin/users/${u.id}`} body={{ action: "unblock" }} label="Unblock" note={{ required: false, placeholder: "Why (kept in the audit trail)" }} confirmLabel="Unblock account" />
                    : <AdminAction url={`/api/admin/users/${u.id}`} body={{ action: "block" }} label="Block" danger note={{ required: false, placeholder: "Why (kept in the audit trail)" }} confirmLabel="Block account" />
                ) : null}
              </div>
            ) : u.id === user.id ? <span className="small muted">You</span> : null}
          </li>
        ))}
      </ul>
      {!rows.length ? <p className="muted">No accounts match.</p> : null}
    </div>
  );
}
