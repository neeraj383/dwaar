import { NextResponse, type NextRequest } from "next/server";

// Private preview gate for the phone link (npm run phone opens a public https:// tunnel to this PC).
// When PREVIEW_KEY is set, any visit that does NOT come from this PC (localhost) must carry the key:
//   - opening a link with ?key=<PREVIEW_KEY> sets a 12-hour cookie and drops the key from the address;
//   - after that the cookie is enough;
//   - anything else gets a "Private preview" answer (401).
// Why: in development the login screen shows OTP codes, so a public link without a key would let anyone in.
// Without PREVIEW_KEY (or on localhost) nothing changes.

const COOKIE = "dwaar_preview";
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const OPEN_PATHS = new Set(["/manifest.webmanifest", "/sw.js", "/icon.svg", "/offline"]);

async function token(key: string): Promise<string> {
  const data = new TextEncoder().encode(`dwaar-preview:${key}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

// "This PC" = the real Host header is localhost AND the request didn't come through Cloudflare.
// Never trust X-Forwarded-Host here (a visitor can send it); Cloudflare always adds cf-ray, and visitors can't remove it.
function fromThisPc(req: NextRequest): boolean {
  if (req.headers.has("cf-ray") || req.headers.has("cf-connecting-ip")) return false;
  const host = (req.headers.get("host") || "").replace(/:\d+$/, "").toLowerCase();
  return LOCAL.has(host);
}

const PAGE = `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Private preview · Moovin</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fbf8f3;color:#12252b;font:16px/1.5 system-ui,sans-serif;padding:24px}
main{max-width:360px;text-align:center}h1{font-size:1.4rem;margin:0 0 8px}p{color:#3a4b51;margin:0}</style></head>
<body><main id="main"><h1>Private preview</h1><p>This link needs its preview key. Open the full link you were sent (it ends in <b>?key=…</b>).</p></main></body></html>`;

export async function middleware(req: NextRequest) {
  const key = process.env.PREVIEW_KEY;
  if (fromThisPc(req)) return NextResponse.next();
  // The app's install files hold no data, and browsers fetch the manifest WITHOUT cookies, so they pass the gate
  // (otherwise the app couldn't be installed through the phone link).
  if (OPEN_PATHS.has(req.nextUrl.pathname) || req.nextUrl.pathname.startsWith("/icons/")) return NextResponse.next();
  // The GPU worker (Part 17) proves itself with its own token (WORKER_TOKEN), checked inside those routes.
  if (req.nextUrl.pathname.startsWith("/api/worker/")) return NextResponse.next();
  // Fail closed in development: a visit through the tunnel is refused if the key isn't loaded yet
  // (for example .env.local changed but the dev server wasn't restarted).
  if (!key) return process.env.NODE_ENV !== "production" && req.headers.has("cf-ray") ? refuse(req) : NextResponse.next();

  const want = await token(key);
  const given = req.nextUrl.searchParams.get("key");
  if (given !== null) {
    if (given !== key) return refuse(req);
    const clean = req.nextUrl.clone();
    clean.searchParams.delete("key");
    // On the site's public address: behind the tunnel a production server sees itself as 127.0.0.1, and redirecting
    // there would strand the visitor (found on the first live run from this PC, Part 20).
    const base = process.env.PUBLIC_URL?.startsWith("http") ? process.env.PUBLIC_URL : req.nextUrl.origin;
    const res = NextResponse.redirect(new URL(`${clean.pathname}${clean.search}`, base), 303);
    res.cookies.set(COOKIE, want, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
    return res;
  }
  if (req.cookies.get(COOKIE)?.value === want) return NextResponse.next();
  return refuse(req);
}

function refuse(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "This is a private preview. Open the link with its preview key first." }, { status: 401 });
  }
  return new NextResponse(PAGE, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// Everything except Next's own build files (scripts, styles, hot reload), which hold no data.
export const config = { matcher: ["/((?!_next/).*)"] };
