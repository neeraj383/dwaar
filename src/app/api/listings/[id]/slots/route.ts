import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jsonError, route } from "@/lib/http";
import { slotsFor } from "@/lib/visits";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/listings/:id/slots — anyone. The open visit slots of a live home for the next 14 days.
// ?visit=<id> (the renter or owner of that visit) frees that visit's own slot, for changing its time.
export const GET = route<Ctx>(async (req, ctx) => {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home?", 400);
  const l = db().prepare("SELECT status, owner_id, under_review FROM listings WHERE id = ?").get(id) as { status: string; owner_id: number; under_review: number } | undefined;
  const user = await getCurrentUser();
  if (!l || ((l.status !== "live" || l.under_review) && l.owner_id !== user?.id)) return jsonError("This home isn't taking visits right now.", 404);

  let exceptVisit: number | undefined;
  const visit = Number(new URL(req.url).searchParams.get("visit"));
  if (Number.isInteger(visit) && visit > 0 && user) {
    const v = db().prepare("SELECT renter_id FROM visits WHERE id = ? AND listing_id = ?").get(visit, id) as { renter_id: number } | undefined;
    if (v && (v.renter_id === user.id || l.owner_id === user.id)) exceptVisit = visit;
  }
  const hasTimes = !!db().prepare("SELECT 1 FROM availability WHERE listing_id = ? AND kind IN ('weekly','extra') LIMIT 1").get(id);
  return NextResponse.json({ hasTimes, days: slotsFor(id, { exceptVisit }) }, { headers: { "cache-control": "no-store" } });
});
