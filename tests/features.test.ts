import { test } from "node:test";
import assert from "node:assert/strict";
import { commute, hubBySlug, kmBetween, HUBS } from "../src/lib/commute.ts";
import { fairRent, median } from "../src/lib/fairRent.ts";
import { planDay, travelMinutes } from "../src/lib/visits/dayPlan.ts";
import { chips, parseFilters, toQuery } from "../src/lib/searchFilters.ts";

const params = (q: string) => new URLSearchParams(q);

test("commute: distance and a rush-hour estimate to a hub", () => {
  const manyata = hubBySlug("manyata")!;
  assert.ok(manyata && HUBS.length >= 10);
  assert.equal(hubBySlug("mars"), null);
  // Koramangala to Manyata is about 12.5 km as the crow flies.
  const km = kmBetween(12.9352, 77.6245, manyata.lat, manyata.lng);
  assert.ok(km > 12 && km < 13.5, `${km}`);
  const c = commute(12.9352, 77.6245, manyata);
  assert.ok(c.km > 16 && c.km < 19, `${c.km} km by road`);
  assert.equal(c.minutes % 5, 0);
  assert.ok(c.minutes >= 55 && c.minutes <= 65, `${c.minutes} min`);
  assert.equal(commute(manyata.lat, manyata.lng, manyata).minutes, 5, "next door still takes 5 minutes");
});

test("fair rent: needs 3 homes to compare, then below / usual / above", () => {
  assert.deepEqual(fairRent(30000, [28000, 32000]), { verdict: "few", n: 2 });
  assert.equal(median([1, 9, 3]), 3);
  assert.equal(median([1, 3, 5, 7]), 4);
  const usual = fairRent(30000, [29000, 30000, 31000]);
  assert.equal(usual.verdict, "usual");
  const below = fairRent(26000, [29000, 30000, 31000, 32000]);
  assert.ok(below.verdict === "below" && below.diff === -4500 && below.median === 30500, JSON.stringify(below));
  const above = fairRent(36000, [29000, 30000, 31000]);
  assert.ok(above.verdict === "above" && above.diff === 6000 && above.pct === 20, JSON.stringify(above));
  assert.equal(fairRent(30000, [0, NaN, 30000]).verdict, "few", "junk values don't count");
});

test("search filters: essentials, facing and commute round-trip through the URL", () => {
  const f = parseFilters(params("ess=cauvery,backup,nonsense&facing=e,n,up&work=manyata&within=45&sort=commute"));
  assert.deepEqual(f.ess, ["cauvery", "backup"]);
  assert.deepEqual(f.facing, ["e", "n"]);
  assert.equal(f.work, "manyata");
  assert.equal(f.within, 45);
  assert.equal(f.sort, "commute");
  assert.equal(toQuery(f), "?ess=cauvery%2Cbackup&facing=e%2Cn&work=manyata&within=45&sort=commute");
  const labels = chips(f).map((c) => c.label);
  assert.ok(labels.includes("Cauvery water") && labels.includes("Power backup") && labels.includes("East or North facing") && labels.includes("Within 45 min commute"), labels.join(" | "));
  // "within" and the commute sort mean nothing without a work place, and odd minutes are ignored.
  const g = parseFilters(params("within=45&sort=commute"));
  assert.ok(g.within === null && g.sort === "recommended");
  assert.equal(parseFilters(params("work=manyata&within=50")).within, null);
});

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 1, h - 5, m - 30)).toISOString(); // IST times on 1 Dec

test("visit day plan: back to back, nearest next, with travel time", () => {
  const a = { id: 1, lat: 12.9116, lng: 77.6474, slots: [at(10), at(10, 30), at(11), at(12)] }; // HSR
  const b = { id: 2, lat: 12.9352, lng: 77.6245, slots: [at(11), at(11, 30), at(12)] }; // Koramangala (near HSR)
  const c = { id: 3, lat: 13.0358, lng: 77.5970, slots: [at(10), at(12, 30), at(14)] }; // Hebbal (far)
  const { stops, skipped } = planDay([a, b, c]);
  assert.equal(skipped.length, 0);
  // Two homes open at 10:00; the plan starts with one, then always takes the reachable home with the earliest slot.
  assert.equal(stops[0].slotStart, at(10));
  for (let i = 1; i < stops.length; i++) {
    const gap = (Date.parse(stops[i].slotStart) - Date.parse(stops[i - 1].slotStart)) / 60_000;
    assert.ok(gap >= 30 + stops[i].travelMinutes, `stop ${i}: ${gap} min after the last, needs ${30 + stops[i].travelMinutes}`);
  }
  assert.deepEqual(new Set(stops.map((s) => s.id)), new Set([1, 2, 3]));
  assert.ok(travelMinutes(a, b) < travelMinutes(a, c), "Koramangala is nearer to HSR than Hebbal");
});

test("visit day plan: homes with no times, or no time left, are skipped with a reason", () => {
  const a = { id: 1, lat: 12.9, lng: 77.6, slots: [at(18)] };
  const b = { id: 2, lat: 12.9, lng: 77.6, slots: [at(10)] };
  const none = { id: 3, lat: 12.9, lng: 77.6, slots: [] };
  const late = { id: 4, lat: 13.2, lng: 77.7, slots: [at(18), at(18, 30)] }; // far away, and only just after a's slot
  const { stops, skipped } = planDay([a, b, none, late]);
  assert.deepEqual(stops.map((s) => s.id), [2, 1]);
  assert.deepEqual(skipped, [{ id: 3, reason: "no_times" }, { id: 4, reason: "no_time_left" }]);
  assert.equal(travelMinutes({ id: 9, lat: null, lng: null, slots: [] }, a), 30, "a home without a point gets 30 minutes");
});
