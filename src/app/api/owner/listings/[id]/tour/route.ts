import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { editTour, latestTourForOwner } from "@/lib/tours";

type Ctx = { params: Promise<{ id: string }> };

async function listingId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  return id;
}

// GET /api/owner/listings/:id/tour — the listing's owner. The newest tour (any status) for review.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  return NextResponse.json({ tour: latestTourForOwner(user, await listingId(ctx)) });
});

// PATCH /api/owner/listings/:id/tour — the listing's owner. One review edit:
// { action: "rename", sceneId, name } | { action: "move", sceneId, dir } | { action: "hide", sceneId }
// { action: "link", sceneId, targetId, yaw } | { action: "unlink", linkId } | { action: "cover", sceneId, seq }
export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the change as JSON.", 400);
  return NextResponse.json({ tour: editTour(user, await listingId(ctx), body) });
});
