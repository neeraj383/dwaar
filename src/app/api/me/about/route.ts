import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { aboutOf, clearAbout, saveAbout } from "@/lib/aboutYouData";
import { db } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n/server";

// GET /api/me/about — logged in. Your own about-you answers (Part 31); nobody else can read them.
export const GET = route(async () => {
  const user = await apiUser();
  const { seeker, lister, at } = aboutOf(user.id);
  return NextResponse.json({ seeker, lister, at });
});

// POST /api/me/about — logged in. { side: "seeker" | "lister", answers: {...} } saves one side (every question is
// optional; unknown values are dropped). { clear: true } removes all your answers.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (body?.clear === true) {
    clearAbout(user.id);
    return NextResponse.json({ ok: true, seeker: {}, lister: {} });
  }
  if (body?.side !== "seeker" && body?.side !== "lister") return jsonError("Say which answers these are: seeker or lister.", 400);
  const saved = saveAbout(user.id, body.side, body.answers);
  const res = NextResponse.json({ ok: true, ...saved });
  // Part 32: "Which language do you prefer?" switches the app to it.
  const lang = saved[body.side].lang;
  if (isLocale(lang)) {
    db().prepare("UPDATE users SET language = ? WHERE id = ?").run(lang, user.id);
    res.cookies.set(LANG_COOKIE, lang, { maxAge: 365 * 24 * 3600, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  }
  return res;
});
