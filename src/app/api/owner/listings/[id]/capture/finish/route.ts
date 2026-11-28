import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { finishCapture } from "@/lib/capture";
import { apiUser, readJson, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/capture/finish — the listing's owner. Every room is shot and uploaded:
// send the tour for processing. Refused (409) with the list of what's left otherwise.
// { skipUnfinished: true } drops extra files that never finished uploading (rooms must still be complete).
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  const body = (await readJson(req)) ?? {};
  return NextResponse.json(finishCapture(user, id, body.skipUnfinished === true));
});
