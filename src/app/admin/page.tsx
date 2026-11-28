import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { maskPhone } from "@/lib/phone";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

const ROLE_LABEL = { moderator: "Moderator", operations: "Operations", super_admin: "Super-admin" } as const;

function count(sql: string): number {
  return (db().prepare(sql).get() as { n: number }).n;
}

// Admin home: the numbers the team checks first. Queues and actions arrive in Part 7.
export default async function AdminHome() {
  const user = await requireAdmin("/admin");

  const tiles = [
    { n: count("SELECT COUNT(*) n FROM listings WHERE status = 'live'"), label: "Live listings" },
    { n: count("SELECT COUNT(*) n FROM listings WHERE status = 'pending_review'"), label: "Waiting for review" },
    { n: count("SELECT COUNT(*) n FROM reports WHERE status = 'open'"), label: "Open reports" },
    { n: count("SELECT COUNT(*) n FROM listings WHERE under_review = 1"), label: "Hidden while checked" },
    { n: count("SELECT COUNT(*) n FROM listings WHERE status = 'live' AND availability_asked_at IS NOT NULL"), label: "Asked “still available?”" },
    { n: count("SELECT COUNT(*) n FROM jobs WHERE status = 'failed'"), label: "Failed tour jobs" },
    { n: count("SELECT COUNT(*) n FROM users"), label: "People signed up" },
  ];
  const recentUsers = db()
    .prepare("SELECT id, phone, name, role, admin_role, created_at FROM users ORDER BY id DESC LIMIT 8")
    .all() as { id: number; phone: string; name: string | null; role: string; admin_role: string | null; created_at: string }[];

  return (
    <div className="wrap page stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Admin</h1>
        <span className="chip chip-brand">{ROLE_LABEL[user.admin_role!]}</span>
      </div>
      <AdminNav current="home" role={user.admin_role} />

      <div className="tile-grid">
        {tiles.map((t) => (
          <div key={t.label} className="card tile">
            <b>{t.n}</b>
            <span>{t.label}</span>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 0 }}>
          <h2 style={{ fontSize: "1.1rem" }}>Newest accounts</h2>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Name</th><th>Phone</th><th>Role</th><th>Joined</th></tr>
            </thead>
            <tbody>
              {recentUsers.map((u) => (
                <tr key={u.id}>
                  <td>{u.name || <span className="muted">No name yet</span>}</td>
                  <td>{maskPhone(u.phone)}</td>
                  <td>{u.admin_role ? `${u.role} · ${u.admin_role}` : u.role}</td>
                  <td>{dateTimeIN(u.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="muted small">
        Reports, automatic fake-listing rules, tour job retries and the audit log arrive in Part 7. Phone numbers are masked here on
        purpose.
      </p>
    </div>
  );
}
