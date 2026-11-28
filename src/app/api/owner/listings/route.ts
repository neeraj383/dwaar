import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { createDraft } from "@/lib/ownerListings";
import { LIMITS, hit } from "@/lib/rateLimit";

// POST /api/owner/listings — owners. Starts a new draft listing, optionally pre-filled from a pasted ad.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = (await readJson(req)) ?? {};
  const prefill = body.prefill ?? {};
  if (typeof prefill !== "object" || Array.isArray(prefill)) return jsonError("Pre-filled details should be an object.", 400);
  const source = body.source === "paste" ? "paste" : "owner";
  hit(LIMITS.newListing, user.id);
  const id = createDraft(user, prefill as Record<string, unknown>, source);
  return NextResponse.json({ ok: true, id }, { status: 201 });
});
