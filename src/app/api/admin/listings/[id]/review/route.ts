import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { db, nowIso } from "@/lib/db";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { changeListingStatus } from "@/lib/listingStatus";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/listings/:id/review — any admin. { action: "approve" | "reject", note? }.
// Part 33 (live at once, reviewed after): "approve" on a live or paused home marks it reviewed; on a home still
// waiting in review (from before) it puts it live. "reject" sends a waiting, live or paused home back to its owner
// with a note: it's hidden from renters until the owner fixes it and publishes again.
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that listing.", 404);
  const body = await readJson(req);
  const action = body?.action;
  if (action !== "approve" && action !== "reject") return jsonError("Choose approve or send back.", 400);
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : undefined;
  const l = db().prepare("SELECT status FROM listings WHERE id = ?").get(id) as { status: string } | undefined;
  if (!l) throw new AuthError("We couldn't find that listing.", 404);
  if (action === "approve" && (l.status === "live" || l.status === "paused")) {
    db().prepare("UPDATE listings SET reviewed_at = ?, reviewed_by = ? WHERE id = ?").run(nowIso(), admin.id, id);
    audit(admin.id, "mark_reviewed", { type: "listing", id }, null);
    return NextResponse.json({ ok: true, status: l.status, reviewed: true });
  }
  if (action === "approve" && l.status === "rejected") throw new AuthError("This home was sent back. The owner needs to make the changes and publish it again.", 409);
  const status = changeListingStatus(id, action === "approve" ? "live" : "rejected", { userId: admin.id, kind: "admin" }, { note });
  audit(admin.id, action === "approve" ? "approve_listing" : "send_back_listing", { type: "listing", id }, note ?? null);
  return NextResponse.json({ ok: true, status });
});
