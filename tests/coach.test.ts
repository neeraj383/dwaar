import { test } from "node:test";
import assert from "node:assert/strict";
import { coach, scorePractice, shakeLevel, turnRate, uprightState, type MotionSample } from "../src/lib/capture/coach.ts";

// A run of samples every 100 ms for `ms`, turning `degPerSec` and shaking `shake`, held at beta/gamma.
function run(ms: number, degPerSec: number, shake: number, beta = 90, gamma = 0, start = 0): MotionSample[] {
  const out: MotionSample[] = [];
  for (let t = 0; t <= ms; t += 100) out.push({ t: start + t, heading: (350 + (degPerSec * t) / 1000) % 360, beta, gamma, shake });
  return out;
}

test("turn rate handles wrap-around (350° → 10° is 20°, not 340°)", () => {
  const s: MotionSample[] = [
    { t: 0, heading: 350, beta: 90, gamma: 0, shake: 0 },
    { t: 1000, heading: 10, beta: 90, gamma: 0, shake: 0 },
  ];
  assert.equal(turnRate(s), 20);
  assert.equal(turnRate([s[0]]), null);
});

test("shake is the RMS of hand movement", () => {
  assert.equal(shakeLevel([{ t: 0, heading: null, beta: null, gamma: null, shake: 3 }, { t: 1, heading: null, beta: null, gamma: null, shake: 4 }])!.toFixed(2), "3.54");
  assert.equal(shakeLevel([{ t: 0, heading: 1, beta: 1, gamma: 1, shake: null }]), null);
});

test("upright, tilted and sideways", () => {
  assert.equal(uprightState(90, 5), "upright");
  assert.equal(uprightState(75, -20), "upright");
  assert.equal(uprightState(85, 80), "sideways"); // landscape
  assert.equal(uprightState(20, 0), "tilted"); // pointing at the floor
  assert.equal(uprightState(160, 0), "tilted"); // pointing at the ceiling
  assert.equal(uprightState(null, 0), "unknown");
});

test("pace: still, good and too fast, with one tip at a time", () => {
  assert.equal(coach(run(1200, 0, 0.1)).pace, "still");
  const good = coach(run(1200, 15, 1.0));
  assert.equal(good.pace, "good");
  assert.equal(good.tip, null);
  assert.ok(good.meter > 20 && good.meter < 75, `meter ${good.meter}`);
  const turning = coach(run(1200, 60, 0.8));
  assert.equal(turning.pace, "fast");
  assert.equal(turning.tip, "Turn more slowly.");
  assert.ok(turning.meter >= 75);
  const walking = coach(run(1200, 10, 4));
  assert.equal(walking.pace, "fast");
  assert.match(walking.tip!, /Slow down/);
});

test("holding the phone sideways is the first thing to fix", () => {
  const s = coach(run(1200, 60, 4, 85, 85));
  assert.equal(s.upright, "sideways");
  assert.match(s.tip!, /upright/);
});

test("only the last 1.2 s counts", () => {
  const fastThenCalm = [...run(1000, 90, 5), ...run(1500, 10, 0.8, 90, 0, 3000)];
  assert.equal(coach(fastThenCalm).pace, "good");
});

test("no sensors: unknown pace, meter at 0, no tip", () => {
  const s = coach([{ t: 0, heading: null, beta: null, gamma: null, shake: null }]);
  assert.equal(s.pace, "unknown");
  assert.equal(s.upright, "unknown");
  assert.equal(s.meter, 0);
  assert.equal(s.tip, null);
});

test("practice score: ready, almost, practise", () => {
  const good = Array.from({ length: 30 }, () => ({ pace: "good" as const, upright: "upright" as const, dark: false }));
  assert.equal(scorePractice(good, 15).verdict, "ready");
  const someFast = [...good.slice(0, 24), ...Array.from({ length: 6 }, () => ({ pace: "fast" as const, upright: "upright" as const, dark: false }))];
  const r = scorePractice(someFast, 15);
  assert.equal(r.fastPct, 20);
  assert.equal(r.verdict, "almost");
  assert.match(r.tips[0], /too fast/);
  const bad = Array.from({ length: 30 }, (_, i) => ({ pace: (i % 2 ? "fast" : "good") as "fast" | "good", upright: (i % 3 ? "sideways" : "upright") as "sideways" | "upright", dark: true }));
  const b = scorePractice(bad, 15);
  assert.equal(b.verdict, "practise");
  assert.equal(b.tips.length, 3);
  assert.equal(scorePractice([], 15).uprightPct, 100); // no tilt data: don't blame the owner
});
