import { NextResponse } from "next/server";
import { apiUser, route } from "@/lib/http";
import { latestUpdate } from "@/lib/push";

// GET /api/push/latest — logged in. The service worker asks this when a push wakes it, and shows the answer.
// Pushes themselves carry nothing, so the text never passes through the push service.
export const GET = route(async () => {
  const user = await apiUser();
  return NextResponse.json({ update: latestUpdate(user.id) }, { headers: { "cache-control": "no-store" } });
});
