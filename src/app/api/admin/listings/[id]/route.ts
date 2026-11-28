import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { missingForSubmit } from "@/lib/listingInput";
import { adminUpdateListing, getAnyListing } from "@/lib/ownerListings";

type Ctx = { params: Promise<{ id: string }> };

async function listingId(ctx: Ctx): Promise<number> {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that listing.", 404);
  return id;
}

// GET /api/admin/listings/:id — any admin (Part 33). The full listing, including the exact address.
export const GET = route<Ctx>(async (_req, ctx) => {
  await apiAdmin();
  const l = getAnyListing(await listingId(ctx));
  return NextResponse.json({ listing: l, missing: missingForSubmit(l) });
});

// PATCH /api/admin/listings/:id — any admin (Part 33). Updates fields with the owners' checks; audited, and the
// owner is told what changed. The same answer as the owners' autosave, so the same form works.
export const PATCH = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin();
  const body = await readJson(req);
  if (!body) return jsonError("Send the changes as JSON.", 400);
  const l = adminUpdateListing(await listingId(ctx), admin, body);
  return NextResponse.json({ ok: true, listing: l, missing: missingForSubmit(l) });
});
