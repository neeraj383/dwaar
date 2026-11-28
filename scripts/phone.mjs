// npm run phone: opens a secure https:// link to the app running on this PC, so a phone can use the camera,
// motion sensors and GPS (phones allow these only on https). Uses a Cloudflare quick tunnel: no account needed,
// a new random address each time, and it closes when you stop this script (Ctrl+C).
//
// The link is private: the app's preview gate (src/middleware.ts) refuses visitors without PREVIEW_KEY.
// Before showing the link, this script checks from outside that the gate really refuses a visit without the key,
// and closes the tunnel if it doesn't.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const exe = path.join(root, ".tools", "cloudflared", process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
const envFile = path.join(root, ".env.local");
const linkFile = path.join(root, "data", "phone-link.json");
const port = Number(process.env.PORT || 3000);

function previewKey() {
  const text = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
  const found = text.match(/^PREVIEW_KEY=(.+)$/m)?.[1]?.trim();
  if (found) return { key: found, created: false };
  const key = crypto.randomBytes(18).toString("base64url");
  const add = `${text && !text.endsWith("\n") ? "\n" : ""}\n# Private preview key for the phone link (npm run phone). Visitors from outside this PC need it.\nPREVIEW_KEY=${key}\n`;
  fs.appendFileSync(envFile, add);
  return { key, created: true };
}

async function appIsRunning() {
  try {
    const r = await fetch(`http://localhost:${port}/robots.txt`, { signal: AbortSignal.timeout(20000) });
    return r.ok;
  } catch {
    return false;
  }
}

// From outside, a visit without the key must get 401. (A new address takes a few seconds to answer.)
async function gateWorks(url) {
  let last = "no answer";
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(url + "/", { redirect: "manual", signal: AbortSignal.timeout(10000) });
      if (r.status === 401) return { ok: true };
      if (r.status === 200 || (r.status >= 300 && r.status < 400)) return { ok: false, why: `a visitor without the key got ${r.status}` };
      last = `Cloudflare answered ${r.status}`;
    } catch (err) {
      last = `the new address isn't reachable yet (${err?.cause?.code ?? err?.name ?? "network"})`;
    }
    if (i % 4 === 3) console.log(`  still checking… ${last}`);
    await new Promise((res) => setTimeout(res, 2500));
  }
  return { ok: false, why: `${last} after about 75 s` };
}

if (!fs.existsSync(exe)) {
  console.error(`cloudflared isn't installed at ${exe}.\nDownload cloudflared-windows-amd64.exe from https://github.com/cloudflare/cloudflared/releases and save it there as cloudflared.exe.`);
  process.exit(1);
}
if (!(await appIsRunning())) {
  console.error(`The app isn't running on http://localhost:${port}. Start it first with: npm run dev`);
  process.exit(1);
}

const { key, created } = previewKey();
if (created) {
  console.log("Made a new preview key in .env.local.\nRestart the app (stop npm run dev and start it again) so it loads the key, then run npm run phone again.");
  process.exit(0);
}

console.log("Opening a secure tunnel… (takes about 5–15 seconds)");
const child = spawn(exe, ["tunnel", "--url", `http://localhost:${port}`, "--no-autoupdate"], { stdio: ["ignore", "pipe", "pipe"] });
let found = false;
let shown = false;
let closing = false;
let tunnelUrl = null;
let registered = false;

// cloudflared prints the address first and registers the connection a moment later. Looking the address up
// before that makes Windows remember "not found" for minutes, so wait for the registration (plus a little).
function onOutput(buf) {
  const text = buf.toString();
  if (process.env.PHONE_DEBUG) process.stderr.write(text);
  tunnelUrl ??= text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
  if (/Registered tunnel connection/i.test(text)) registered = true;
  if (tunnelUrl && registered && !found) {
    found = true;
    setTimeout(() => void announce(tunnelUrl), 6000);
  }
}

async function announce(url) {
  console.log("Checking from outside that the link is private…");
  const gate = await gateWorks(url);
  if (!gate.ok) {
    console.error(`Couldn't confirm the link is private (${gate.why}). Closed the tunnel.\nIf a visitor got in, restart the app (npm run dev) so it loads PREVIEW_KEY. Then run npm run phone again.`);
    stop(1);
    return;
  }
  shown = true;
  const link = `${url}/?key=${encodeURIComponent(key)}`;
  fs.mkdirSync(path.dirname(linkFile), { recursive: true });
  fs.writeFileSync(linkFile, JSON.stringify({ url, link, at: new Date().toISOString() }, null, 2));
  console.log(`
┌─────────────────────────────────────────────────────────────
│  Phone link (private, works on Wi-Fi or mobile data):
│
│  ${link}
│
│  • Checked: visitors without the key are refused.
│  • Send it to yourself on WhatsApp, or open http://localhost:${port}/dev/phone on this PC
│    for Copy and "Send to myself" buttons.
│  • Keep this window open while you shoot. Ctrl+C closes the link.
│  • The address changes every time you run npm run phone.
└─────────────────────────────────────────────────────────────`);
}
child.stdout.on("data", onOutput);
child.stderr.on("data", onOutput);

function stop(code) {
  if (closing) return;
  closing = true;
  try { fs.rmSync(linkFile, { force: true }); } catch {}
  child.kill();
  if (code === 0) console.log("\nPhone link closed.");
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
child.on("exit", (code) => {
  try { fs.rmSync(linkFile, { force: true }); } catch {}
  if (!closing) {
    console.error(shown ? "The tunnel stopped. Run npm run phone again for a new link." : `The tunnel couldn't start (cloudflared exited with ${code}). Check the internet connection and try again. Set PHONE_DEBUG=1 to see its output.`);
    process.exit(1);
  }
});
setTimeout(() => {
  if (!found) console.log("Still waiting for Cloudflare… (slow internet?) Set PHONE_DEBUG=1 to see details.");
}, 30000);
