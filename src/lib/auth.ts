import "server-only";
import { can, type Permission } from "./adminRoles";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { db, nowIso, tx } from "./db";
import { toE164 } from "./phone";
import { logError } from "./errorLog";
import { sendOtpSms } from "./sms";

// Phone OTP login and cookie sessions.
// OTP codes and session tokens are never stored as plain text, only as HMAC hashes.

export const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;
const OTP_TTL_MIN = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 30;
const OTP_MAX_PER_HOUR = 5;

export type User = {
  id: number;
  phone: string;
  name: string | null;
  language: string;
  role: "renter" | "owner";
  admin_role: "moderator" | "operations" | "super_admin" | null;
  owner_verified: number;
  consent_at: string | null;
  created_at: string;
};

// A failure with a message that is safe to show, and the HTTP status to send.
export class AuthError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET must be set (16+ chars)");
    return "dev-only-secret-change-me";
  }
  return s;
}

function hmac(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Step 1: make a 6-digit code for a phone number. Returns the code only in dev mode.
export async function requestOtp(tenDigits: string, ip: string | null): Promise<{ devCode?: string; resendInSeconds: number }> {
  const phone = toE164(tenDigits);
  const conn = db();

  const user = conn.prepare("SELECT blocked FROM users WHERE phone = ?").get(phone) as { blocked: number } | undefined;
  if (user?.blocked) throw new AuthError("This number can't log in. Please contact support.", 403);

  const last = conn
    .prepare("SELECT created_at FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1")
    .get(phone) as { created_at: string } | undefined;
  if (last) {
    const waited = (Date.now() - new Date(last.created_at).getTime()) / 1000;
    if (waited < OTP_RESEND_SECONDS) {
      const wait = Math.ceil(OTP_RESEND_SECONDS - waited);
      throw new AuthError(`Please wait ${wait} seconds before asking for a new code.`, 429);
    }
  }

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const recent = conn
    .prepare("SELECT COUNT(*) AS n FROM otp_codes WHERE phone = ? AND created_at > ?")
    .get(phone, hourAgo) as { n: number };
  if (recent.n >= OTP_MAX_PER_HOUR) {
    throw new AuthError("Too many codes for this number. Please try again in an hour.", 429);
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  const row = conn
    .prepare("INSERT INTO otp_codes (phone, code_hash, ip, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .run(phone, hmac(phone + ":" + code), ip, now.toISOString(), new Date(now.getTime() + OTP_TTL_MIN * 60_000).toISOString());

  if (otpMode() === "dev") {
    console.log(`[otp] code for ${phone}: ${code}`);
    return { devCode: code, resendInSeconds: OTP_RESEND_SECONDS };
  }
  // Real SMS through MSG91 (Part 24). If it can't be sent, the code is removed so the person can ask again at once.
  try {
    await sendOtpSms(phone, code);
  } catch (err) {
    conn.prepare("DELETE FROM otp_codes WHERE id = ?").run(row.lastInsertRowid);
    logError("server", "sms", err);
    throw new AuthError("We couldn't send the SMS just now. Please try again in a minute.", 502);
  }
  return { resendInSeconds: OTP_RESEND_SECONDS };
}

export function otpMode(): "dev" | "sms" {
  return process.env.OTP_MODE === "sms" ? "sms" : "dev";
}

type VerifyInput = { tenDigits: string; code: string; consent: boolean; intent: "renter" | "owner" };

// Step 2: check the code. Creates the user on first login, then starts a session.
export function verifyOtp(input: VerifyInput, userAgent: string | null): { user: User; token: string; isNew: boolean } {
  const phone = toE164(input.tenDigits);
  return tx((conn) => {
    const row = conn
      .prepare(
        `SELECT id, code_hash, attempts, expires_at FROM otp_codes
         WHERE phone = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1`,
      )
      .get(phone) as { id: number; code_hash: string; attempts: number; expires_at: string } | undefined;

    if (!row || row.expires_at < nowIso()) {
      throw new AuthError("This code has expired or was already used. Tap “Send a new code”.", 400);
    }
    if (row.attempts >= OTP_MAX_ATTEMPTS) {
      throw new AuthError("Too many wrong tries. Tap “Send a new code”.", 429);
    }
    if (!sameHash(row.code_hash, hmac(phone + ":" + input.code))) {
      conn.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?").run(row.id);
      const left = OTP_MAX_ATTEMPTS - row.attempts - 1;
      // Commit the attempt count even though login fails.
      throw new AuthError(
        left > 0 ? `That code doesn't match. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Tap “Send a new code”.",
        400,
      );
    }
    let user = conn.prepare("SELECT * FROM users WHERE phone = ?").get(phone) as User | undefined;
    const isNew = !user;
    // Check consent before using up the code, so the person can tick the box and try the same code again.
    // Owners added by a team import have an account but have not agreed yet, so they are asked too.
    if ((!user || !user.consent_at) && !input.consent) {
      throw new AuthError("Please accept the Terms and Privacy Notice to continue.", 400);
    }
    conn.prepare("UPDATE otp_codes SET consumed_at = ? WHERE id = ?").run(nowIso(), row.id);

    if (!user) {
      const adminRole = adminPhones().includes(input.tenDigits) ? "super_admin" : null;
      const r = conn
        .prepare(
          `INSERT INTO users (phone, role, admin_role, consent_at, created_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(phone, input.intent, adminRole, nowIso(), nowIso(), nowIso());
      user = conn.prepare("SELECT * FROM users WHERE id = ?").get(Number(r.lastInsertRowid)) as User;
    } else {
      if ((user as unknown as { blocked: number }).blocked) throw new AuthError("This number can't log in. Please contact support.", 403);
      if (!user.consent_at && input.consent) {
        conn.prepare("UPDATE users SET consent_at = ? WHERE id = ?").run(nowIso(), user.id);
      }
      if (!user.admin_role && adminPhones().includes(input.tenDigits)) {
        conn.prepare("UPDATE users SET admin_role = 'super_admin' WHERE id = ?").run(user.id);
      }
      conn.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(nowIso(), user.id);
      user = conn.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as User;
    }

    const token = crypto.randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    conn
      .prepare("INSERT INTO sessions (user_id, token_hash, user_agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(user.id, hmac(token), userAgent?.slice(0, 200) ?? null, nowIso(), expires);

    return { user, token, isNew };
  }, { commitOn: AuthError });
}

// The team login (Part 35): signs in our team's account for that name (a super-admin with no phone number: its phone
// column holds "team:<name>"), making it the first time. The caller has already checked the name and code.
export function teamSignIn(name: string, userAgent: string | null): { user: User; token: string } {
  const key = `team:${name.trim().toLowerCase()}`;
  return tx((conn) => {
    let user = conn.prepare("SELECT * FROM users WHERE phone = ?").get(key) as User | undefined;
    if (!user) {
      const display = name.trim().charAt(0).toUpperCase() + name.trim().slice(1);
      const r = conn.prepare(`INSERT INTO users (phone, name, role, admin_role, consent_at, created_at, last_login_at, onboarded_at)
        VALUES (?, ?, 'renter', 'super_admin', ?, ?, ?, ?)`).run(key, display, nowIso(), nowIso(), nowIso(), nowIso());
      user = conn.prepare("SELECT * FROM users WHERE id = ?").get(Number(r.lastInsertRowid)) as User;
    } else {
      if ((user as unknown as { blocked: number }).blocked) throw new AuthError("This team account is blocked.", 403);
      conn.prepare("UPDATE users SET last_login_at = ?, admin_role = 'super_admin' WHERE id = ?").run(nowIso(), user.id);
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    conn.prepare("INSERT INTO sessions (user_id, token_hash, user_agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(user.id, hmac(token), userAgent?.slice(0, 200) ?? null, nowIso(), expires);
    return { user, token };
  });
}

function adminPhones(): string[] {
  return (process.env.ADMIN_PHONES || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DAYS * 86_400,
};

// The logged-in user for this request, or null. Cached so a page can call it many times.
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = db()
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.blocked = 0`,
    )
    .get(hmac(token), nowIso()) as User | undefined;
  return user ?? null;
});

// Ends the session behind this cookie token.
export function endSession(token: string | undefined) {
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hmac(token));
}

// For pages: send people who aren't logged in to the login screen, then back here.
export async function requireUser(nextPath: string): Promise<User> {
  const user = await getCurrentUser();
  // Owner pages send logged-out visitors to the listers' front door (Part 29).
  if (!user) redirect(`${nextPath.startsWith("/owner") ? "/owner/login" : "/login"}?next=${encodeURIComponent(nextPath)}`);
  return user;
}

// For admin pages: logged-out people go to login; people without the permission get a real 403 page (app/forbidden.tsx).
export async function requireAdmin(nextPath: string, permission: Permission | Permission[] = "review"): Promise<User> {
  const user = await requireUser(nextPath);
  const perms = Array.isArray(permission) ? permission : [permission];
  if (!user.admin_role || !perms.some((p) => can(user.admin_role, p))) forbidden();
  return user;
}
