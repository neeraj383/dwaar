import "server-only";
import { NextResponse } from "next/server";
import { AuthError, getCurrentUser, type User } from "./auth";
import { can, whoCan, type Permission } from "./adminRoles";
import { logError } from "./errorLog";

// Small helpers so every API route answers in the same shape: { error: "..." } with the right code.

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

// Reads a JSON body, or returns null when it isn't valid JSON.
export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

// Blocks form posts from other websites: a changing request must come from our own pages.
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin fetches from some browsers and curl send no Origin
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// The visitor's network for per-network limits: the first X-Forwarded-For entry (set by the tunnel or Caddy).
// A loopback address means this PC itself (the Next dev server adds "::1" to every local request), so it isn't
// counted as one shared network.
const LOOPBACK = /^(::1$|127\.|::ffff:127\.|localhost$)/;
export function clientIp(req: Request): string | null {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || null;
  return ip && !LOOPBACK.test(ip) ? ip : null;
}

// Wraps a route: checks the origin for changing requests, and turns AuthError into a JSON error.
export function route<C>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) {
      return jsonError("This request came from another site and was blocked.", 403);
    }
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof AuthError) return jsonError(err.message, err.status);
      console.error(err);
      // Kept for /admin/system (Part 23): which address failed and why, without personal details.
      logError("server", `${req.method} ${new URL(req.url).pathname}`, err);
      return jsonError("Something went wrong on our side. Please try again.", 500);
    }
  };
}

// For API routes that need a login. Throws AuthError (401) when there is none.
export async function apiUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Please log in first.", 401);
  return user;
}

// For admin API routes. Each action needs a permission (see adminRoles.ts); "review" is what every admin has.
export async function apiAdmin(permission: Permission = "review"): Promise<User> {
  const user = await apiUser();
  if (!user.admin_role) throw new AuthError("Only our admin team can do this.", 403);
  if (!can(user.admin_role, permission)) throw new AuthError(`Only ${whoCan(permission)} can do this.`, 403);
  return user;
}
