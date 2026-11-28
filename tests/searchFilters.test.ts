import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY, activeCount, chips, parseFilters, toQuery } from "../src/lib/searchFilters.ts";

const parse = (qs: string) => parseFilters(new URLSearchParams(qs));

test("empty URL gives the defaults", () => {
  assert.deepEqual(parse(""), EMPTY);
  assert.equal(toQuery(EMPTY), "");
});

test("round trip: what we write, we read back the same", () => {
  const f = parse("q=Manyata&min=20000&max=45000&bhk=2,1&furnishing=semi,full&moveBy=2026-12-15&tenant=family&pets=1&parking=car&verified=1&radius=5&sort=price_asc&page=2");
  assert.equal(f.q, "Manyata");
  assert.deepEqual(f.bhk, [1, 2], "sorted and de-duplicated");
  assert.deepEqual(parse(toQuery(f).slice(1)), f);
});

test("bad values are ignored, never an error", () => {
  const f = parse("min=abc&max=-5&bhk=9,x,2&furnishing=gold&moveBy=2026-13-45&tenant=aliens&parking=boat&radius=7&sort=random&page=0&locality=../etc");
  assert.equal(f.min, null);
  assert.equal(f.max, null);
  assert.deepEqual(f.bhk, [2]);
  assert.deepEqual(f.furnishing, []);
  assert.equal(f.moveBy, null);
  assert.equal(f.tenant, null);
  assert.equal(f.parking, null);
  assert.equal(f.radius, 3);
  assert.equal(f.sort, "recommended");
  assert.equal(f.page, 1);
  assert.equal(f.locality, "");
});

test("min above max is swapped; ₹ and commas are fine", () => {
  const f = parse("min=₹50,000&max=20000");
  assert.equal(f.min, 20000);
  assert.equal(f.max, 50000);
});

test("typed queries become filters: '2bhk in hsr under 30k'", () => {
  const f = parse("q=2bhk%20flat%20in%20HSR%20under%2030k");
  assert.deepEqual(f.bhk, [2]);
  assert.equal(f.max, 30000);
  assert.equal(f.q, "in HSR");
  const g = parse("q=1rk%20near%20Manyata%20below%20₹15,000");
  assert.deepEqual(g.bhk, [0]);
  assert.equal(g.max, 15000);
  assert.equal(g.q, "near Manyata");
  const h = parse("q=3bhk%20koramangala&bhk=1");
  assert.deepEqual(h.bhk, [1], "a filter the renter set wins over the typed words");
  assert.equal(parse("q=under%201.5%20lakh").max, 150000);
});

test("filter count and chips", () => {
  const f = parse("max=30000&bhk=0,1&pets=1&tour=1&verified=1&sort=newest&q=HSR");
  assert.equal(activeCount(f), 4, "budget, BHK, pets, tour (place and sort don't count)");
  assert.deepEqual(chips(f).map((c) => c.label), ["Up to ₹30k", "1 RK, 1 BHK", "Pets allowed", "Verified tour"]);
  const withoutPets = { ...f, ...chips(f)[2].without };
  assert.equal(withoutPets.pets, false);
});
