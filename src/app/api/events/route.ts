import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { jsonError, readJson, route } from "@/lib/http";
import { recordEvent, type EventKind } from "@/lib/insights";

const KINDS: EventKind[] = ["view", "tour_open", "tour_time"];

// POST /api/events — anyone (sent by our pages). Counts a listing view, a tour open or time spent in a tour,
// for the owner's insights: { listingId, kind, vid (random browser id), seconds? }.
export const POST = route(async (req) => {
  const body = await readJson(req);
  const listingId = Number(body?.listingId);
  const kind = body?.kind as EventKind;
  if (!Number.isInteger(listingId) || listingId < 1 || !KINDS.includes(kind)) return jsonError("Unknown event.", 400);
  const user = await getCurrentUser();
  const vid = typeof body?.vid === "string" && /^[a-z0-9-]{16,40}$/i.test(body.vid) ? body.vid : null;
  if (!user && !vid) return jsonError("Missing browser id.", 400);
  const counted = recordEvent({
    listingId, kind, viewerKey: user ? `u:${user.id}` : `v:${vid}`,
    seconds: Number(body?.seconds) || 0, userId: user?.id, isAdmin: !!user?.admin_role,
  });
  return NextResponse.json({ ok: true, counted });
});
