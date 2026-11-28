// Performance check for budget phones on slow networks: `npm run check:perf`.
// Makes a production build in .next-perf/ (separate from the dev server), starts it on port 3300 with a throwaway
// database in .check-perf/, and measures what each renter page costs to download, compressed.
// Network model: Lighthouse's mobile throttling, 1.6 Mbps down with 150 ms round trips (a good 3G / weak 4G link).
// Prints PASS or FAIL against the budgets and exits with code 1 if any page is over.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 3300;
const BASE = `http://localhost:${PORT}`;
const DATA = path.join(APP, ".check-perf");
const BUDGET = { htmlKB: 60, jsCssKB: 180, firstViewS: 3, interactiveS: 6 };
const BW = 1.6e6 / 8; // bytes per second
const RTT = 0.15;
const PAGES = ["/", "/rent", "/rent?q=hsr&view=map", "/listing/1", "/compare?ids=1,2,3", "/login", "/how-to-shoot"];

const env = {
  ...process.env, NEXT_DIST_DIR: ".next-perf", DB_FILE: path.join(DATA, "app.db"), UPLOAD_DIR: path.join(DATA, "uploads"),
  TOUR_DIR: path.join(DATA, "tours"), AUTH_SECRET: "perf-only-secret-0123456789abcdef", OTP_MODE: "dev", PUBLIC_URL: BASE, NEXT_TELEMETRY_DISABLED: "1", SEED_SAMPLE_DATA: "1",
};
const results = [];
const record = (ok, msg) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`); };
const kb = (n) => Math.round(n / 102.4) / 10;

// .check-perf/ is this script's own scratch folder: wiped at the start of every run.
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });

console.log("== Production build (.next-perf) ==");
const build = spawnSync(process.execPath, [path.join(APP, "node_modules/next/dist/bin/next"), "build"], { cwd: APP, env: { ...env, NODE_ENV: "production" }, encoding: "utf8" });
fs.writeFileSync(path.join(DATA, "build.log"), build.stdout + build.stderr);
record(build.status === 0, build.status === 0 ? "production build succeeds (types, routes, bundles)" : `production build failed — see .check-perf/build.log\n${(build.stdout + build.stderr).split("\n").filter((l) => /error|Error/.test(l)).slice(0, 10).join("\n")}`);
if (build.status !== 0) process.exit(1);

const server = spawn(process.execPath, [path.join(APP, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], { cwd: APP, env: { ...env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
const log = fs.createWriteStream(path.join(DATA, "server.log"));
server.stdout.pipe(log); server.stderr.pipe(log);
const stop = () => {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  else try { process.kill(-server.pid); } catch { server.kill(); }
};
process.on("SIGINT", () => { stop(); process.exit(130); });
let up = false;
for (let i = 0; i < 90 && !up; i++) { try { up = (await fetch(BASE + "/api/health")).ok; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
record(up, "production server starts");
if (!up) { stop(); process.exit(1); }

const sizeCache = new Map();
async function gz(url) {
  if (sizeCache.has(url)) return sizeCache.get(url);
  const r = await fetch(new URL(url, BASE));
  const buf = Buffer.from(await r.arrayBuffer());
  const size = /\.woff2?($|\?)/.test(url) ? buf.length : zlib.gzipSync(buf, { level: 6 }).length; // fonts are already compressed
  sizeCache.set(url, size);
  return size;
}

console.log(`\n== Page weight and time on a slow mobile link (1.6 Mbps, ${RTT * 1000} ms round trips) ==`);
for (const p of PAGES) {
  const r = await fetch(BASE + p);
  const html = await r.text();
  const htmlGz = zlib.gzipSync(Buffer.from(html)).length;
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const styles = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map((m) => m[1]);
  const fonts = [...html.matchAll(/<link[^>]+rel="preload"[^>]+href="([^"]+\.woff2)"/g)].map((m) => m[1]);
  let js = 0, css = 0, font = 0;
  for (const s of new Set(scripts)) js += await gz(s);
  for (const s of new Set(styles)) css += await gz(s);
  for (const f of new Set(fonts)) font += await gz(f);
  const imgs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].filter((m) => !/loading="lazy"/.test(m[0])).length;
  // First view: connect (3 round trips) + HTML + CSS and fonts. Usable: plus the JavaScript.
  const firstView = 4 * RTT + (htmlGz + css + font) / BW + RTT;
  const interactive = firstView + js / BW + RTT;
  console.log(`      ${p}: HTML ${kb(htmlGz)} KB, CSS ${kb(css)} KB, JS ${kb(js)} KB (${new Set(scripts).size} files), fonts ${kb(font)} KB, eager images ${imgs}`);
  record(r.status === 200, `${p}: loads (${r.status})`);
  record(htmlGz <= BUDGET.htmlKB * 1024, `${p}: HTML ${kb(htmlGz)} KB ≤ ${BUDGET.htmlKB} KB`);
  record(js + css <= BUDGET.jsCssKB * 1024, `${p}: JavaScript + CSS ${kb(js + css)} KB ≤ ${BUDGET.jsCssKB} KB`);
  record(firstView <= BUDGET.firstViewS, `${p}: first view in about ${firstView.toFixed(1)} s ≤ ${BUDGET.firstViewS} s`);
  record(interactive <= BUDGET.interactiveS, `${p}: usable in about ${interactive.toFixed(1)} s ≤ ${BUDGET.interactiveS} s`);
}

// The map library loads only when the map is shown, not with the search page.
const rentHtml = await (await fetch(BASE + "/rent")).text();
const rentJs = await Promise.all([...rentHtml.matchAll(/<script[^>]+src="([^"]+)"/g)].map(async (m) => (await (await fetch(new URL(m[1], BASE))).text()).includes("leaflet-container") ? m[1] : null));
record(!rentJs.some(Boolean), "the map library (Leaflet) isn't in the search page's first download");

// Compression and caching on the production server
const page = await fetch(BASE + "/", { headers: { "accept-encoding": "gzip, br" } });
record(/gzip|br/.test(page.headers.get("content-encoding") ?? ""), `pages are sent compressed (${page.headers.get("content-encoding")})`);
const asset = [...rentHtml.matchAll(/<script[^>]+src="([^"]+)"/g)][0]?.[1];
if (asset) {
  const a = await fetch(new URL(asset, BASE));
  record(/immutable/.test(a.headers.get("cache-control") ?? ""), "JavaScript files are cached for good (immutable), so repeat visits cost almost nothing");
}
const nf = await fetch(BASE + "/no-such-page");
const nfHtml = await nf.text();
record(nf.status === 404 && /<h1/.test(nfHtml) && /lang="en-IN"/.test(nfHtml), "an unknown address gets a real 404 page (sent as HTML) in production");
const gone = await fetch(BASE + "/listing/999999");
record(gone.status === 404 && /noindex/.test(await gone.text()), "a missing home answers 404 and isn't indexed (its message is drawn in the browser: known Next 15.5 gap)");

stop();
const failed = results.filter((x) => !x).length;
console.log(`\n${failed ? "FAIL" : "PASS"}  ${results.length - failed} of ${results.length} performance checks passed`);
process.exit(failed ? 1 : 0);
