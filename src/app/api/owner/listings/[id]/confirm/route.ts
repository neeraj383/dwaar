import { NextResponse } from "next/server";
import { apiUser, jsonError, route } from "@/lib/http";
import { confirmStillAvailable } from "@/lib/staleCheck";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/confirm — the owner. Answers "Still available?" with yes (resets the 7-day check).
export const POST = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home?", 400);
  confirmStillAvailable(user, id);
  return NextResponse.json({ ok: true });
});
