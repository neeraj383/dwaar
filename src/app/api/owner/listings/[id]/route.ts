import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { missingForSubmit } from "@/lib/listingInput";
import { getOwnListing, updateOwnListing } from "@/lib/ownerListings";

type Ctx = { params: Promise<{ id: string }> };

async function listingId(ctx: Ctx): Promise<number> {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  return id;
}

// GET /api/owner/listings/:id — the owner of this listing. Full details, including the exact address.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const l = getOwnListing(await listingId(ctx), user.id);
  return NextResponse.json({ listing: l, missing: missingForSubmit(l) });
});

// PATCH /api/owner/listings/:id — the owner of this listing. Saves some fields (used by autosave).
export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the changes as JSON.", 400);
  const l = updateOwnListing(await listingId(ctx), user, body);
  return NextResponse.json({ ok: true, listing: l, missing: missingForSubmit(l) });
});
