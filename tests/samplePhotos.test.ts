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
