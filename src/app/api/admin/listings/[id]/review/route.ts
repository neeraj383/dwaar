import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { changeListingStatus } from "@/lib/listingStatus";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/listings/:id/review — any admin. Approve a listing in review, or send it back with a note.
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that listing.", 404);
  const body = await readJson(req);
  const action = body?.action;
  if (action !== "approve" && action !== "reject") return jsonError("Choose approve or send back.", 400);
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : undefined;
  const status = changeListingStatus(id, action === "approve" ? "live" : "rejected", { userId: admin.id, kind: "admin" }, { note });
  audit(admin.id, action === "approve" ? "approve_listing" : "send_back_listing", { type: "listing", id }, note ?? null);
  return NextResponse.json({ ok: true, status });
});
