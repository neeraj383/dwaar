// The automatic check: `npm run check`.
// 1. Type check and unit tests.
// 2. Starts its OWN dev server on port 3100 with a throwaway database and files in .check/
//    (never data/app.db, never the server on port 3000), and runs every suite against it.
// 3. Restarts that server and checks nothing was lost.
// Prints PASS or FAIL for every check, a summary, and exits with code 1 if anything failed.
//
// Options: --only=auth,search (run some suites)   --keep (leave the check server running at the end)
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { makeContext, sleep } from "./check/lib.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.CHECK_PORT) || 3100;
const BASE = `http://localhost:${PORT}`;
const DATA = path.join(APP, ".check");
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const keep = args.includes("--keep");
const SUITES = ["auth", "listings", "capture", "search", "visits", "stays", "personal", "trust", "team", "pages"];

const results = [];
const record = (suite, ok, msg) => { results.push({ suite, ok, msg }); console.log(`${ok ? "PASS" : "FAIL"}  [${suite}] ${msg}`); };
const t0 = Date.now();

// ---------- 1. Type check and unit tests ----------
console.log("\n== Type check and unit tests ==");
const tsc = spawnSync(process.execPath, [path.join(APP, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", "tsconfig.check.json"], { cwd: APP, encoding: "utf8" });
record("typecheck", tsc.status === 0, tsc.status === 0 ? "TypeScript: no errors" : `TypeScript errors:\n${tsc.stdout.split("\n").slice(0, 10).join("\n")}`);
const unit = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "tests/"], { cwd: APP, encoding: "utf8" });
for (const line of unit.stdout.split("\n")) {
  const m = line.match(/^\s*([✔✖])\s+(.+?)(?:\s+\([\d.]+ms\))?$/);
  if (m && !/^(tests|suites|pass|fail)\b/.test(m[2])) record("unit", m[1] === "✔", m[2]);
}
if (unit.status !== 0 && !results.some((r) => r.suite === "unit" && !r.ok)) record("unit", false, "unit tests failed to run:\n" + unit.stderr.slice(0, 500));

// ---------- 2. The check server ----------
let server = null;
function startServer() {
  const env = {
    ...process.env,
    NODE_ENV: "development",
    NEXT_DIST_DIR: ".next-check",
    DB_FILE: path.join(DATA, "app.db"),
    UPLOAD_DIR: path.join(DATA, "uploads"),
    TOUR_DIR: path.join(DATA, "tours"),
    OTP_MODE: "dev",
    ADMIN_PHONES: "9000000001",
    AUTH_SECRET: "check-only-secret-0123456789abcdef",
    PUBLIC_URL: BASE,
    SWEEP_MS: "1500",
    PUSH_MODE: "dev", // pushes are printed and counted, never sent to Google or Apple
    APP_NAME: "Moovin",
    PREVIEW_KEY: "check-preview-key", // the phone-link gate (src/middleware.ts) is on, as with npm run phone
    THREED_MODE: "remote", // 3D rooms wait for the GPU worker, like the live site; the capture suite plays the worker
    WORKER_TOKEN: "check-worker-token-0123456789abcdefghij",
    // Part 35: the team login, with a code used only by the checks (scripts/check/team.mjs).
    TEAM_LOGIN_NAME: "checkteam",
    TEAM_LOGIN_HASH: (() => { const salt = "0123456789abcdef0123456789abcdef"; return `scrypt:${salt}:${crypto.scryptSync("check-team-code-2468", salt, 64).toString("hex")}`; })(),
  };
  const child = spawn(process.execPath, [path.join(APP, "node_modules/next/dist/bin/next"), "dev", "-p", String(PORT)], {
    cwd: APP, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32",
  });
  const log = fs.createWriteStream(path.join(DATA, "server.log"), { flags: "a" });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return child;
}
function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
}
async function waitUp(seconds = 180) {
  for (let i = 0; i < seconds; i++) {
    try { const r = await fetch(BASE + "/api/health"); if (r.ok) return await r.json(); } catch { /* not up yet */ }
    await sleep(1000);
  }
  return null;
}
process.on("SIGINT", () => { stopServer(server); process.exit(130); });

console.log(`\n== Starting the check server on ${BASE} (throwaway data in .check/) ==`);
// .check/ is this script's own scratch folder: wiped at the start of every run. Nothing else is touched.
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
server = startServer();
const health = await waitUp();
record("server", !!health && health.otpMode === "dev", health ? `check server up: ${health.listings} sample listings, OTP in dev mode` : "check server didn't start (see .check/server.log)");

if (health) {
  const db = new DatabaseSync(path.join(DATA, "app.db"));
  db.exec("PRAGMA busy_timeout = 5000;");
  const ctx = makeContext({ base: BASE, db, appDir: APP, dataDir: DATA });
  for (const name of SUITES) {
    if (only && !only.includes(name)) continue;
    console.log(`\n== ${name} ==`);
    ctx.setSuite(name);
    try {
      const mod = await import(`./check/${name}.mjs`);
      await mod.default(ctx);
    } catch (err) {
      ctx.ok(false, `suite stopped with an error: ${err.stack?.split("\n").slice(0, 3).join(" | ") ?? err}`);
    }
  }
  results.push(...ctx.results);

  // ---------- 3. Restart: nothing is lost ----------
  if (!only || only.includes("restart")) {
    console.log("\n== restart ==");
    const tables = ["users", "listings", "media", "tours", "visits", "messages", "notifications", "reports", "admin_audit", "saved_listings"];
    const before = Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
    const session = ctx.restartCookie;
    // A job the server was in the middle of (Part 23): after the restart it's picked up at once, not after the
    // 10-minute stale wait. Its type is unknown on purpose, so the worker tries it and logs the failure.
    const jobId = Number(db.prepare("INSERT INTO jobs (type, status, attempts, created_at, updated_at) VALUES ('check_restart', 'running', 0, ?, ?)")
      .run(new Date().toISOString(), new Date().toISOString()).lastInsertRowid);
    stopServer(server);
    await sleep(1500);
    server = startServer();
    const again = await waitUp();
    record("restart", !!again, "the check server starts again");
    const after = Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
    for (const t of tables) record("restart", after[t] >= before[t], `${t}: ${before[t]} rows before, ${after[t]} after`);
    if (session) {
      const me = await fetch(BASE + "/api/me", { headers: { cookie: session } });
      record("restart", me.status === 200, "a login from before the restart still works");
    }
    let job;
    for (let i = 0; i < 60; i++) {
      job = db.prepare("SELECT status, attempts FROM jobs WHERE id = ?").get(jobId);
      if (job.attempts >= 1) break;
      await sleep(500);
    }
    record("restart", job.attempts >= 1, `a job interrupted by the restart is tried again at once (${job.attempts} tries, ${job.status})`);
    const logged = db.prepare("SELECT 1 FROM error_log WHERE source = 'job' AND message LIKE '%check_restart%'").get();
    record("restart", !!logged, "its failure is in the error log");
  }
  db.close();
}

if (!keep) stopServer(server);
else console.log(`\nCheck server left running on ${BASE} (--keep). Stop it with Ctrl+C in its terminal or end the node process.`);

// ---------- Summary ----------
const failed = results.filter((r) => !r.ok);
const bySuite = {};
for (const r of results) { bySuite[r.suite] ??= { pass: 0, fail: 0 }; bySuite[r.suite][r.ok ? "pass" : "fail"]++; }
console.log("\n== Summary ==");
for (const [s, c] of Object.entries(bySuite)) console.log(`${c.fail ? "FAIL" : "PASS"}  ${s.padEnd(10)} ${c.pass} passed${c.fail ? `, ${c.fail} failed` : ""}`);
console.log(`\n${failed.length ? "FAIL" : "PASS"}  ${results.length - failed.length} of ${results.length} checks passed in ${Math.round((Date.now() - t0) / 1000)} s`);
if (failed.length) {
  console.log("\nFailed:");
  for (const f of failed) console.log(`  [${f.suite}] ${f.msg}`);
}
process.exit(failed.length ? 1 : 0);
