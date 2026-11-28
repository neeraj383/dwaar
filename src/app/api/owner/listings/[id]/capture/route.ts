import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { captureStatus, removeRoom, startCapture } from "@/lib/capture";
import { apiUser, readJson, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

async function listingId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  return id;
}

// GET /api/owner/listings/:id/capture — the listing's owner. Rooms, what's uploaded, and what's left.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  return NextResponse.json(captureStatus(user, await listingId(ctx)));
});

// POST /api/owner/listings/:id/capture — the listing's owner. { mode, rooms: [{ name, type }] }
// Starts a capture, or adds rooms to the one in progress.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const body = await readJson(req);
  return NextResponse.json(startCapture(user, await listingId(ctx), body?.mode, body?.rooms));
});

// DELETE /api/owner/listings/:id/capture?sceneId= — the listing's owner. Removes a room from the capture.
export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const sceneId = Number(new URL(req.url).searchParams.get("sceneId"));
  if (!Number.isInteger(sceneId) || sceneId < 1) throw new AuthError("Which room should be removed?", 400);
  return NextResponse.json(removeRoom(user, await listingId(ctx), sceneId));
});
