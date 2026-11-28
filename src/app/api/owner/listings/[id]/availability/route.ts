import { NextResponse } from "next/server";
import { getAvailability, setAvailability } from "@/lib/availability";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { slotsFor } from "@/lib/visits";

type Ctx = { params: Promise<{ id: string }> };

async function idOf(ctx: Ctx) {
  return Number((await ctx.params).id);
}

// GET /api/owner/listings/:id/availability — the owner. Your visit times for this home and the slots they make.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home?", 400);
  return NextResponse.json({ ...getAvailability(id, user.id), days: slotsFor(id) });
});

// PUT /api/owner/listings/:id/availability — the owner. Replaces the visit times: { weekly, extra, blocked }.
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home?", 400);
  const body = await readJson(req);
  if (!body) return jsonError("Send the visit times as JSON.", 400);
  setAvailability(id, user.id, body);
  return NextResponse.json({ ok: true, ...getAvailability(id, user.id), days: slotsFor(id) });
});
