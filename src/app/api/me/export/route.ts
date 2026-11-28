import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiUser, route } from "@/lib/http";

// GET /api/me/export — logged-in users. Downloads everything we hold about you as JSON (DPDP right to access).
export const GET = route(async () => {
  const u = await apiUser();
  const conn = db();
  const data = {
    exported_at: new Date().toISOString(),
    profile: conn.prepare("SELECT id, phone, name, language, role, consent_at, created_at, last_login_at, whatsapp_opt_in, search_prefs FROM users WHERE id = ?").get(u.id),
    about_you: (() => { const r = conn.prepare("SELECT about_json, about_at FROM users WHERE id = ?").get(u.id) as { about_json: string | null; about_at: string | null }; return { answers: r.about_json ? JSON.parse(r.about_json) : null, saved_at: r.about_at }; })(),
    saved_searches: conn.prepare("SELECT label, query, alert, created_at, last_alert_at FROM saved_searches WHERE user_id = ?").all(u.id),
    stays: conn.prepare("SELECT * FROM stay_bookings WHERE guest_id = ?").all(u.id),
    listings: conn.prepare("SELECT * FROM listings WHERE owner_id = ?").all(u.id),
    saved_listings: conn.prepare("SELECT * FROM saved_listings WHERE user_id = ?").all(u.id),
    visits: conn.prepare("SELECT * FROM visits WHERE renter_id = ?").all(u.id),
    messages: conn.prepare("SELECT * FROM messages WHERE sender_id = ?").all(u.id),
    notifications: conn.prepare("SELECT kind, title, body, link, send_at, sent_at, whatsapp_at, read_at FROM notifications WHERE user_id = ?").all(u.id),
    reports: conn.prepare("SELECT * FROM reports WHERE reporter_id = ?").all(u.id),
    sessions: conn.prepare("SELECT created_at, expires_at, user_agent FROM sessions WHERE user_id = ?").all(u.id),
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="my-data-${u.id}.json"`,
    },
  });
});
