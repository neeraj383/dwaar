import { NextResponse } from "next/server";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { clearListing, takeDownListing } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/listings/:id/moderate — moderators and above.
// { action: "clear", note? } the home is fine: show it again and close its reports.
// { action: "take_down", note } send it back to the owner (rejected) with what to fix.
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin("moderate");
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home?", 400);
  const body = await readJson(req);
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";
  if (body?.action === "clear") clearListing(admin, id, note || null);
  else if (body?.action === "take_down") takeDownListing(admin, id, note);
  else return jsonError("Choose clear or take down.", 400);
  return NextResponse.json({ ok: true });
});
