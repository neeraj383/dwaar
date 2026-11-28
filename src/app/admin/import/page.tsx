import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { IMPORT_COLUMNS } from "@/lib/importListings";
import { dateTimeIN } from "@/lib/time";
import { AdminNav } from "@/components/AdminNav";
import { ImportForm } from "./ImportForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import homes" };

// Bulk import from a spreadsheet, for homes whose owners agreed to be listed.
export default async function ImportPage() {
  const user = await requireAdmin("/admin/import", "import");
  const canImport = user.admin_role === "operations" || user.admin_role === "super_admin";
  const batches = db()
    .prepare(
      `SELECT b.id, b.filename, b.rows_total, b.rows_imported, b.created_at, u.name AS admin_name,
         (SELECT COUNT(*) FROM listings l WHERE l.import_batch_id = b.id AND l.needs_owner_check = 0) AS confirmed
       FROM import_batches b JOIN users u ON u.id = b.admin_id ORDER BY b.id DESC LIMIT 10`,
    )
    .all() as { id: number; filename: string | null; rows_total: number; rows_imported: number; created_at: string; admin_name: string | null; confirmed: number }[];

  return (
    <div className="wrap page stack">
      <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Import homes</h1>
      <AdminNav current="import" role={user.admin_role} />

      <div className="card card-pad stack">
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>How it works</h2>
        <ol className="small" style={{ margin: 0, paddingLeft: 20 }}>
          <li>Only import homes whose <b>owners agreed</b> to be listed (owner interviews, housing societies, community partners). Never copy listings from other websites.</li>
          <li>Each row becomes a <b>draft</b> in the owner&apos;s account. Nothing is shown to renters.</li>
          <li>The owner logs in with their phone number, accepts the terms, checks the details, adds the map pin if missing, and submits.</li>
          <li>Then it comes to the review queue like any other home.</li>
        </ol>
        <p className="small muted" style={{ margin: 0 }}>
          Columns: {IMPORT_COLUMNS.join(", ")}. Required: owner_phone, owner_name, locality, bhk, rent. Lists (tenant_prefs, amenities) are separated with “;”.{" "}
          <a href="/api/admin/import/template">Download the template</a>
        </p>
      </div>

      {canImport ? (
        <ImportForm />
      ) : (
        <div className="banner banner-warn">Only operations or super-admins can import. You can still download the template.</div>
      )}

      {batches.length ? (
        <div className="card">
          <div className="card-pad" style={{ paddingBottom: 0 }}><h2 style={{ fontSize: "1.1rem" }}>Recent imports</h2></div>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>#</th><th>File</th><th>Imported</th><th>Owner checked</th><th>By</th><th>When</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>{b.id}</td>
                    <td>{b.filename ?? "Pasted rows"}</td>
                    <td>{b.rows_imported} of {b.rows_total}</td>
                    <td>{b.confirmed} of {b.rows_imported}</td>
                    <td>{b.admin_name ?? "Admin"}</td>
                    <td>{dateTimeIN(b.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
