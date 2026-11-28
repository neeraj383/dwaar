import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyTour, type FrameProof } from "../src/lib/verify.ts";

const T = "2026-11-21T10:00:00.000Z";
const later = (min: number) => new Date(Date.parse(T) + min * 60000).toISOString();
const good = (over: Partial<FrameProof> = {}): FrameProof => ({ inApp: true, distanceM: 20, accuracyM: 15, capturedAt: T, receivedAt: later(2), ...over });

test("in-app, at the home, uploaded soon: verified with the capture date", () => {
  const v = verifyTour(Array.from({ length: 15 }, () => good()), true);
  assert.equal(v.verified, true);
  assert.equal(v.capturedAt, T);
  assert.equal(v.passing, 15);
});

test("no pin or no frames: never verified", () => {
  assert.equal(verifyTour([good()], false).verified, false);
  assert.match(verifyTour([good()], false).reason!, /map pin/);
  assert.equal(verifyTour([], true).verified, false);
});

test("80% rule: 12 of 15 good passes, 11 of 15 fails", () => {
  const mk = (bad: number) => [...Array.from({ length: 15 - bad }, () => good()), ...Array.from({ length: bad }, () => good({ inApp: false }))];
  assert.equal(verifyTour(mk(3), true).verified, true);
  const v = verifyTour(mk(4), true);
  assert.equal(v.verified, false);
  assert.match(v.reason!, /inside the app/);
});

test("the in-app flag alone is not enough", () => {
  assert.match(verifyTour([good({ distanceM: null })], true).reason!, /Location was off/);
  assert.match(verifyTour([good({ distanceM: 2000 })], true).reason!, /150 m/);
  assert.match(verifyTour([good({ receivedAt: later(60 * 72) })], true).reason!, /2 days/);
  assert.match(verifyTour([good({ receivedAt: later(-60) })], true).reason!, /2 days/, "received before capture: clock far ahead");
});

test("GPS accuracy gives some slack, but not unlimited", () => {
  assert.equal(verifyTour([good({ distanceM: 220, accuracyM: 80 })], true).verified, true);
  assert.equal(verifyTour([good({ distanceM: 300, accuracyM: 900 })], true).verified, false, "accuracy allowance is capped at 100 m");
});

test("a phone clock a few minutes ahead is fine", () => {
  assert.equal(verifyTour([good({ receivedAt: later(-5) })], true).verified, true);
});
