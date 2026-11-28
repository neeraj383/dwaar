import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, readJson, route } from "@/lib/http";
import { setNote, unsaveListing } from "@/lib/shortlist";

type Ctx = { params: Promise<{ listingId: string }> };

async function idOf(ctx: Ctx) {
  const id = Number((await ctx.params).listingId);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("Which home?", 400);
  return id;
}

// DELETE /api/shortlist/:listingId — logged-in users. Removes a home from your shortlist.
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  unsaveListing(user.id, await idOf(ctx));
  return NextResponse.json({ ok: true, saved: false });
});

// PATCH /api/shortlist/:listingId — logged-in users. { note } saves a private note (only you see it).
export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (typeof body?.note !== "string") throw new AuthError("Send the note as text.", 400);
  setNote(user.id, await idOf(ctx), body.note);
  return NextResponse.json({ ok: true });
});
