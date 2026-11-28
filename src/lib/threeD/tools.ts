import "server-only";
import fs from "node:fs";
import path from "node:path";
import { findTools } from "./core";

// How 3D rooms are built on this server.
// THREED_MODE:
//   local  — run ffmpeg → COLMAP → Brush on this machine's GPU (the default when the tools are found)
//   remote — a GPU worker elsewhere (this office PC, `npm run gpu-worker`) collects the jobs through
//            /api/worker/3d/* with WORKER_TOKEN. For the live server, which has no GPU (Part 17).
//   fake   — make a tiny demo file at once (never shown as a real room)
//   off    — don't build 3D rooms (the default when the tools aren't found)
// THREED_TOOLS: a folder holding ffmpeg/, colmap/ and brush/ (default: .tools/3d, then labs/3d-test/tools).

export type ThreeDMode = "local" | "remote" | "fake" | "off";
export type Tools = { mode: ThreeDMode; ffmpeg: string | null; colmap: string | null; brush: string | null; why: string | null };

let cached: Tools | null = null;

export function threeDTools(): Tools {
  if (cached) return cached;
  const roots = [process.env.THREED_TOOLS, path.join(process.cwd(), ".tools", "3d"), path.join(process.cwd(), "labs", "3d-test", "tools")]
    .filter((x): x is string => !!x && fs.existsSync(x));
  const found = roots.map((r) => findTools(r)).find(Boolean) ?? null;
  const wanted = process.env.THREED_MODE as ThreeDMode | undefined;
  let mode: ThreeDMode;
  let why: string | null = null;
  if (wanted === "fake" || wanted === "off") mode = wanted;
  else if (wanted === "remote") {
    mode = (process.env.WORKER_TOKEN ?? "").length >= 32 ? "remote" : "off";
    if (mode === "off") why = "THREED_MODE=remote needs WORKER_TOKEN (32+ characters).";
  } else if (found) mode = "local";
  else {
    mode = "off";
    why = wanted === "local" ? "THREED_MODE=local, but ffmpeg, COLMAP or Brush wasn't found (set THREED_TOOLS)." : "The 3D tools (ffmpeg, COLMAP, Brush) aren't installed on this server.";
  }
  if (mode === "off" && !why) why = "THREED_MODE=off";
  cached = { mode, ffmpeg: found?.ffmpeg ?? null, colmap: found?.colmap ?? null, brush: found?.brush ?? null, why };
  return cached;
}

// Scratch space for builds (frames, COLMAP's database): data/work3d, never served.
export function workRoot(): string {
  return path.resolve(process.cwd(), process.env.WORK3D_DIR || "data/work3d");
}
