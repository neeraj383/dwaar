// npm run host -- --admin <your 10-digit mobile> [--build] [--port 3500]
//
// Runs the REAL site on this PC (Part 20): a production build with its own fresh database in data/live/, reached
// from anywhere through a Cloudflare quick tunnel (https, no router changes, your home IP stays hidden). 3D rooms
// are built right here on this PC's graphics card.
//
//   • Invite-only: visitors need the key link (login codes still show on screen until real SMS is connected).
//   • The address changes each time this starts. Keep this window open; Ctrl+C stops the site and the link.
//   • The PC must stay on and awake while people use it (Windows sleep: Never).
//   --build   build again (also done by itself when there's no build yet, or the code is newer than the build)
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const port = Number(opt("port") || 3500);
const live = path.join(root, "data", "live");
const dist = ".next-live";
const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const exe = path.join(root, ".tools", "cloudflared", process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
const linkFile = path.join(live, "link.json");
const log = (...a) => console.log(...a);
const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };

if (!fs.existsSync(exe)) fail(`cloudflared isn't at ${exe} (see npm run phone).`);
fs.mkdirSync(live, { recursive: true });

// Secrets made once and kept (data/ is never committed or deployed), so logins and the invite key survive restarts.
const secretsFile = path.join(live, "secrets.json");
const secrets = fs.existsSync(secretsFile) ? JSON.parse(fs.readFileSync(secretsFile, "utf8")) : {};
const admin = (opt("admin") || secrets.admin || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
if (!/^[6-9]\d{9}$/.test(admin)) fail("Give your mobile number, the site's admin: npm run host -- --admin <10-digit mobile>");
if (admin === "9000000001") fail("9000000001 is the public sample admin. Use your own number.");
secrets.admin = admin;
secrets.authSecret ??= crypto.randomBytes(32).toString("hex");
secrets.previewKey ??= crypto.randomBytes(18).toString("base64url");
fs.writeFileSync(secretsFile, JSON.stringify(secrets, null, 2));

const env = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_DIST_DIR: dist,
  DB_FILE: path.join(live, "app.db"),
  UPLOAD_DIR: path.join(live, "uploads"),
  TOUR_DIR: path.join(live, "tours"),
  WORK3D_DIR: path.join(live, "work3d"),
  AUTH_SECRET: secrets.authSecret,
  PREVIEW_KEY: secrets.previewKey,
  ADMIN_PHONES: admin,
  OTP_MODE: process.env.OTP_MODE || "dev",
  SEED_SAMPLE_DATA: "",
};
delete env.SEED_SAMPLE_DATA;
delete env.WORKER_TOKEN;

// 1. Build (only when needed: no build yet, --build, or any source file newer than the build).
function newestSource() {
  let newest = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else newest = Math.max(newest, fs.statSync(p).mtimeMs);
    }
  };
  for (const d of ["src", "public"]) walk(path.join(root, d));
  for (const f of ["package.json", "next.config.ts"]) newest = Math.max(newest, fs.statSync(path.join(root, f)).mtimeMs);
  return newest;
}
const buildId = path.join(root, dist, "BUILD_ID");
if (args.includes("--build") || !fs.existsSync(buildId) || newestSource() > fs.statSync(buildId).mtimeMs) {
  log("Building the site (about 1–2 minutes)…");
  const b = spawnSync(process.execPath, [next, "build"], { cwd: root, env, stdio: "inherit" });
  if (b.status !== 0) fail("The build failed (see above). The live site was not started.");
}

// A copy left running (for example after the window was closed) would clash with this one.
try {
  await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
  fail(`Something is already running on port ${port} (an earlier npm run host?). Stop it first, or use --port.`);
} catch { /* free */ }

// 2. The tunnel first: the site must know its own https address (PUBLIC_URL) when it starts.
log("Opening the secure tunnel… (5–15 seconds)");
const tunnel = spawn(exe, ["tunnel", "--url", `http://localhost:${port}`, "--no-autoupdate"], { stdio: ["ignore", "pipe", "pipe"] });
let server = null, closing = false;
const url = await new Promise((resolve, reject) => {
  let found = null, registered = false;
  const onOut = (buf) => {
    const t = buf.toString();
    if (process.env.HOST_DEBUG) process.stderr.write(t);
    found ??= t.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
    if (/Registered tunnel connection/i.test(t)) registered = true;
    if (found && registered) resolve(found);
  };
  tunnel.stdout.on("data", onOut);
  tunnel.stderr.on("data", onOut);
  tunnel.on("exit", (c) => reject(new Error(`cloudflared stopped (${c}). Check the internet connection.`)));
  setTimeout(() => reject(new Error("Cloudflare didn't give an address within 60 s.")), 60_000);
}).catch((e) => { tunnel.kill(); fail(e.message); });

// 3. The site, on this PC only (the tunnel is the way in).
log(`Starting the site for ${url} …`);
server = spawn(process.execPath, [next, "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: root, env: { ...env, PUBLIC_URL: url }, stdio: ["ignore", "pipe", "pipe"] });
const serverLog = fs.createWriteStream(path.join(live, "server.log"), { flags: "a" });
server.stdout.pipe(serverLog);
server.stderr.pipe(serverLog);
server.stderr.on("data", (d) => { if (/Refusing to start|production problems/i.test(d.toString())) process.stderr.write(d); });
server.on("exit", (c) => { if (!closing) { console.error(`\nThe site stopped (${c}). See data/live/server.log.`); stop(1); } });

for (let i = 0; ; i++) {
  try { if ((await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5000) })).ok) break; } catch {}
  if (i > 60) { console.error("The site didn't start within a minute. See data/live/server.log."); stop(1); }
  await new Promise((r) => setTimeout(r, 1000));
}

// 4. Check from outside, like a stranger would: no key → refused; the invite link → let in.
log("Checking from outside that the site is invite-only…");
let gate = "no answer";
for (let i = 0; i < 30; i++) {
  try {
    const r = await fetch(url + "/", { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    if (r.status === 401) { gate = "ok"; break; }
    if (r.status === 200 || (r.status >= 300 && r.status < 400)) { gate = `a visitor without the key got ${r.status}`; break; }
    gate = `Cloudflare answered ${r.status}`;
  } catch (e) { gate = `not reachable yet (${e?.cause?.code ?? e.name})`; }
  await new Promise((r) => setTimeout(r, 2500));
}
if (gate !== "ok") { console.error(`Couldn't confirm the site is private (${gate}). Stopped everything.`); stop(1); }
const invite = `${url}/?key=${encodeURIComponent(secrets.previewKey)}`;
const r = await fetch(invite, { redirect: "manual" }).catch(() => null);
if (!r || r.status !== 303) { console.error(`The invite link didn't work (${r?.status ?? "no answer"}). Stopped everything.`); stop(1); }

fs.writeFileSync(linkFile, JSON.stringify({ url, invite, at: new Date().toISOString() }, null, 2));
log(`
┌──────────────────────────────────────────────────────────────────
│  Moovin is live from this PC (invite-only):
│
│  ${invite}
│
│  • Admin: ${admin}. Log in with it; the code shows on screen (dev OTP).
│  • Checked from outside: visitors without the key are refused.
│  • Share the link above only with people you invite.
│  • Keep this window open and the PC awake. Ctrl+C stops the site.
│  • The address changes each time you run npm run host.
└──────────────────────────────────────────────────────────────────`);

function stop(code) {
  if (closing) return;
  closing = true;
  try { fs.rmSync(linkFile, { force: true }); } catch {}
  tunnel.kill();
  server?.kill();
  if (code === 0) log("\nThe site is stopped.");
  process.exit(code); // at once: nothing after a failed check may run (it would announce a site that is not up)
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
tunnel.on("exit", () => { if (!closing) { console.error("\nThe tunnel stopped. Run npm run host again for a new address."); stop(1); } });
