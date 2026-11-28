// The 3D room pipeline itself, shared by the server's GPU lane (pipeline.ts) and this PC's GPU worker
// (scripts/gpu-worker.mjs, Part 17). No database and no Next.js imports, so plain Node can run it too.
//
// Two videos (waist pass, chest pass) → frames (ffmpeg) → the sharpest frames → camera positions (COLMAP)
// → the join gate → Gaussian splats trained on the GPU (Brush) → a compact .splat for phones + the first view.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { firstView, joinVerdict, readImagesBin, type CameraPose, type View } from "./colmap.ts";
import { plyToSplat } from "./splat.ts";

export const SETTINGS = {
  fps: 4, // frames taken per second of video
  keepOneIn: 2, // keep the sharpest of every 2
  longSide: 1280, // frame size for COLMAP
  trainRes: 960, // Brush training resolution (fits a 6 GB GPU)
  trainSteps: 15_000, // Part 19: sharper than 10,000 for about 2 more minutes on an RTX 3050
  maxSplats: 400_000,
  minOpacity: 0.05,
  exhaustiveUpTo: 360, // match every frame with every other below this (best joins, slower)
  stepTimeoutMs: 40 * 60_000,
  // Which COLMAP mapper finds the camera positions: "incremental" (adds frames one by one) or "global" (GLOMAP,
  // solves all at once). THREED_MAPPER=global to try it (2026-11-24 test).
  mapper: (process.env.THREED_MAPPER === "global" ? "global" : "incremental") as "incremental" | "global",
  minFrames: 30,
};

// A problem with the footage itself: retrying won't help, so the job ends at once with this message.
export class FootageProblem extends Error {}

export type ToolPaths = { ffmpeg: string; colmap: string; brush: string };

// Finds ffmpeg, COLMAP and Brush under a tools folder (ffmpeg/, colmap/, brush/ at any depth up to 4).
export function findTools(root: string): ToolPaths | null {
  const exe = (n: string) => (process.platform === "win32" ? `${n}.exe` : n);
  const find = (dir: string, name: string, depth = 4): string | null => {
    if (depth < 0 || !fs.existsSync(dir)) return null;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) if (e.isFile() && e.name.toLowerCase() === name) return path.join(dir, e.name);
    for (const e of entries) if (e.isDirectory()) { const f = find(path.join(dir, e.name), name, depth - 1); if (f) return f; }
    return null;
  };
  const ffmpeg = find(path.join(root, "ffmpeg"), exe("ffmpeg"));
  const colmap = find(path.join(root, "colmap"), exe("colmap"));
  const brush = find(path.join(root, "brush"), exe("brush_app"));
  return ffmpeg && colmap && brush ? { ffmpeg, colmap, brush } : null;
}

export type PipelineHooks = {
  onStep?: (step: string) => void; // a new step started, in plain words for the owner
  onBeat?: () => void; // still alive (every minute during long steps)
};
export type PipelineResult = { splat: Buffer; view: View | null; poses: CameraPose[]; stats: Record<string, number> };

function run(dir: string, label: string, exe: string, args: string[], hooks: PipelineHooks, env: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const log = fs.createWriteStream(path.join(dir, `${label}.log`));
    const child = spawn(exe, args, { cwd: dir, env: { ...process.env, ...env }, windowsHide: true });
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${label} took longer than ${SETTINGS.stepTimeoutMs / 60000} minutes`)); }, SETTINGS.stepTimeoutMs);
    const beat = setInterval(() => hooks.onBeat?.(), 60_000);
    child.stdout.on("data", (d) => log.write(d));
    child.stderr.on("data", (d) => log.write(d));
    child.on("error", (err) => { clearTimeout(timer); clearInterval(beat); log.end(); reject(err); });
    child.on("close", (code) => {
      clearTimeout(timer);
      clearInterval(beat);
      log.end();
      code === 0 ? resolve() : reject(new Error(`${label} stopped with code ${code} (log: ${path.join(dir, `${label}.log`)})`));
    });
  });
}

// Moves a folder, retrying when Windows briefly holds a file (EPERM/EBUSY), and copying as a last resort.
function moveDir(from: string, to: string) {
  for (let i = 0; i < 5; i++) {
    try { fs.renameSync(from, to); return; } catch (err) {
      if (!["EPERM", "EBUSY", "EACCES"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
    }
  }
  fs.cpSync(from, to, { recursive: true });
  fs.rmSync(from, { recursive: true, force: true, maxRetries: 5 });
}

// Deletes scratch files; a file Windows still holds is left for later rather than failing a finished build.
function tidy(p: string) {
  try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* left behind */ }
}

// Sharpness = variance of the Laplacian on a small grey copy: blurred frames have few strong edges.
async function sharpness(file: string): Promise<number> {
  const { data, info } = await sharp(file).greyscale().resize({ width: 480 }).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const lap = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w];
    sum += lap; sum2 += lap * lap; n++;
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

async function keepSharpest(raw: string, images: string): Promise<number> {
  const frames = fs.readdirSync(raw).filter((f) => f.endsWith(".jpg")).sort();
  let kept = 0;
  for (let i = 0; i < frames.length; i += SETTINGS.keepOneIn) {
    let best: { f: string; s: number } | null = null;
    for (const f of frames.slice(i, i + SETTINGS.keepOneIn)) {
      const s = await sharpness(path.join(raw, f));
      if (!best || s > best.s) best = { f, s };
    }
    // Re-saved through sharp, not copied: Brush's JPEG reader stops with "early eof" on some of ffmpeg's frames
    // (found in Part 19; the same frames re-saved load fine).
    if (best) await sharp(path.join(raw, best.f)).jpeg({ quality: 95 }).toFile(path.join(images, `${String(++kept).padStart(4, "0")}.jpg`));
  }
  return kept;
}

// Runs the whole pipeline in `dir` (a fresh scratch folder). `videos` = [waist, chest] file paths.
// On success the scratch files are deleted; on failure only the logs are kept.
export async function runPipeline(videos: string[], dir: string, tools: ToolPaths, hooks: PipelineHooks = {}): Promise<PipelineResult> {
  const t0 = Date.now();
  // Frames go straight into Brush's folder (set/images), so the big folder never has to move: on Windows a move can
  // fail with EPERM while a scanner still holds a file (seen after the PC woke from sleep mid-build, Part 19).
  const raw = path.join(dir, "raw"), set = path.join(dir, "set"), images = path.join(set, "images"), out = path.join(dir, "brush");
  for (const d of [raw, images, out]) fs.mkdirSync(d, { recursive: true });
  try {
    // 1. Frames from both passes (ffmpeg turns phone videos the right way up by itself).
    hooks.onStep?.("Taking frames from your videos");
    const L = SETTINGS.longSide;
    for (let i = 0; i < videos.length; i++) {
      await run(dir, `1-frames-${i}`, tools.ffmpeg, [
        "-hide_banner", "-loglevel", "error", "-i", videos[i],
        // Never enlarge: small videos (WhatsApp, 480p) only get blurrier when upscaled (Part 19).
        "-vf", `fps=${SETTINGS.fps},scale='if(gt(iw,ih),min(${L},iw),-2)':'if(gt(iw,ih),-2,min(${L},ih))'`, "-q:v", "2",
        path.join(raw, `${i}-%05d.jpg`),
      ], hooks);
    }
    // 2. The sharpest frames.
    hooks.onStep?.("Choosing the sharpest frames");
    const kept = await keepSharpest(raw, images);
    if (kept < SETTINGS.minFrames) throw new FootageProblem(`Only ${kept} usable frames. Each pass should be at least 15 seconds of slow walking.`);
    tidy(raw);

    // 3. Where the camera was for each frame.
    hooks.onStep?.(`Working out where the camera was (${kept} frames)`);
    // Three separate COLMAP stages (Part 19) instead of automatic_reconstructor, so they can be tuned. Measured on the
    // lab hall (323 frames): guided matching + looser registration joined 67 frames vs 47, in about the same time.
    const colmapDir = path.dirname(tools.colmap);
    const colmapEnv = { PATH: `${colmapDir}${path.delimiter}${process.env.PATH ?? ""}`, QT_PLUGIN_PATH: path.join(colmapDir, "..", "plugins") };
    const db = path.join(dir, "database.db");
    fs.mkdirSync(path.join(dir, "sparse"), { recursive: true });
    await run(dir, "3a-features", tools.colmap, [
      "feature_extractor", "--database_path", db, "--image_path", images,
      "--ImageReader.single_camera", "1", "--FeatureExtraction.max_image_size", "1600", "--FeatureExtraction.use_gpu", "1",
    ], hooks, colmapEnv);
    await run(dir, "3b-matching", tools.colmap, kept <= SETTINGS.exhaustiveUpTo
      ? ["exhaustive_matcher", "--database_path", db, "--FeatureMatching.guided_matching", "1", "--FeatureMatching.use_gpu", "1"]
      : ["sequential_matcher", "--database_path", db, "--SequentialMatching.overlap", "25", "--FeatureMatching.guided_matching", "1", "--FeatureMatching.use_gpu", "1"],
    hooks, colmapEnv);
    await run(dir, "3c-mapping", tools.colmap, SETTINGS.mapper === "global"
      ? ["global_mapper", "--database_path", db, "--image_path", images, "--output_path", path.join(dir, "sparse")]
      : [
          "mapper", "--database_path", db, "--image_path", images, "--output_path", path.join(dir, "sparse"),
          "--Mapper.abs_pose_min_num_inliers", "15", "--Mapper.abs_pose_min_inlier_ratio", "0.15",
          "--Mapper.init_min_num_inliers", "50", "--Mapper.init_min_tri_angle", "8",
        ], hooks, colmapEnv);

    // 4. Did enough of the room join into one piece? Train only the biggest piece (Brush reads sparse/0).
    const sparse = path.join(dir, "sparse");
    const pieces = (fs.existsSync(sparse) ? fs.readdirSync(sparse) : [])
      .filter((m) => /^\d+$/.test(m) && fs.existsSync(path.join(sparse, m, "images.bin")))
      .map((m) => ({ m, poses: readImagesBin(fs.readFileSync(path.join(sparse, m, "images.bin"))) }))
      .sort((a, b) => b.poses.length - a.poses.length);
    const verdict = joinVerdict(kept, pieces.map((p) => p.poses.length));
    if (!verdict.ok) throw new FootageProblem(verdict.reason!);
    // Brush gets a clean folder with only images/ and sparse/0: other COLMAP pieces or the database beside them
    // make it stop at once (seen in Part 19).
    fs.mkdirSync(path.join(set, "sparse"), { recursive: true });
    moveDir(path.join(sparse, pieces[0].m), path.join(set, "sparse", "0"));

    // 5. Train the 3D room on the GPU.
    hooks.onStep?.("Building the 3D room on the graphics card (a few minutes)");
    await run(dir, "5-brush", tools.brush, [
      set, "--total-steps", String(SETTINGS.trainSteps), "--max-resolution", String(SETTINGS.trainRes), "--max-splats", String(SETTINGS.maxSplats),
      "--sh-degree", "1", "--export-every", String(SETTINGS.trainSteps), "--export-path", out, "--export-name", "scene_{iter}.ply",
    ], hooks);
    const ply = fs.readdirSync(out).filter((f) => f.endsWith(".ply")).sort().pop();
    if (!ply) throw new Error("The 3D training finished without a result file.");

    // 6. A small file for phones, and where to start.
    hooks.onStep?.("Making a small file for phones");
    const result = plyToSplat(fs.readFileSync(path.join(out, ply)), SETTINGS.minOpacity);
    const poses = pieces[0].poses;
    // No floater clean-up (removed 2026-11-24): the far and giant splats it dropped were the soft fill behind walls
    // and ceilings, and rooms came out darker and streakier without them. Smears right against the lens are hidden
    // by the viewer instead (its near cut-off).
    const stats = {
      frames: kept, joined: verdict.biggest, joinedPct: Math.round((verdict.biggest / kept) * 100), pieces: pieces.length,
      splatsIn: result.splatsIn, splats: result.data.length / 32, seconds: Math.round((Date.now() - t0) / 1000), steps: SETTINGS.trainSteps,
    };
    if (process.env.THREED_KEEP_WORK !== "1") tidy(dir); // debugging: THREED_KEEP_WORK=1 keeps a good run's files too
    return { splat: result.data, view: firstView(poses), poses, stats };
  } catch (err) {
    // Keep only the logs of a failed build (for our team), not the frames.
    if (process.env.THREED_KEEP_WORK === "1") throw err; // debugging: keep everything
    for (const d of [raw, out, set, path.join(dir, "sparse"), path.join(dir, "database.db")]) tidy(d);
    throw err;
  }
}
