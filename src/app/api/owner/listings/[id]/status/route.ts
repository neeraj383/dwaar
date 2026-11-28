import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { LISTING_STATUS, type ListingStatus } from "@/lib/listing";
import { changeListingStatus } from "@/lib/listingStatus";
import { runListingRules } from "@/lib/listingRules";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/status — the owner of this listing. Submit, pause, resume, mark rented, relist.
// "Still available?" is answered with POST /api/owner/listings/:id/confirm.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  const body = await readJson(req);
  const to = body?.to;
  if (typeof to !== "string" || !(to in LISTING_STATUS)) return jsonError("Choose what to do with this listing.", 400);
  const status = changeListingStatus(id, to as ListingStatus, { userId: user.id, kind: "owner" }, {
    availableFrom: typeof body?.availableFrom === "string" ? body.availableFrom : undefined,
  });
  // Submitted for review: run the fake-listing rules so our team sees any flags in the review queue.
  if (status === "pending_review") runListingRules(id, "submit");
  return NextResponse.json({ ok: true, status });
});
