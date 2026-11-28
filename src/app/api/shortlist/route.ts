import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { saveListing, savedIds } from "@/lib/shortlist";

// GET /api/shortlist — logged-in users. The ids of the homes you saved.
export const GET = route(async () => {
  const user = await apiUser();
  return NextResponse.json({ ids: [...savedIds(user.id)] });
});

// POST /api/shortlist — logged-in users. { listingId } saves a live home to your shortlist.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  const id = Number(body?.listingId);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which home should be saved?", 400);
  saveListing(user.id, id);
  return NextResponse.json({ ok: true, saved: true });
});
