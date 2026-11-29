import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { db, nowIso } from "@/lib/db";
import { checkPlan } from "@/lib/floorPlan";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { getOwnListing } from "@/lib/ownerListings";

type Ctx = { params: Promise<{ id: string }> };

async function ownListingId(ctx: Ctx, userId: number) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  return getOwnListing(id, userId).id;
}

// GET /api/owner/listings/:id/floor-plan — the listing's owner. The saved sketch, or null.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = await ownListingId(ctx, user.id);
  const row = db().prepare("SELECT data_json, updated_at FROM floor_plans WHERE listing_id = ?").get(id) as { data_json: string; updated_at: string } | undefined;
  return NextResponse.json({ plan: row ? JSON.parse(row.data_json) : null, updatedAt: row?.updated_at ?? null });
});

// PUT /api/owner/listings/:id/floor-plan — the listing's owner. Saves the sketch { plan }.
// Rooms may be linked to rooms of the home's tours.
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = await ownListingId(ctx, user.id);
  const body = await readJson(req);
  const sceneIds = new Set(
    (db().prepare("SELECT s.id FROM scenes s JOIN tours t ON t.id = s.tour_id WHERE t.listing_id = ?").all(id) as { id: number }[]).map((s) => s.id),
  );
  const result = checkPlan(body?.plan, sceneIds);
  if ("error" in result) return jsonError(result.error, 400);
  db()
    .prepare(
      `INSERT INTO floor_plans (listing_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (listing_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at, reviewed_at = NULL, reviewed_by = NULL`,
    )
    .run(id, JSON.stringify(result.plan), nowIso());
  return NextResponse.json({ ok: true, plan: result.plan });
});
