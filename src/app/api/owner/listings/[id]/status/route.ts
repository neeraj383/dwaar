import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { LISTING_STATUS, type ListingStatus } from "@/lib/listing";
import { changeListingStatus } from "@/lib/listingStatus";
import { runListingRules } from "@/lib/listingRules";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/status — the owner of this listing. Publish (Part 33: straight to live), pause, resume,
// mark rented, relist.
// "Still available?" is answered with POST /api/owner/listings/:id/confirm.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  const body = await readJson(req);
  const to = body?.to;
  if (typeof to !== "string" || !(to in LISTING_STATUS)) return jsonError("Choose what to do with this listing.", 400);
  const before = (db().prepare("SELECT status FROM listings WHERE id = ?").get(id) as { status: string } | undefined)?.status;
  const status = changeListingStatus(id, to as ListingStatus, { userId: user.id, kind: "owner" }, {
    availableFrom: typeof body?.availableFrom === "string" ? body.availableFrom : undefined,
  });
  // Published (or, from before Part 33, sent for review): run the fake-listing rules; flags show on the admin dashboard.
  if (status === "live" && (before === "draft" || before === "rejected")) runListingRules(id, "submit");
  return NextResponse.json({ ok: true, status });
});
