// npm run gpu-worker -- --server https://1-2-3-4.sslip.io --token <WORKER_TOKEN> [--name <pc>] [--once] [--fake] [--tools <dir>]
// Several PCs can run this at the same time: the server hands each one a different room (Part 19).
//
// Turns this PC (with its graphics card) into the live site's 3D builder (Part 17). The server has no GPU, so it
// keeps 3D rooms waiting (THREED_MODE=remote) and this program:
//   1. asks for the next room (every 20 s when there's nothing to do),
//   2. downloads its waist and chest videos (checking their checksums),
//   3. runs the same pipeline as the server (src/lib/threeD/core.ts: ffmpeg → COLMAP → Brush → .splat),
//      reporting each step so the owner sees progress,
//   4. sends the finished model back, or the reason it failed.
// Leave it running in a terminal while the PC is on. Ctrl+C stops it; an unfinished room goes back to the queue.
//   --once   build one room (if any) and stop      --fake   skip the GPU and send a demo model (for tests)
//   Token and server can also come from DWAAR_WORKER_TOKEN and DWAAR_SERVER.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline as streamPipeline } from "node:stream/promises";
import { FootageProblem, findTools, runPipeline } from "../src/lib/threeD/core.ts";
import { demoSplat } from "../src/lib/threeD/splat.ts";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (n) => args.includes(`--${n}`);
const server = (opt("server") || process.env.DWAAR_SERVER || "").replace(/\/+$/, "");
const token = opt("token") || process.env.DWAAR_WORKER_TOKEN || "";
const once = flag("once"), fake = flag("fake");
const workerName = (opt("name") || os.hostname()).slice(0, 40);
const IDLE_MS = 20_000;

if (!/^https?:\/\//.test(server)) { console.error("Give the site: --server https://<your-site>"); process.exit(1); }
if (token.length < 32) { console.error("Give the worker token (32+ characters): --token <WORKER_TOKEN from the server's /etc/dwaar.env>"); process.exit(1); }
const toolsRoot = [opt("tools"), process.env.THREED_TOOLS, path.join(root, ".tools", "3d"), path.join(root, "labs", "3d-test", "tools")].find((d) => d && fs.existsSync(d));
const tools = fake ? null : toolsRoot ? findTools(toolsRoot) : null;
if (!fake && !tools) { console.error("ffmpeg, COLMAP and Brush weren't found (use --tools <folder with ffmpeg/, colmap/, brush/>)."); process.exit(1); }

const auth = { authorization: `Bearer ${token}` };
const call = async (p, init = {}) => {
  const r = await fetch(server + p, { ...init, headers: { ...auth, ...(init.headers || {}) }, signal: AbortSignal.timeout(init.timeout ?? 60_000) });
  if (r.status >= 400) throw new Error(`${p} → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
};
const post = (p, body) => call(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const log = (...a) => console.log(new Date().toLocaleTimeString("en-IN", { hour12: false }), ...a);

let stopping = false, current = null;
process.on("SIGINT", () => { stopping = true; log("Stopping after this step (Ctrl+C again to quit now)…"); process.once("SIGINT", () => process.exit(1)); });

async function download(job, v, dir) {
  const ext = v.url.includes("quicktime") ? "mov" : "mp4";
  const file = path.join(dir, `in-${v.pass}.${ext}`);
  const r = await call(v.url, { timeout: 30 * 60_000 });
  const hash = crypto.createHash("sha256");
  const src = Readable.fromWeb(r.body);
  src.on("data", (c) => hash.update(c));
  await streamPipeline(src, fs.createWriteStream(file));
  if (v.sha256 && hash.digest("hex") !== v.sha256) throw new Error(`The ${v.pass} video arrived damaged (checksum mismatch).`);
  return file;
}

async function buildOne(job) {
  const dir = path.join(os.tmpdir(), "dwaar-gpu-worker", `${job.sceneId}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  current = job;
  let step = "Downloading the videos";
  const progress = (s) => { step = s; log(`room ${job.sceneId}: ${s}`); return post(`/api/worker/3d/jobs/${job.jobId}/progress`, { step: s }).catch((e) => log("progress not sent:", e.message)); };
  try {
    await progress(step);
    const files = [];
    for (const v of job.videos) files.push(await download(job, v, dir));
    let result;
    if (fake) {
      await progress("Making a demo 3D file (test worker)");
      result = { splat: demoSplat(), view: { position: [0, 0, -1.5], lookAt: [0, 0, 1], up: [0, 1, 0] }, stats: { fake: 1, seconds: 0 }, poses: [] };
    } else {
      result = await runPipeline(files, path.join(dir, "work"), tools, { onStep: (s) => void progress(s), onBeat: () => void progress(step) });
    }
    const meta = Buffer.from(JSON.stringify({ view: result.view, stats: result.stats, poses: result.poses }));
    const head = Buffer.alloc(4); head.writeUInt32LE(meta.length, 0);
    const r = await call(`/api/worker/3d/jobs/${job.jobId}/result`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: Buffer.concat([head, meta, result.splat]), timeout: 10 * 60_000 });
    const out = await r.json();
    log(`room ${job.sceneId}: ready ✓ (${(out.bytes / 1048576).toFixed(1)} MB${result.stats?.joinedPct !== undefined ? `, ${result.stats.joinedPct}% of frames joined` : ""})`);
  } catch (err) {
    const footage = err instanceof FootageProblem;
    log(`room ${job.sceneId}: ${footage ? "can't be built" : "failed"}: ${err.message}`);
    // Keep the step logs of a failed build (not the videos or frames) so the cause can be read later.
    const keep = path.join(os.tmpdir(), "dwaar-gpu-worker", "failed", `${job.sceneId}-${Date.now()}`);
    try {
      const work = path.join(dir, "work");
      for (const f of fs.existsSync(work) ? fs.readdirSync(work).filter((n) => n.endsWith(".log")) : []) {
        fs.mkdirSync(keep, { recursive: true });
        fs.copyFileSync(path.join(work, f), path.join(keep, f));
      }
      if (fs.existsSync(keep)) log(`room ${job.sceneId}: logs kept in ${keep}`);
    } catch { /* logs are a nice-to-have */ }
    await post(`/api/worker/3d/jobs/${job.jobId}/fail`, { reason: err.message, footage }).catch((e) => log("failure not reported:", e.message));
  } finally {
    current = null;
    // Never let cleaning up stop the worker (Windows may still hold a file for a moment).
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (e) { log(`couldn't remove ${dir} yet: ${e.code ?? e.message}`); }
  }
}

log(`3D worker "${workerName}" for ${server}${fake ? " (test mode: demo models)" : ` using ${toolsRoot}`}. Waiting for rooms…`);
let idleSince = Date.now();
while (!stopping) {
  let job = null;
  try {
    const r = await call("/api/worker/3d/claim", { method: "POST" });
    if (r.status === 200) job = (await r.json()).job;
  } catch (err) {
    log("Can't reach the site:", err.message);
  }
  if (job) {
    log(`room ${job.sceneId} (job ${job.jobId}, try ${job.attempt}): ${job.videos.length} videos, ${(job.videos.reduce((n, v) => n + v.bytes, 0) / 1048576).toFixed(0)} MB`);
    await buildOne(job);
    idleSince = Date.now();
    if (once) break;
    continue;
  }
  if (once) { log("Nothing to build."); break; }
  if (Date.now() - idleSince > 30 * 60_000) { log("Still waiting for rooms…"); idleSince = Date.now(); }
  await new Promise((r) => setTimeout(r, IDLE_MS));
}
if (current) log("Stopped mid-room; it will go back to the queue.");
