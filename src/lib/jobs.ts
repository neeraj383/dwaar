import "server-only";
import { db, nowIso } from "./db";
import { buildTour } from "./tourBuild";
import { sendDue } from "./notify";
import { directionsFor, expireUnanswered } from "./visits";
import { expireStays } from "./stays";
import { runSearchAlerts } from "./savedSearches";
import { askStaleOwners, expireStaleListings } from "./staleCheck";
import { eraseDueAccounts } from "./accountDeletion";
import { cleanRateHits } from "./rateLimit";
import { build3d, FootageProblem } from "./threeD/pipeline";
import { fail3d } from "./threeD/jobs";
import { threeDTools } from "./threeD/tools";
import { logError, pruneErrorLog } from "./errorLog";

// A small background worker that runs inside the app server (a real queue comes later).
// Two lanes, so a long GPU job never holds up the rest:
//   main — tour builds (and the housekeeping sweep), one at a time;
//   gpu  — 3D room builds (build_3d, several minutes each), one at a time.
// Failures are retried up to 3 times with a growing wait. A failed tour build marks the tour failed;
// a failed 3D build marks only that room's 3D as failed (the video tour still works).
// A problem with the footage itself (FootageProblem) isn't retried.

const MAX_ATTEMPTS = 3;
const POLL_MS = 3000;
const STALE_RUNNING_MIN = 10; // a job "running" this long without a sign of life was cut off by a restart
// (3D builds touch their job every minute while working, so the same limit works for them.)

type Job = { id: number; type: string; tour_id: number | null; attempts: number; payload: string | null };
export type Lane = "main" | "gpu";

export async function runNextJob(lane: Lane = "main"): Promise<boolean> {
  // With THREED_MODE=remote the GPU worker collects 3D jobs through /api/worker/3d/claim instead (Part 17).
  if (lane === "gpu" && threeDTools().mode === "remote") return false;
  const conn = db();
  const staleBefore = new Date(Date.now() - STALE_RUNNING_MIN * 60_000).toISOString();
  const job = conn
    .prepare(
      `SELECT id, type, tour_id, attempts, payload FROM jobs
       WHERE ((status = 'queued' AND (attempts = 0 OR updated_at < ?))
          OR (status = 'running' AND updated_at < ?))
         AND (type = 'build_3d') = ?
       ORDER BY id LIMIT 1`,
    )
    // A failed job waits at least 30 s before its next try.
    .get(new Date(Date.now() - 30_000).toISOString(), staleBefore, lane === "gpu" ? 1 : 0) as Job | undefined;
  if (!job) return false;
  const sceneId = job.type === "build_3d" ? Number(JSON.parse(job.payload || "{}").sceneId) : null;

  conn.prepare("UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?").run(nowIso(), job.id);
  try {
    if (job.type === "build_tour" && job.tour_id) await buildTour(job.tour_id);
    else if (job.type === "build_3d" && sceneId) await build3d(sceneId, job.id);
    else throw new Error(`unknown job type ${job.type}`);
    conn.prepare("UPDATE jobs SET status = 'done', error = NULL, updated_at = ? WHERE id = ?").run(nowIso(), job.id);
    console.log(`[jobs] ${job.type} #${job.id} done`);
  } catch (err) {
    const message = (err as Error).message?.slice(0, 500) ?? String(err);
    const failed = job.attempts + 1 >= MAX_ATTEMPTS || err instanceof FootageProblem;
    conn.prepare("UPDATE jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?").run(failed ? "failed" : "queued", message, nowIso(), job.id);
    if (job.type === "build_3d" && sceneId) {
      if (failed) fail3d(sceneId, err instanceof FootageProblem ? message : "Something went wrong building this room in 3D. The video tour still works; you can try again.");
      else conn.prepare("UPDATE scene_3d SET status = 'queued', step = 'Trying again shortly' WHERE scene_id = ?").run(sceneId);
    } else if (failed && job.tour_id) conn.prepare("UPDATE tours SET status = 'failed' WHERE id = ?").run(job.tour_id);
    console.error(`[jobs] ${job.type} #${job.id} attempt ${job.attempts + 1} failed: ${message}`);
    // Footage problems are expected (the owner sees the reason); anything else goes to the error log (Part 23).
    if (!(err instanceof FootageProblem)) logError("job", job.type, err);
  }
  return true;
}

// How often the housekeeping sweep runs (SWEEP_MS lets the automatic check run it faster).
const SWEEP_MS = Number(process.env.SWEEP_MS) || 30_000;

// Housekeeping every 30 s: close unanswered visit requests, the 7-day "Still available?" check,
// erase accounts whose deletion grace period is over, send updates that are due, and tidy rate-limit counts.
// Each step is separate so one failing never stops the others.
export function sweepVisits() {
  const step = <T,>(name: string, fn: () => T, fallback: T): T => {
    try { return fn(); } catch (err) { console.error(`[jobs] ${name} failed:`, (err as Error).message); logError("job", `sweep: ${name}`, err); return fallback; }
  };
  const expired = step("visit expiry", () => expireUnanswered(), 0);
  step("stay expiry", () => expireStays(), 0); // Part 30
  step("search alerts", () => runSearchAlerts(), 0); // Part 31
  const asked = step("availability check", () => askStaleOwners(), 0);
  const staled = step("stale expiry", () => expireStaleListings(), 0);
  const erased = step("account erasure", () => eraseDueAccounts(), 0);
  const sent = step("updates", () => sendDue((n) => (n.kind === "reminder_renter" && n.visit_id ? directionsFor(n.visit_id) : undefined)), 0);
  step("rate-limit cleanup", () => cleanRateHits(), undefined);
  // Once a day: drop errors older than 30 days, and let SQLite refresh its query statistics.
  const g = globalThis as G;
  if (Date.now() - (g.__lastDaily ?? 0) >= 86_400_000) {
    g.__lastDaily = Date.now();
    step("error log tidy", () => pruneErrorLog(), 0);
    step("database optimize", () => db().exec("PRAGMA optimize"), undefined);
  }
  if (expired || asked || staled || erased || sent) {
    console.log(`[jobs] sweep: ${expired} visits expired, ${asked} owners asked, ${staled} homes expired, ${erased} accounts erased, ${sent} updates sent`);
  }
}

type G = typeof globalThis & {
  __jobWorker?: ReturnType<typeof setInterval>; __jobBusy?: boolean; __gpuBusy?: boolean; __lastSweep?: number;
  __lastDaily?: number; __lastTick?: number; __workerStarted?: number;
};

// When the worker last checked for work, and when it started (shown on /admin/system).
export function workerHeartbeat(): { startedAt: number | null; lastTick: number | null; lastSweep: number | null } {
  const g = globalThis as G;
  return { startedAt: g.__workerStarted ?? null, lastTick: g.__lastTick ?? null, lastSweep: g.__lastSweep ?? null };
}

// Jobs this server was running when it stopped are picked up again at once (instead of after the 10-minute stale
// wait). In remote mode the 3D jobs belong to the GPU worker PCs, which may still be building them, so they're left.
export function resumeInterruptedJobs(): number {
  const remote = threeDTools().mode === "remote";
  const conn = db();
  const rows = conn.prepare(`SELECT id, type, payload FROM jobs WHERE status = 'running' ${remote ? "AND type != 'build_3d'" : ""}`).all() as { id: number; type: string; payload: string | null }[];
  for (const r of rows) {
    conn.prepare("UPDATE jobs SET status = 'queued', updated_at = ? WHERE id = ?").run(new Date(0).toISOString(), r.id);
    if (r.type === "build_3d") {
      const sceneId = Number(JSON.parse(r.payload || "{}").sceneId);
      if (sceneId) conn.prepare("UPDATE scene_3d SET status = 'queued', step = 'Starting again after a restart' WHERE scene_id = ?").run(sceneId);
    }
  }
  return rows.length;
}

// Starts polling once per server process (safe to call many times).
export function startWorker() {
  const g = globalThis as G;
  if (g.__jobWorker) return;
  g.__workerStarted = Date.now();
  try {
    const resumed = resumeInterruptedJobs();
    if (resumed) console.log(`[jobs] picked up ${resumed} job(s) interrupted by a restart`);
  } catch (err) { logError("job", "resume after restart", err); }
  g.__jobWorker = setInterval(async () => {
    g.__lastTick = Date.now();
    // The GPU lane runs alongside, never blocking the main lane.
    if (!g.__gpuBusy) {
      g.__gpuBusy = true;
      void (async () => {
        try { while (await runNextJob("gpu")) { /* next room */ } }
        catch (err) { console.error("[jobs] gpu lane error", err); }
        finally { g.__gpuBusy = false; }
      })();
    }
    if (g.__jobBusy) return;
    g.__jobBusy = true;
    try {
      while (await runNextJob("main")) { /* keep going while there is work */ }
      if (Date.now() - (g.__lastSweep ?? 0) >= SWEEP_MS) {
        g.__lastSweep = Date.now();
        sweepVisits();
      }
    } catch (err) {
      console.error("[jobs] worker error", err);
    } finally {
      g.__jobBusy = false;
    }
  }, POLL_MS);
  console.log("[jobs] worker started");
}
