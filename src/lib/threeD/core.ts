// The 3D room pipeline itself, shared by the server's GPU lane (pipeline.ts) and this PC's GPU worker
// (scripts/gpu-worker.mjs, Part 17). No database and no Next.js imports, so plain Node can run it too.
//
// Two videos (waist pass, chest pass) → frames (ffmpeg) → the sharpest frames → camera positions (COLMAP)
// → the join gate → Gaussian splats trained on the GPU (Brush) → a compact .splat for phones + the first view.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { firstView, joinVerdict, readImagesBin, type CameraPose, type View } from "./colmap.ts";
import { plyToSplat } from "./splat.ts";

export const SETTINGS = {
  fps: 4, // frames taken per second of video
  keepOneIn: 2, // keep the sharpest of every 2
  longSide: 1280, // frame size for COLMAP
  // 2026-11-29 (the user chose "sharper"): 30,000 steps at 1024 px with up to 1M splats scored 30.7 dB against 30.0
  // on held-back frames of the villa Entrance, for files about 60% bigger (11.5 vs 7 MB) and ~22 min vs 8 on an RTX 3050.
  trainRes: 1024, // Brush training resolution (fits a 6 GB GPU)
  trainSteps: 30_000,
  maxSplats: 1_000_000, // 32 bytes each: at most 32 MB, inside the worker's 48 MB result limit
  minOpacity: 0.05,
  exhaustiveUpTo: 360, // match every frame with every other below this (best joins, slower)
  stepTimeoutMs: 40 * 60_000,
  // Which features COLMAP matches frames by (2026-11-29): "aliked" (ALIKED + LightGlue, the default), "sift"
  // (classic) or "loma" (LoMa: far too slow on a 6 GB laptop GPU, over 3 hours for one room's features). The learned
  // ones run through ONNX and need NVIDIA's CUDA 12 libraries (cudart, cuBLAS, cuFFT, cuDNN 9) beside colmap.exe;
  // COLMAP downloads its models itself, checking their sha256. If a learned run fails (no GPU, missing libraries),
  // the room is worked out again with SIFT. Measured on the villa Study (292 frames): SIFT joined 49% (57% with the
  // global mapper); ALIKED with 4096 features joined 97% with the global mapper.
  features: (["sift", "loma"].includes(process.env.THREED_FEATURES ?? "") ? process.env.THREED_FEATURES : "aliked") as "sift" | "aliked" | "loma",
  // Which COLMAP mapper finds the camera positions: "incremental" (adds frames one by one) or "global" (GLOMAP,
  // solves all at once). Default: global for learned features, incremental for SIFT. THREED_MAPPER overrides it.
  mapper: (["global", "incremental"].includes(process.env.THREED_MAPPER ?? "") ? process.env.THREED_MAPPER : "auto") as "incremental" | "global" | "auto",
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

// COLMAP options for each kind of feature (SETTINGS.features).
export const FEATURE_ARGS: Record<"sift" | "aliked" | "loma", { extract: string[]; match: string[] }> = {
  sift: { extract: [], match: [] },
  // ALIKED's defaults keep only ~550 points a frame (min_score 0.2), which joined 38% of the Study; 4096 / 0.05 keeps ~1,900.
  aliked: {
    extract: ["--FeatureExtraction.type", "ALIKED_N16ROT", "--AlikedExtraction.max_num_features", "4096", "--AlikedExtraction.min_score", "0.05"],
    match: ["--FeatureMatching.type", "ALIKED_LIGHTGLUE"],
  },
  loma: { extract: ["--FeatureExtraction.type", "LOMA_B"], match: ["--FeatureMatching.type", "LOMA_B"] },
};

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

// The videos to use, each file once (2026-11-29): when the same video was uploaded as both passes, its frames came in
// twice, as exact duplicates, and COLMAP joined only 10% of them; built from one copy the same room joined 92%.
export function uniqueVideos(videos: string[]): string[] {
  const seen = new Set<string>();
  return videos.filter((v) => {
    const h = crypto.createHash("sha256").update(fs.readFileSync(v)).digest("hex");
    if (seen.has(h)) return false;
    seen.add(h);
    return true;
  });
}

// Runs the whole pipeline in `dir` (a fresh scratch folder). `videos` = [waist, chest] file paths.
// On success the scratch files are deleted; on failure only the logs are kept.
export async function runPipeline(passVideos: string[], dir: string, tools: ToolPaths, hooks: PipelineHooks = {}): Promise<PipelineResult> {
  const t0 = Date.now();
  const videos = uniqueVideos(passVideos);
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
    const locate = async (kind: "sift" | "aliked" | "loma") => {
      const db = path.join(dir, "database.db");
      for (const f of [db, `${db}-wal`, `${db}-shm`]) fs.rmSync(f, { force: true });
      fs.rmSync(path.join(dir, "sparse"), { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, "sparse"), { recursive: true });
      const learned = kind !== "sift";
      await run(dir, "3a-features", tools.colmap, [
        "feature_extractor", "--database_path", db, "--image_path", images,
        "--ImageReader.single_camera", "1", "--FeatureExtraction.max_image_size", "1600", "--FeatureExtraction.use_gpu", "1",
        ...FEATURE_ARGS[kind].extract,
      ], hooks, colmapEnv);
      // Guided matching only for SIFT: with ALIKED + LightGlue it crashes COLMAP 4.2.1 on Windows (0xC0000409).
      // Learned features always match in sequence: matching every frame with every other took 28–74 s a block (too slow).
      const matchArgs = [...(learned ? [] : ["--FeatureMatching.guided_matching", "1"]), "--FeatureMatching.use_gpu", "1", ...FEATURE_ARGS[kind].match];
      await run(dir, "3b-matching", tools.colmap, !learned && kept <= SETTINGS.exhaustiveUpTo
        ? ["exhaustive_matcher", "--database_path", db, ...matchArgs]
        : ["sequential_matcher", "--database_path", db, "--SequentialMatching.overlap", "25", ...matchArgs],
      hooks, colmapEnv);
      const mapper = SETTINGS.mapper === "auto" ? (learned ? "global" : "incremental") : SETTINGS.mapper;
      await run(dir, "3c-mapping", tools.colmap, mapper === "global"
        ? ["global_mapper", "--database_path", db, "--image_path", images, "--output_path", path.join(dir, "sparse")]
        : [
            "mapper", "--database_path", db, "--image_path", images, "--output_path", path.join(dir, "sparse"),
            "--Mapper.abs_pose_min_num_inliers", "15", "--Mapper.abs_pose_min_inlier_ratio", "0.15",
            "--Mapper.init_min_num_inliers", "50", "--Mapper.init_min_tri_angle", "8",
          ], hooks, colmapEnv);
    };
    let features = SETTINGS.features;
    try {
      await locate(features);
    } catch (e) {
      if (features === "sift") throw e;
      // A learned run can fail on a PC without the CUDA 12 libraries or a GPU: work the room out with SIFT instead.
      hooks.onStep?.(`Working out where the camera was again, the classic way (${kept} frames)`);
      features = "sift";
      await locate(features);
    }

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
      learned: features === "sift" ? 0 : 1, // 1 = ALIKED/LoMa found the cameras, 0 = SIFT (by choice or as the fallback)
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
