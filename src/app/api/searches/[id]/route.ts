import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { deleteSearch, updateSearch } from "@/lib/savedSearches";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null; };

// PATCH /api/searches/:id — the person who saved it. { label?, alert? } renames it or turns alerts on or off.
export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!id) return jsonError("Which saved search?", 400);
  const body = await readJson(req);
  if (!body) return jsonError("Send the change as JSON.", 400);
  updateSearch(user.id, id, { label: body.label, alert: body.alert });
  return NextResponse.json({ ok: true });
});

// DELETE /api/searches/:id — the person who saved it.
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!id) return jsonError("Which saved search?", 400);
  deleteSearch(user.id, id);
  return NextResponse.json({ ok: true });
});
