import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, readJson, route } from "@/lib/http";
import { reshootRoom } from "@/lib/tours";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/tour/reshoot — the listing's owner. { sceneId }
// Before publishing: sets that room's files aside and reopens the capture so it can be shot again.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  const body = await readJson(req);
  reshootRoom(user, id, body?.sceneId);
  return NextResponse.json({ ok: true, captureUrl: `/owner/listings/${id}/capture` });
});
