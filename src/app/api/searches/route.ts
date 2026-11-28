import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { saveSearch, savedSearchesOf } from "@/lib/savedSearches";

// GET /api/searches — logged in. Your saved searches (Part 31).
export const GET = route(async () => {
  const user = await apiUser();
  return NextResponse.json({ searches: savedSearchesOf(user.id) });
});

// POST /api/searches — logged in. { query: the /rent query string, label? } saves it with alerts on (at most 10).
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (typeof body?.query !== "string" || body.query.length > 600) return jsonError("Send the search to save as its query string.", 400);
  const saved = saveSearch(user.id, body.query, typeof body.label === "string" ? body.label : undefined);
  return NextResponse.json({ ok: true, search: saved }, { status: 201 });
});
