import { NextResponse } from "next/server";
import { apiUser, readJson, route } from "@/lib/http";
import { cleanPrefs, prefsToSearch } from "@/lib/onboarding";
import { finishWelcome, localitySlugs } from "@/lib/onboardingData";
import { db } from "@/lib/db";
import { todayIN } from "@/lib/time";

// POST /api/me/welcome — logged in. Saves what a new renter is looking for ({ prefs, whatsapp }) or { skip: true },
// marks the welcome done, and answers with the search to open.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (body?.skip === true) {
    finishWelcome(user.id, null);
    return NextResponse.json({ ok: true, url: "/rent" });
  }
  const prefs = cleanPrefs(body?.prefs, localitySlugs());
  if (typeof body?.whatsapp === "boolean") db().prepare("UPDATE users SET whatsapp_opt_in = ? WHERE id = ?").run(body.whatsapp ? 1 : 0, user.id);
  finishWelcome(user.id, prefs);
  return NextResponse.json({ ok: true, prefs, url: prefsToSearch(prefs, todayIN()) });
});
