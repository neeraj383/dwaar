import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiUser, jsonError, readJson, route } from "@/lib/http";

const LANGUAGES = ["en", "hi", "kn", "ta", "te", "mr"];

// GET /api/me — logged-in users. Returns your own profile.
export const GET = route(async () => {
  const u = await apiUser();
  return NextResponse.json({
    user: { id: u.id, phone: u.phone, name: u.name, language: u.language, role: u.role, admin_role: u.admin_role },
  });
});

// PATCH /api/me — logged-in users. Changes your name, language, whether you are renting out a home, and WhatsApp reminders ({ whatsapp: true/false }).
export const PATCH = route(async (req) => {
  const u = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the changes as JSON.", 400);

  const name = body.name === undefined ? u.name : String(body.name).trim().replace(/\s+/g, " ");
  if (!name || name.length < 2 || name.length > 60) {
    return jsonError("Name should be 2 to 60 characters.", 400);
  }
  const language = body.language === undefined ? u.language : String(body.language);
  if (!LANGUAGES.includes(language)) return jsonError("Pick a language from the list.", 400);
  const role = body.role === undefined ? u.role : body.role;
  if (role !== "renter" && role !== "owner") return jsonError("Choose renter or owner.", 400);

  if (body.whatsapp !== undefined && typeof body.whatsapp !== "boolean") return jsonError("WhatsApp reminders should be on or off.", 400);

  db().prepare("UPDATE users SET name = ?, language = ?, role = ? WHERE id = ?").run(name, language, role, u.id);
  if (typeof body.whatsapp === "boolean") db().prepare("UPDATE users SET whatsapp_opt_in = ? WHERE id = ?").run(body.whatsapp ? 1 : 0, u.id);
  return NextResponse.json({ ok: true, user: { name, language, role } });
});
