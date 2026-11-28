import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { jsonError, route } from "@/lib/http";
import { isLocale } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n/server";
import { safeNext } from "@/lib/safeNext";

const YEAR = 365 * 24 * 3600;

// Where to go back to: the page the switch was on (same site only), else the home page.
function backTo(req: Request, next: unknown): string {
  if (typeof next === "string" && next) return safeNext(next, "/");
  const ref = req.headers.get("referer");
  if (!ref) return "/";
  try {
    const u = new URL(ref);
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    return u.host === host ? safeNext(u.pathname + u.search, "/") : "/";
  } catch {
    return "/";
  }
}

// POST /api/lang — anyone (Part 32). Sets the language: the plain form in the footer and on the account page
// (lang=hi, optional next=/path; answers 303 back to the page), or JSON { lang } (answers { ok, lang }).
// Logged-in people also get it saved on their account, so it follows them to other devices.
export const POST = route(async (req) => {
  const isForm = (req.headers.get("content-type") ?? "").includes("form");
  let lang: unknown, next: unknown;
  if (isForm) {
    const f = await req.formData().catch(() => null);
    lang = f?.get("lang");
    next = f?.get("next");
  } else {
    const text = await req.text().catch(() => "");
    try { ({ lang, next } = JSON.parse(text || "{}")); } catch { return jsonError("Send the language as JSON or a form.", 400); }
  }
  if (!isLocale(lang)) return jsonError("Pick a language from the list.", 400);
  const user = await getCurrentUser();
  if (user) db().prepare("UPDATE users SET language = ? WHERE id = ?").run(lang, user.id);
  const res = isForm ? new NextResponse(null, { status: 303, headers: { location: backTo(req, next) } }) : NextResponse.json({ ok: true, lang });
  res.cookies.set(LANG_COOKIE, lang, { maxAge: YEAR, sameSite: "lax", path: "/", httpOnly: false, secure: process.env.NODE_ENV === "production" });
  return res;
});
