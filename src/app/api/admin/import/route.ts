import { NextResponse } from "next/server";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { audit } from "@/lib/audit";
import { checkImport, runImport } from "@/lib/importListings";

// POST /api/admin/import — operations staff and super-admins.
// { csv, dryRun: true } checks every row and saves nothing.
// { csv, dryRun: false, permission: true } saves the valid rows as drafts for their owners.
export const POST = route(async (req) => {
  const admin = await apiAdmin("import");
  const body = await readJson(req);
  const csv = typeof body?.csv === "string" ? body.csv : "";
  if (!csv.trim()) return jsonError("Choose a CSV file, or paste the rows.", 400);
  if (csv.length > 2_000_000) return jsonError("That file is too big. Split it into files under 2 MB.", 400);
  const filename = typeof body?.filename === "string" ? body.filename : null;

  if (body?.dryRun !== false) return NextResponse.json(checkImport(csv));
  const result = runImport(admin, csv, filename, body?.permission === true);
  audit(admin.id, "import", { type: "import", id: Number(result.batch) || null }, `${result.imported} homes from ${filename || "pasted CSV"}`);
  return NextResponse.json({ ok: true, ...result });
});
