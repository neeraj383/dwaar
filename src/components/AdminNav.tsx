import Link from "next/link";
import { can, type AdminRole, type Permission } from "@/lib/adminRoles";
import { db } from "@/lib/db";

type Tab = "home" | "review" | "reports" | "import" | "accounts" | "audit" | "system";

const count = (sql: string) => (db().prepare(sql).get() as { n: number }).n;

// Tabs across the admin pages. Each tab shows only for roles allowed to use it, with waiting counts.
export function AdminNav({ current, role }: { current: Tab; role: AdminRole | null }) {
  const waiting = count("SELECT COUNT(*) n FROM listings WHERE status = 'pending_review' OR (status IN ('live','paused') AND reviewed_at IS NULL)");
  const open = count("SELECT COUNT(DISTINCT listing_id) n FROM reports WHERE status = 'open'") + count("SELECT COUNT(*) n FROM listings WHERE under_review = 1 AND id NOT IN (SELECT listing_id FROM reports WHERE status = 'open' AND listing_id IS NOT NULL)");
  const tabs: { key: Tab; href: string; label: string; need: Permission | Permission[] }[] = [
    { key: "home", href: "/admin", label: "Overview", need: "review" },
    { key: "review", href: "/admin/listings", label: `Listings${waiting ? ` (${waiting} to review)` : ""}`, need: "review" },
    { key: "reports", href: "/admin/reports", label: `Reports${open ? ` (${open})` : ""}`, need: "moderate" },
    { key: "import", href: "/admin/import", label: "Import homes", need: "import" },
    { key: "accounts", href: "/admin/users", label: "Accounts", need: ["block_users", "roles"] },
    { key: "audit", href: "/admin/audit", label: "Audit trail", need: "audit" },
    { key: "system", href: "/admin/system", label: "System health", need: "jobs" },
  ];
  const allowed = (need: Permission | Permission[]) => (Array.isArray(need) ? need.some((p) => can(role, p)) : can(role, need));
  return (
    <nav className="locality-chips" aria-label="Admin">
      {tabs.filter((t) => allowed(t.need)).map((t) => (
        <Link key={t.key} href={t.href} aria-current={current === t.key ? "page" : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}
