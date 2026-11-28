import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alignment, cameraCheck, cleanReport, coveragePct, judgePass, minCoverage, shouldAutoStop, summarizePass,
  type PassReport, type PassTick,
} from "../src/lib/capture/walk3d.ts";

test("alignment: sideways first, then lean, then tilt, per pass", () => {
  assert.equal(alignment(90, 80, "waist").state, "sideways");
  assert.equal(alignment(95, 15, "waist").state, "lean_right");
  assert.equal(alignment(95, -15, "waist").state, "lean_left");
  assert.equal(alignment(70, 0, "waist").state, "too_low"); // pointing at the floor from the waist
  assert.equal(alignment(95, 0, "waist").state, "ok");
  assert.equal(alignment(95, 0, "chest").state, "too_high"); // chest pass points a little down
  assert.equal(alignment(82, 3, "chest").state, "ok");
  assert.equal(alignment(null, 0, "chest").state, "unknown");
  const b = alignment(140, 40, "waist");
  assert.ok(b.x <= 1 && b.y <= 1, "bubble stays inside the level");
});

test("coverage counts 15° directions, wrap-around safe", () => {
  assert.equal(coveragePct([]), 0);
  assert.equal(coveragePct([0, 5, 14]), 4); // one slice of 24
  const full = Array.from({ length: 72 }, (_, i) => i * 5 - 180); // includes negative headings
  assert.equal(coveragePct(full), 100);
  assert.equal(coveragePct([null, 359.9, 360]), 8); // 359.9 is slice 23, 360 is slice 0
});

test("small rooms need less coverage; auto-stop waits for 20 s and enough coverage", () => {
  assert.equal(minCoverage("bathroom"), 45);
  assert.equal(minCoverage("living"), 75);
  assert.equal(shouldAutoStop(12, 100, "living"), false);
  assert.equal(shouldAutoStop(25, 80, "living"), false);
  assert.equal(shouldAutoStop(25, 95, "living"), true);
  assert.equal(shouldAutoStop(25, 70, "bathroom"), true);
  assert.equal(shouldAutoStop(60, 10, "living"), true);
});

test("camera check: 1080p 30 fps is fine, 480p or 15 fps is not", () => {
  assert.deepEqual(cameraCheck({ width: 1920, height: 1080, frameRate: 30 }), { ok: true, label: "1080p · 30 fps", issue: null });
  assert.equal(cameraCheck({ width: 1080, height: 1920, frameRate: null }).label, "1080p");
  assert.equal(cameraCheck({ width: 640, height: 480, frameRate: 30 }).ok, false);
  assert.equal(cameraCheck({ width: 1280, height: 720, frameRate: 15 }).ok, false);
  assert.equal(cameraCheck({ width: null, height: null, frameRate: null }).ok, false);
});

const tick = (heading: number, over: Partial<PassTick> = {}): PassTick => ({ heading, pace: "good", upright: true, aligned: true, dark: false, ...over });

test("a slow, upright walk all the way round is a good shot", () => {
  const ticks = Array.from({ length: 100 }, (_, i) => tick(i * 3.6));
  const r = summarizePass("waist", ticks, 25, 1080);
  assert.equal(r.coveragePct, 100);
  const v = judgePass(r, "living");
  assert.equal(v.good, true);
  assert.equal(v.score, 100);
  assert.ok(v.checks.every((c) => c.fix === null));
});

test("too fast and half the room missed asks for a retake, with the fixes", () => {
  const ticks = Array.from({ length: 80 }, (_, i) => tick(i * 2, { pace: i < 30 ? "fast" : "good" }));
  const v = judgePass(summarizePass("chest", ticks, 20, 1080), "bedroom");
  assert.equal(v.good, false);
  const failed = v.checks.filter((c) => !c.ok).map((c) => c.key).sort();
  assert.deepEqual(failed, ["coverage", "pace"]);
  assert.ok(v.checks.find((c) => c.key === "coverage")!.fix!.includes("Walk all the way round"));
});

test("sideways and wrong height are caught; a short take can't be kept", () => {
  const ticks = Array.from({ length: 40 }, (_, i) => tick(i * 9, { upright: i > 10, aligned: i > 20 }));
  const r = summarizePass("waist", ticks, 10, 1080);
  const v = judgePass(r, "living");
  const failed = v.checks.filter((c) => !c.ok).map((c) => c.key).sort();
  assert.deepEqual(failed, ["height", "length", "upright"]);
  assert.equal(v.canKeep, false); // too short to keep, whatever the score
});

test("no motion sensors: only length, quality and light are judged", () => {
  const ticks = Array.from({ length: 80 }, () => ({ heading: null, pace: "unknown" as const, upright: null, aligned: null, dark: false }));
  const r = summarizePass("waist", ticks, 22, 720);
  assert.equal(r.sensors, false);
  const v = judgePass(r, "living");
  assert.deepEqual(v.checks.map((c) => c.key), ["length", "quality", "light"]);
  assert.equal(v.good, true);
});

test("a borderline take (60+) can be kept on purpose", () => {
  const r: PassReport = { pass: "waist", seconds: 30, coveragePct: 90, fastPct: 35, uprightPct: 95, alignedPct: 80, darkPct: 0, shortSide: 1080, sensors: true };
  const v = judgePass(r, "living");
  assert.equal(v.good, false);
  assert.equal(v.canKeep, true);
});

test("the server keeps only known fields, in range", () => {
  assert.equal(cleanReport({ pass: "roof" }), null);
  assert.equal(cleanReport("x"), null);
  const c = cleanReport({ pass: "chest", seconds: 1e9, coveragePct: 140, fastPct: -3, evil: "<script>", sensors: "yes" })!;
  assert.equal(c.seconds, 600);
  assert.equal(c.coveragePct, 100);
  assert.equal(c.fastPct, 0);
  assert.equal(c.sensors, false);
  assert.equal("evil" in c, false);
});

test("a gallery video is judged on length, picture size and light only, and is marked as gallery", async () => {
  const { galleryReport } = await import("../src/lib/capture/walk3d.ts");
  const good = galleryReport("waist", { seconds: 42.4, width: 1920, height: 1080, darkPct: 5 });
  assert.equal(good.gallery, true);
  assert.equal(good.sensors, false);
  const v = judgePass(good, "living");
  assert.equal(v.good, true);
  assert.deepEqual(v.checks.map((c) => c.key), ["length", "quality", "light"]);
  const bad = judgePass(galleryReport("chest", { seconds: 9, width: 640, height: 360, darkPct: 60 }), "living");
  assert.deepEqual(bad.checks.filter((c) => !c.ok).map((c) => c.key).sort(), ["length", "light", "quality"]);
  assert.equal(cleanReport({ ...good, gallery: "yes" })!.gallery, false);
  assert.equal(cleanReport(good)!.gallery, true);
});
