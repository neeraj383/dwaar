import { test } from "node:test";
import assert from "node:assert/strict";
import { roomChecklist } from "../src/lib/capture/rooms.ts";
import { angleDiff, isSteady, segmentAt, spinDecision, turnSpeed, SEGMENTS, type HeadingSample } from "../src/lib/capture/spin.ts";
import { analyzeGray } from "../src/lib/capture/quality.ts";

test("room checklist follows the home's size", () => {
  assert.deepEqual(roomChecklist(0, 1).map((r) => r.name), ["Entrance", "Room", "Kitchenette", "Bathroom"]);
  assert.deepEqual(
    roomChecklist(2, 2, ["balcony"]).map((r) => r.name),
    ["Entrance", "Living room", "Kitchen", "Master bedroom", "Bedroom 2", "Bathroom 1", "Bathroom 2", "Balcony"],
  );
  assert.equal(roomChecklist(1, 1).find((r) => r.type === "bedroom")!.name, "Bedroom");
});

test("angles wrap around 0/360", () => {
  assert.equal(angleDiff(10, 350), 20);
  assert.equal(angleDiff(350, 10), -20);
  assert.equal(segmentAt(0, 0), 0);
  assert.equal(segmentAt(24, 0), 1);
  assert.equal(segmentAt(359, 0), 0, "just before the start is still slice 0");
  assert.equal(segmentAt(100 + 48, 100), 2, "counted from the start heading");
  assert.equal(segmentAt(347, 0), SEGMENTS - 1);
});

const still = (h: number): HeadingSample[] => [0, 100, 200, 300].map((t) => ({ t, heading: h }));

test("speed and steadiness", () => {
  assert.equal(turnSpeed(still(10)), 0);
  assert.ok(isSteady(still(10)));
  const fast: HeadingSample[] = [{ t: 0, heading: 0 }, { t: 500, heading: 30 }]; // 60°/s
  assert.equal(turnSpeed(fast), 60);
  assert.ok(!isSteady(fast));
  const wrap: HeadingSample[] = [{ t: 0, heading: 359 }, { t: 1000, heading: 1 }];
  assert.equal(turnSpeed(wrap), 2, "crossing north is a 2° move, not 358°");
});

test("spin decision", () => {
  const empty = new Set<number>();
  assert.deepEqual(spinDecision(48, 0, empty, still(48), 90), { action: "shoot", segment: 2 });
  assert.deepEqual(spinDecision(48, 0, new Set([2]), still(48), 90), { action: "wait", reason: "filled" });
  assert.deepEqual(spinDecision(60, 0, empty, still(60), 90), { action: "wait", reason: "aim" });
  assert.deepEqual(spinDecision(48, 0, empty, still(48), 40), { action: "wait", reason: "tilt" });
  assert.deepEqual(spinDecision(48, 0, empty, [{ t: 0, heading: 20 }, { t: 400, heading: 48 }], 90), { action: "wait", reason: "too_fast" });
  assert.deepEqual(spinDecision(48, 0, empty, still(48), null).action, "shoot", "tilt unknown is allowed");
});

function image(w: number, h: number, f: (x: number, y: number) => number) {
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = f(x, y);
  return g;
}

test("quality: dark, sharp and blurry", () => {
  const W = 160, H = 120;
  const dark = analyzeGray(image(W, H, () => 20), W, H);
  assert.deepEqual(dark.issues, ["dark", "blurry"]);

  const checker = analyzeGray(image(W, H, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? 200 : 70), W, H);
  assert.deepEqual(checker.issues, [], `checkerboard is sharp (sharpness ${checker.sharpness})`);
  assert.ok(checker.score > 0.8);

  const smooth = analyzeGray(image(W, H, (x) => 80 + x * 0.6), W, H);
  assert.deepEqual(smooth.issues, ["blurry"], "a soft gradient has no edges");

  const white = analyzeGray(image(W, H, () => 250), W, H);
  assert.ok(white.issues.includes("bright"));
});
