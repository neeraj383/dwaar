import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, readJson, route } from "@/lib/http";
import { retry3d } from "@/lib/threeD/jobs";
import { latestTourForOwner } from "@/lib/tours";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/tour/3d — the listing's owner. { sceneId }
// Builds a 3D walkthrough room's 3D model again (after a failure). Answers with the updated tour.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  const body = await readJson(req);
  retry3d(user, id, body?.sceneId);
  return NextResponse.json({ ok: true, tour: latestTourForOwner(user, id) });
});
