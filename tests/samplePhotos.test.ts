import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SAMPLE_PHOTOS, samplePhotosFor, samplePhotosOn } from "../src/lib/samplePhotos.ts";

test("sample photos: never on the live site, only in development or the sample-data check", () => {
  assert.equal(samplePhotosOn({ NODE_ENV: "production" }), false);
  assert.equal(samplePhotosOn({ NODE_ENV: "production", SEED_SAMPLE_DATA: "1" }), true);
  assert.equal(samplePhotosOn({ NODE_ENV: "development" }), true);
});

test("sample photos: every file exists in both sizes", () => {
  for (const p of SAMPLE_PHOTOS) {
    assert.ok(fs.existsSync(`public${p.lg}`), p.lg);
    assert.ok(fs.existsSync(`public${p.sm}`), p.sm);
    assert.ok(p.alt.length > 5 && /^https:\/\/unsplash\.com\/photos\//.test(p.source));
  }
});

test("sample photos: the same home always gets the same set, matching its type and size", () => {
  const villa = samplePhotosFor({ id: 9, bhk: 3, property_type: "villa" });
  assert.deepEqual(villa, samplePhotosFor({ id: 9, bhk: 3, property_type: "villa" }));
  assert.ok(villa.some((p) => p.kind === "house") && !villa.some((p) => p.kind === "building"));
  assert.equal(villa.filter((p) => p.kind === "bedroom").length, 3);
  const flat = samplePhotosFor({ id: 4, bhk: 1, property_type: "apartment" });
  assert.ok(flat.some((p) => p.kind === "building") && !flat.some((p) => p.kind === "house"));
  assert.equal(flat.filter((p) => p.kind === "bedroom").length, 1);
  assert.ok(flat.some((p) => p.kind === "kitchen") && flat.some((p) => p.kind === "bathroom"));
  assert.equal(new Set(flat).size, flat.length); // no repeats
});

test("sample photos: test-picture tour rooms get a sample photo of their kind; video and 3D rooms stay", async () => {
  const { withSampleRooms } = await import("../src/lib/samplePhotos.ts");
  const f = { seq: 0, yaw: 0, lg: "/api/tour-assets/x.jpg", sm: null, w: 10, h: 10 };
  const tour = {
    cover: { sceneId: 1, seq: 0, lg: "/api/tour-assets/x.jpg", sm: null },
    scenes: [
      { id: 1, type: "kitchen", mode: "spin" as const, frames: [f, f], three: null },
      { id: 2, type: "bedroom", mode: "photos" as const, frames: [f], three: null },
      { id: 3, type: "living", mode: "video" as const, frames: [f], three: null },
      { id: 4, type: "pooja", mode: "spin" as const, frames: [f], three: { status: "ready" } },
    ],
  };
  const a = withSampleRooms(tour, 7);
  assert.deepEqual(a.sampleScenes, [1, 2]);
  assert.match(a.tour.scenes[0].frames[0].lg, /^\/sample\/kitchen-/);
  assert.match(a.tour.scenes[1].frames[0].lg, /^\/sample\/bedroom-/);
  assert.equal(a.tour.scenes[0].mode, "photos");
  assert.equal(a.tour.scenes[2], tour.scenes[2], "video rooms are untouched");
  assert.equal(a.tour.scenes[3], tour.scenes[3], "rooms with a ready 3D model are untouched");
  assert.equal(a.tour.cover?.lg, a.tour.scenes[0].frames[0].lg, "the cover follows its room");
  assert.deepEqual(withSampleRooms(tour, 7).tour, a.tour, "the same home gets the same photos");
});
